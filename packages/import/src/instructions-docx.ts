import { XMLParser } from 'fast-xml-parser';
import { strFromU8 } from 'fflate';

import type { Evidence } from './discovery';
import {
  childrenOf,
  docxBlocks,
  DocxReadError,
  squash,
  tagOf,
  textOf,
  unzipDocx,
  type XmlNode,
} from './docx';
import {
  attributeOf,
  childOf,
  type Numbering,
  type NumberingDefinitions,
  numberingPropertiesOf,
  type PrintedNumber,
  readNumbering,
} from './docx-numbering';

const parser = new XMLParser({
  preserveOrder: true,
  ignoreAttributes: false,
  attributeNamePrefix: '',
  trimValues: false,
  parseTagValue: false,
  parseAttributeValue: false,
  htmlEntities: true,
});

export type DocxParagraph = {
  text: string;
  numbered?: PrintedNumber;
  table?: boolean;
  contents?: boolean;
};

export type InstructionsDocx = {
  paragraphs: DocxParagraph[];
  // An exclusion before paragraph i. paragraphs.length marks an excluded tail.
  gaps?: Set<number>;
  // One line per paragraph, in order, its printed number before its text: line i is paragraphs[i].
  text: string;
};

const instructionParts = /^word\/(document|numbering|styles|footnotes|endnotes)\.xml$/;

const noteTypes = new Set(['separator', 'continuationSeparator', 'continuationNotice']);

export const paragraphLine = (paragraph: DocxParagraph) =>
  paragraph.numbered ? `${paragraph.numbered.label} ${paragraph.text}`.trim() : paragraph.text;

function readParagraph(node: XmlNode, numbering: Numbering) {
  const numbered = numbering.next(numberingPropertiesOf(childOf(node, 'w:pPr')));
  const raw = textOf(node);
  const tab = raw.lastIndexOf('\t');
  const contents =
    tab > 0 && /^\s*\d{1,4}\s*$/u.test(raw.slice(tab + 1)) && /\S/u.test(raw.slice(0, tab));
  return { text: squash(raw), numbered, contents };
}

function render(nodes: XmlNode[], numbering: Numbering, out: DocxParagraph[]) {
  for (const node of nodes) {
    const tag = tagOf(node);
    if (tag === 'w:p') {
      const { text, numbered, contents } = readParagraph(node, numbering);
      // Word prints the number of an empty numbered paragraph, and the themes count it.
      if (numbered || text)
        out.push({ text, ...(numbered && { numbered }), ...(contents && { contents }) });
    } else if (tag === 'w:tbl') {
      for (const row of childrenOf(node)) {
        if (tagOf(row) === 'w:tr') renderRow(row, numbering, out);
      }
    } else if (tag !== '#text' && tag !== 'w:sectPr' && tag !== 'w:pPr') {
      render(childrenOf(node), numbering, out);
    }
  }
}

// The packs frame whole articles in one-cell tables, so a row with a single filled cell reads as
// the body does; only a row of several cells is a table, and becomes one paragraph.
function renderRow(row: XmlNode, numbering: Numbering, out: DocxParagraph[]) {
  const cells = childrenOf(row)
    .filter((child) => tagOf(child) === 'w:tc')
    .map((cell) => {
      const inner: DocxParagraph[] = [];
      render(childrenOf(cell), numbering, inner);
      return inner;
    })
    .filter((inner) => inner.length > 0);
  if (cells.length === 1) {
    out.push(...cells[0]!);
  } else if (cells.length > 1) {
    const text = cells.map((inner) => inner.map(paragraphLine).join(' / ')).join(' – ');
    out.push({ text, table: true });
  }
}

function renderNotes(root: XmlNode[], numbering: Numbering, out: DocxParagraph[]) {
  for (const part of root.filter((node) => tagOf(node) !== '?xml')) {
    for (const note of childrenOf(part)) {
      const type = attributeOf(note, 'w:type');
      if (type !== undefined && noteTypes.has(type)) continue;
      render(childrenOf(note), numbering, out);
    }
  }
}

type Scope = { text: string; excluded: NonNullable<Evidence['excluded']> };

// Word list templates may contain arbitrary text that discovery never saw.
const listPrefix =
  /^(?:art(?:icol(?:ul)?)?|capitolul|subcapitolul|cap|pct|anexa|sec[țţt]iunea|i\.?p\.?s\.?(?:s\.?m|u))\.?[\p{Zs}\t]*/iu;
const listLabel = /^(?:[\d.()\p{Zs}–—:-]+|[ivxlcdm.()\p{Zs}]+|(?:\d+\.)?[a-z][.)]?|[•▪◦➢✓§])$/iu;

function scopedNumbers(numbers: Numbering): Numbering {
  return {
    next(paragraph) {
      const printed = numbers.next(paragraph);
      return printed && listLabel.test(printed.label.replace(listPrefix, '')) ? printed : undefined;
    },
  };
}

function hiddenRun(node: XmlNode): boolean {
  if (tagOf(node) === 'mc:Fallback') return false;
  if (tagOf(node) === 'w:r') {
    const properties = childOf(node, 'w:rPr');
    const hidden = properties && childOf(properties, 'w:vanish');
    if (
      hidden &&
      !['0', 'false', 'off'].includes(attributeOf(hidden, 'w:val') ?? '') &&
      textOf(node).trim()
    )
      return true;
  }
  return childrenOf(node).some(hiddenRun);
}

function scopedDocx(
  files: Record<string, Uint8Array>,
  numbering: NumberingDefinitions,
  scope: Scope
): InstructionsDocx {
  const paragraphs: DocxParagraph[] = [];
  const gaps = new Set<number>();
  let offset = 0;
  const mismatch = () => new DocxReadError('The prepared Word text does not match the document.');
  for (const { part, rows, text } of docxBlocks(files, parser)) {
    if (offset) {
      if (!scope.text.startsWith('\n\n', offset)) throw mismatch();
      offset += 2;
    }
    if (!scope.text.startsWith(text, offset)) throw mismatch();
    const limit = offset + text.length;
    const numbers = scopedNumbers(numbering.start());
    for (const row of rows) {
      while (offset < limit && scope.text[offset] === '\n') offset++;
      const start = offset;
      if (!scope.text.startsWith(row.text, start)) throw mismatch();
      offset += row.text.length;
      if (row.hidden || !instructionParts.test(part)) continue;

      // Count even omitted paragraphs. Only a whole prepared line can authorize a
      // Word paragraph or a table row, including all paragraphs in its cells.
      const current: DocxParagraph[] = [];
      if (tagOf(row.node) === 'w:tr') renderRow(row.node, numbers, current);
      else render([row.node], numbers, current);
      if (!row.text || !current.length) continue;
      if (
        hiddenRun(row.node) ||
        scope.excluded.some((range) => range.start < offset && range.end > start)
      ) {
        gaps.add(paragraphs.length);
        continue;
      }
      paragraphs.push(...current);
    }
    if (offset !== limit) throw mismatch();
  }
  if (offset !== scope.text.length) throw mismatch();
  return { paragraphs, gaps, text: paragraphs.map(paragraphLine).join('\n') };
}

export function readInstructionsDocx(bytes: Uint8Array, scope?: Scope): InstructionsDocx {
  const files = unzipDocx(
    bytes,
    scope
      ? /^word\/(document|numbering|styles|footnotes|endnotes|header\d*|footer\d*)\.xml$/
      : instructionParts
  );
  const parse = (name: string) => {
    const file = files[`word/${name}.xml`];
    return file ? (parser.parse(strFromU8(file)) as XmlNode[]) : undefined;
  };
  const numbering = readNumbering(parse('numbering'), parse('styles'));
  if (scope) return scopedDocx(files, numbering, scope);
  const paragraphs: DocxParagraph[] = [];
  render(parse('document') ?? [], numbering.start(), paragraphs);
  // The converter counts a part's lists apart from the body's: the packs' endnote annexes print
  // "Art 1." where counting on from the body would give "Art 188.".
  for (const notes of ['footnotes', 'endnotes']) {
    const root = parse(notes);
    if (root) renderNotes(root, numbering.start(), paragraphs);
  }
  return { paragraphs, text: paragraphs.map(paragraphLine).join('\n') };
}
