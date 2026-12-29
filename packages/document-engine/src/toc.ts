// The import leaves a template's table of contents as an empty TOC field; its entries are
// written from the merged document, so a chapter a loop repeats is listed once per item. They
// carry no page numbers, since a number guessed here would be wrong wherever the pages break
// differently, and the field says so (`\n`): without it the in-app editor offers to update the
// numbers alone, and writes them over the titles. Where the template has a "Contents labels N"
// style (the occupational safety set, tools/import/contents.py), an entry of level N prints its
// label bold, a tab, and its title, with that style's tab stop and hang. LibreOffice's recomputed
// table, written from the headings' plain text in the "toc N" styles, has neither, so the PDF is
// made from `printedContents` (src/printable.ts), which adds the page numbers.

import { textWidth } from './content-widths';

const contentsControl =
  /<w:sdt>(?:(?!<\/w:sdt>)[\s\S])*?<w:docPartGallery w:val="Table of Contents"\/>[\s\S]*?<\/w:sdt>/;
const paragraphPattern = /<w:p[ >][\s\S]*?<\/w:p>/g;
// A text box holds paragraphs of its own, and Word saves it twice, the second copy for readers
// that know no modern shapes, which LibreOffice skips: a bookmark there is never laid out.
export const boxPattern =
  /<mc:AlternateContent>[\s\S]*?<\/mc:AlternateContent>|<w:txbxContent>[\s\S]*?<\/w:txbxContent>/g;
const styleDefinition = /<w:style\b([^>]*)>([\s\S]*?)<\/w:style>/g;

const decode = (text: string) =>
  text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(?:0*160|x0*a0);/gi, '\u00a0')
    .replace(/&#(?:0*8239|x0*202f);/gi, '\u202f')
    .replace(/&amp;/g, '&');

const encode = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Outline level from 1, by paragraph style id. Word knows a heading style by its name. */
function headingLevels(styles: string) {
  const own = new Map<string, { level: number | null; basedOn: string | null }>();
  for (const [, attributes, body] of styles.matchAll(styleDefinition)) {
    if (!attributes!.includes('w:type="paragraph"')) continue;
    const id = /w:styleId="([^"]+)"/.exec(attributes!)?.[1];
    if (!id) continue;
    const name = /<w:name w:val="heading (\d)"\/>/i.exec(body!)?.[1];
    const outline = /<w:outlineLvl w:val="(\d)"\/>/.exec(body!)?.[1];
    own.set(id, {
      level: name ? Number(name) : outline ? Number(outline) + 1 : null,
      basedOn: /<w:basedOn w:val="([^"]+)"\/>/.exec(body!)?.[1] ?? null,
    });
  }
  const resolve = (id: string, seen: Set<string>): number | null => {
    const style = own.get(id);
    if (!style || seen.has(id)) return null;
    seen.add(id);
    return style.level ?? (style.basedOn ? resolve(style.basedOn, seen) : null);
  };
  return (id: string) => resolve(id, new Set());
}

const entryLabel = /^((?:sub)?capitolul [IVXLC]+\.(?:[IVXLC]+\.)?|anexa(?: nr\.)? \d+\.) (.+)$/i;

type LabelColumn = { start: number; title: number; right: number; properties: string };

/** Per level, where its labels start, where its titles start, and the tab and indent to set. */
function labelColumns(styles: string) {
  const columns = new Map<number, LabelColumn>();
  for (const [, attributes, body] of styles.matchAll(styleDefinition)) {
    const level = /w:styleId="ContentsLabels(\d)"/.exec(attributes!)?.[1];
    if (!level) continue;
    const tabs = /<w:tabs>[\s\S]*?<\/w:tabs>/.exec(body!)?.[0];
    const indent = /<w:ind\b[^>]*\/>/.exec(body!)?.[0];
    // Attributes in either order: the in-app editor writes the position first when it saves.
    const title = tabs && /<w:tab\b(?=[^>]*w:val="left")[^>]*w:pos="(\d+)"/.exec(tabs)?.[1];
    if (!indent || !title) continue;
    const left = Number(/w:left="(\d+)"/.exec(indent)?.[1] ?? 0);
    const hanging = Number(/w:hanging="(\d+)"/.exec(indent)?.[1] ?? 0);
    columns.set(Number(level), {
      start: left - hanging,
      title: Number(title),
      right: Number(/w:right="(\d+)"/.exec(indent)?.[1] ?? 0),
      properties: tabs + indent,
    });
  }
  return columns;
}

function run(text: string, bold = false) {
  const contents = encode(text).replaceAll(
    '\u00ad',
    '</w:t><w:softHyphen/><w:t xml:space="preserve">'
  );
  return `<w:r>${bold ? '<w:rPr><w:b/><w:bCs/></w:rPr>' : ''}<w:t xml:space="preserve">${contents}</w:t></w:r>`;
}

function entry(level: number, text: string, column: LabelColumn | undefined) {
  const style = `<w:pStyle w:val="TOC${level}"/>`;
  if (!column) return { properties: style, runs: run(text) };
  const parts = entryLabel.exec(text);
  // A title shorter than the style's hang ("Bibliografie") would tab to the hang, not to its page
  // number.
  if (!parts) {
    const flush = `<w:ind w:left="${column.start}" w:right="${column.right}" w:hanging="0"/>`;
    return { properties: style + flush, runs: run(text) };
  }
  const [, label, title] = parts;
  // A label wider than its column would tab on to the page numbers' stop.
  const fits = column.start + textWidth(label!, 20, true) + 57 <= column.title;
  return {
    properties: style + column.properties,
    runs: run(label!, true) + (fits ? '<w:r><w:tab/></w:r>' : run(' ')) + run(title!),
  };
}

function outlineRange(instruction: string) {
  const range = /\\o\s+"(\d)-(\d)"/.exec(decode(instruction));
  return range ? { from: Number(range[1]), to: Number(range[2]) } : { from: 1, to: 9 };
}

function headingText(paragraph: string) {
  const parts = paragraph.matchAll(/<w:t(?: [^>]*)?>([^<]*)<\/w:t>|<w:(tab|br|cr|softHyphen)\/>/g);
  return [...parts]
    .map(([, value, element]) =>
      value !== undefined ? decode(value) : element === 'softHyphen' ? '\u00ad' : ' '
    )
    .join('')
    .replace(/[^\S\u00a0\u202f]+/g, ' ')
    .replace(/^ | $/g, '');
}

function withBookmark(paragraph: string, name: string, id: number) {
  const marks = `<w:bookmarkStart w:id="${id}" w:name="${name}"/><w:bookmarkEnd w:id="${id}"/>`;
  const properties = /^<w:p\b[^>]*>\s*<w:pPr>[\s\S]*?<\/w:pPr>/.exec(paragraph);
  if (properties) return properties[0] + marks + paragraph.slice(properties[0].length);
  const opening = /^<w:p\b[^>]*>/.exec(paragraph)![0];
  return opening + marks + paragraph.slice(opening.length);
}

const fieldRun = (type: 'begin' | 'separate' | 'end') =>
  `<w:r><w:fldChar w:fldCharType="${type}"/></w:r>`;

type Contents = {
  control: RegExpExecArray;
  instruction: RegExpExecArray;
  before: string;
  marked: string;
  entries: { level: number; text: string; bookmark: string }[];
};

function contentsOf(document: string, styles: string): Contents | null {
  const control = contentsControl.exec(document);
  if (!control) return null;
  const instruction = /<w:instrText[^>]*>([^<]*\bTOC\b[^<]*)<\/w:instrText>/.exec(control[0]);
  if (!instruction) return null;

  const levelOf = headingLevels(styles);
  const { from, to } = outlineRange(instruction[1]!);
  const takenNames = new Set(
    [...document.matchAll(/<w:bookmarkStart\b[^>]*w:name="([^"]+)"/g)].map((match) => match[1])
  );
  let nextId =
    Math.max(
      0,
      ...[...document.matchAll(/<w:bookmarkStart\b[^>]*w:id="(\d+)"/g)].map((match) =>
        Number(match[1])
      )
    ) + 1;
  let counter = 0;
  const nextName = () => {
    let name: string;
    do name = `_Toc${String((counter += 1)).padStart(9, '0')}`;
    while (takenNames.has(name));
    return name;
  };

  const before = document.slice(0, control.index);
  const after = document.slice(control.index + control[0].length);
  const boxes: string[] = [];
  const masked = after.replace(boxPattern, (box) => `\uE000${boxes.push(box) - 1}\uE000`);
  const entries: Contents['entries'] = [];
  const marked = masked.replace(paragraphPattern, (paragraph) => {
    const properties = /^<w:p\b[^>]*>\s*<w:pPr>([\s\S]*?)<\/w:pPr>/.exec(paragraph)?.[1] ?? '';
    const style = /<w:pStyle w:val="([^"]+)"\/>/.exec(properties)?.[1];
    const direct = /<w:outlineLvl w:val="(\d)"\/>/.exec(properties)?.[1];
    const level = direct !== undefined ? Number(direct) + 1 : style ? levelOf(style) : null;
    if (level === null || level < from || level > to) return paragraph;
    const text = headingText(paragraph);
    if (!text) return paragraph;
    const bookmark = nextName();
    entries.push({ level, text, bookmark });
    return withBookmark(paragraph, bookmark, nextId++);
  });
  const unmasked = marked.replace(
    /\uE000(\d+)\uE000/g,
    (_, index: string) => boxes[Number(index)]!
  );
  return entries.length === 0 ? null : { control, instruction, before, marked: unmasked, entries };
}

export function fillTableOfContents(document: string, styles: string): string {
  const contents = contentsOf(document, styles);
  if (!contents) return document;
  const { control, instruction, before, marked, entries } = contents;
  const columns = labelColumns(styles);
  const rows = entries.map(({ level, text, bookmark }, index) => {
    const opening =
      index === 0 ? `${fieldRun('begin')}<w:r>${instruction[0]}</w:r>${fieldRun('separate')}` : '';
    const closing = index === entries.length - 1 ? fieldRun('end') : '';
    const { properties, runs } = entry(level, text, columns.get(level));
    return (
      `<w:p><w:pPr>${properties}</w:pPr>${opening}` +
      `<w:hyperlink w:anchor="${bookmark}" w:history="1">${runs}</w:hyperlink>` +
      `${closing}</w:p>`
    );
  });
  const filled = control[0].replace(
    /<w:sdtContent>[\s\S]*<\/w:sdtContent>/,
    `<w:sdtContent>${rows.join('')}</w:sdtContent>`
  );
  return before + filled + marked;
}

/**
 * The contents for the PDF: entries without the field, each ending in a PAGEREF to its
 * heading, which LibreOffice lays out where it would keep a field's entries plain.
 */
export function printedContents(document: string, styles: string): string {
  const columns = labelColumns(styles);
  if (columns.size === 0) return document;
  const contents = contentsOf(document, styles);
  if (!contents) return document;
  const { before, marked, entries } = contents;
  const rows = entries.map(({ level, text, bookmark }) => {
    const { properties, runs } = entry(level, text, columns.get(level));
    return (
      `<w:p><w:pPr>${properties}</w:pPr>` +
      `<w:hyperlink w:anchor="${bookmark}" w:history="1">${runs}</w:hyperlink>` +
      `<w:r><w:tab/></w:r>${fieldRun('begin')}` +
      `<w:r><w:instrText xml:space="preserve"> PAGEREF ${bookmark} \\h </w:instrText></w:r>` +
      `${fieldRun('separate')}${fieldRun('end')}</w:p>`
    );
  });
  return before + rows.join('') + marked;
}
