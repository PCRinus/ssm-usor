import PizZip from 'pizzip';

import { type AnnexDomain, annexTemplate } from './annex-template';
import { textWidth } from './arial-width';
import { renderTemplateZip, type TemplateData } from './render';
import { decode } from './text';

// The shape of `instructionBodySchema` in `@ssm-usor/contracts`, which this package does not
// depend on.
export type AnnexBlock =
  { kind: 'heading'; text: string } | { kind: 'article'; paragraphs: readonly string[] };

export interface AnnexBody {
  blocks: readonly AnnexBlock[];
}

interface AnnexItem {
  marker: string;
  text: string;
}

export interface AnnexParagraph {
  heading: string | false;
  article: { number: number; text: string } | false;
  paragraph: string | false;
  item1: AnnexItem | false;
  item2: AnnexItem | false;
  item3: AnnexItem | false;
  dash1?: { text: string } | false;
  dash2?: { text: string } | false;
  dash3?: { text: string } | false;
}

const marker = /^(\(?\p{Ll}{1,4}\)|\(?\d{1,3}(?:\.\d{1,3})*[.)]|[–—\-•·▪◦●○■►➢✓*])\s+/u;

const alineat = /^\(\d{1,3}\)$/u;
const leadingAlineat = /^\((\d{1,3})\)\s+(?=\S)/u;
const sourceNote = /^\(Preluare din (?:[^()]|\([^()]*\))+\)/iu;

function splitFireAlineats(paragraphs: readonly string[]) {
  const result: string[] = [];
  let number = 0;
  for (const paragraph of paragraphs) {
    let text = paragraph;
    const note = sourceNote.exec(text)?.[0];
    if (note && leadingAlineat.test(text.slice(note.length).trimStart())) {
      result.push(note);
      text = text.slice(note.length).trimStart();
    }

    const leading = leadingAlineat.exec(text) ?? /:\s+\((1)\)\s+(?=\S)/u.exec(text);
    if (leading) number = Number(leading[1]);
    let start = 0;
    for (const boundary of text.matchAll(/[.!?]\s+(?=\((\d{1,3})\)\s+\p{Lu})/gu)) {
      if (!number || Number(boundary[1]) !== number + 1) continue;
      const before = text.slice(start, boundary.index + 1);
      if (
        boundary[0].startsWith('.') &&
        /(?:^|[^\p{L}])(?:alin|art|pct|lit|nr|par|cap|secț|etc|\p{L})\.$/iu.test(before)
      ) {
        continue;
      }
      result.push(before);
      start = boundary.index + boundary[0].length;
      number += 1;
    }
    result.push(text.slice(start));
  }
  return result;
}

const markerKind = (label: string) =>
  alineat.test(label)
    ? 'alineat'
    : /\d/u.test(label)
      ? 'number'
      : /\p{L}/u.test(label)
        ? 'letter'
        : 'bullet';

const empty: AnnexParagraph = {
  heading: false,
  article: false,
  paragraph: false,
  item1: false,
  item2: false,
  item3: false,
};

// A paragraph that opens with a marker hangs from it, one tier deeper for each kind of marker
// its article met before ("a)" under "1."). An alineat ("(2)") divides the article itself, as
// in the orders the fire-safety annexes copy, so it never hangs under the letters before it. With
// `articles`, an alineat starts at the margin and `headingLineOfItsOwn` can set "Art. N."
// on a line of its own.
export function annexParagraphs(
  body: AnnexBody,
  { articles = false, fireSafety = false } = {}
): AnnexParagraph[] {
  const paragraphs: AnnexParagraph[] = [];
  let number = 0;
  for (const block of body.blocks) {
    if (block.kind === 'heading') {
      paragraphs.push({ ...empty, heading: block.text });
      continue;
    }
    number += 1;
    const lines = fireSafety ? splitFireAlineats(block.paragraphs) : block.paragraphs;
    const [first = '', ...rest] = lines;
    const alone = articles && headingLineOfItsOwn(lines);
    const note = fireSafety ? sourceNote.exec(first)?.[0] : undefined;
    const firstBody = note ? first.slice(note.length).trimStart() : first;
    const titled = alone ? /^(.*?:)\s+(\(1\)\s.*)$/su.exec(firstBody) : null;
    const leading = !alone ? [] : titled ? [titled[1]!, titled[2]!] : firstBody ? [firstBody] : [];
    paragraphs.push({ ...empty, article: { number, text: alone ? (note ?? '') : first } });
    let tiers: string[] = !articles && /^\(1\)\s/u.test(first) ? ['alineat'] : [];
    for (const text of [...leading, ...rest]) {
      const match = marker.exec(text);
      const kind = match && markerKind(match[1]!);
      if (!match || (articles && kind === 'alineat')) {
        paragraphs.push({ ...empty, paragraph: text });
        if (match) tiers = [];
        continue;
      }
      if (kind === 'alineat') tiers = [kind];
      else if (!tiers.includes(kind!)) tiers.push(kind!);
      const tier = Math.min(tiers.indexOf(kind!) + 1, 3) as 1 | 2 | 3;
      paragraphs.push({
        ...empty,
        [`item${tier}`]: { marker: match[1]!, text: text.slice(match[0].length) },
      });
    }
  }
  return paragraphs;
}

// The common part's rule (heading_line_of_its_own in tools/import/typography.py): an article of
// alineats, "(1)" first or further on, whose first paragraph introduces a list, or that holds a
// second paragraph besides its list items, prints "Art. N." on a line of its own; any other runs
// on after its label.
export function headingLineOfItsOwn(paragraphs: readonly string[]) {
  const [first = '', ...rest] = paragraphs;
  if (/^\(1\)\s|:\s+\(1\)\s/u.test(first)) return true;
  if (rest.some((text) => /^\(\d{1,3}\)\s/u.test(text) || !marker.test(text))) return true;
  return first.endsWith(':') && rest.length > 0 && marker.test(rest[0]!);
}

const tiers = ['1', '2', '3'] as const;

// "»" opens a list item only in the occupational safety annex, which prints it as a dash.
const withTypedDashes = (body: AnnexBody): AnnexBody => ({
  blocks: body.blocks.map((block) =>
    block.kind === 'article'
      ? {
          ...block,
          paragraphs: block.paragraphs.map((text, index) =>
            index > 0 ? text.replace(/^»(?=\s)/u, '–') : text
          ),
        }
      : block
  ),
});

function withDashes(paragraphs: AnnexParagraph[]): AnnexParagraph[] {
  return paragraphs.map((paragraph) => {
    const tier = tiers.find((each) => {
      const item = paragraph[`item${each}`];
      return item && markerKind(item.marker) === 'bullet';
    });
    if (!tier) return { ...paragraph, dash1: false, dash2: false, dash3: false };
    const item = paragraph[`item${tier}`] as AnnexItem;
    return {
      ...paragraph,
      [`item${tier}`]: false,
      dash1: false,
      dash2: false,
      dash3: false,
      [`dash${tier}`]: { text: item.text },
    };
  });
}

const decodedAnnexTemplates: Partial<Record<AnnexDomain, Uint8Array>> = {};

function cachedAnnexTemplate(domain: AnnexDomain) {
  return (decodedAnnexTemplates[domain] ??= annexTemplate(domain));
}

export function renderAnnexZip(domain: AnnexDomain, body: AnnexBody, data: TemplateData): PizZip {
  const paragraphs = annexParagraphs(domain === 'ssm' ? withTypedDashes(body) : body, {
    articles: true,
    fireSafety: domain === 'su',
  });
  const { zip } = renderTemplateZip(cachedAnnexTemplate(domain), {
    ...data,
    paragraphs: withDashes(paragraphs),
  });
  const part = zip.file('word/document.xml')!;
  const xml = part.asText();
  const styled = boldAlineats(xml);
  const fireSafety = domain === 'su';
  zip.file(
    part.name,
    keptWithWhatFollows(fireSafety ? italicSourceNotes(styled) : styled, fireSafety)
  );
  return zip;
}

// `data` is what the own instructions' header merges (`issueDate`, `provider`, `client`,
// `branding`, and for `su` `fireSafetyTechnician`) with the annex's `number`, `title` and
// `versionDate`.
export function renderAnnex(domain: AnnexDomain, body: AnnexBody, data: TemplateData): Uint8Array {
  return renderAnnexZip(domain, body, data).generate({
    type: 'uint8array',
    compression: 'DEFLATE',
  });
}

// An alineat's label is bold, as in the common part; the paragraph is one run of the member's text.
function boldAlineats(xml: string) {
  return xml.replace(
    /(<w:p\b[^>]*>(?:(?!<\/w:p>)[\s\S])*?<w:pStyle w:val="AnnexParagraph"\/>(?:(?!<\/w:p>)[\s\S])*?)<w:r>(<w:rPr>(?:(?!<\/w:rPr>)[\s\S])*<\/w:rPr>)?<w:t(?: [^>]*)?>(\(\d{1,3}\))(\s[^<]*)<\/w:t><\/w:r>/g,
    (_, before: string, properties: string | undefined, label: string, rest: string) => {
      const plain = properties ?? '<w:rPr></w:rPr>';
      const bold = plain.replace(
        /<w:rPr>((?:<w:rStyle\b[^>]*\/>)?(?:<w:rFonts\b[^>]*\/>)?)/,
        '<w:rPr>$1<w:b/>'
      );
      return `${before}<w:r>${bold}<w:t>${label}</w:t></w:r><w:r>${plain}<w:t xml:space="preserve">${rest}</w:t></w:r>`;
    }
  );
}

const annexParagraph =
  /<w:p\b[^>]*>(?:(?!<\/w:p>)[\s\S])*?<w:pStyle w:val="(Annex\w+)"\/>(?:(?!<\/w:p>)[\s\S])*<\/w:p>/g;

function italicSourceNotes(xml: string) {
  return xml.replace(annexParagraph, (paragraph, style: string) => {
    if (style !== 'AnnexArticle' && style !== 'AnnexParagraph') return paragraph;
    return paragraph.replace(
      /<w:r>(<w:rPr>(?:(?!<\/w:rPr>)[\s\S])*<\/w:rPr>)(<w:tab\/>)?<w:t(?: [^>]*)?>(\(Preluare din [^<]*)<\/w:t><\/w:r>/i,
      (run, plain: string, tab: string | undefined, text: string) => {
        const note = sourceNote.exec(text)?.[0];
        if (!note) return run;
        const rest = text.slice(note.length);
        const italic = plain.replace('</w:rPr>', '<w:i/><w:iCs/></w:rPr>');
        return (
          `<w:r>${italic}${tab ?? ''}<w:t xml:space="preserve">${note}</w:t></w:r>` +
          (rest ? `<w:r>${plain}<w:t xml:space="preserve">${rest}</w:t></w:r>` : '')
        );
      }
    );
  });
}

// What the body says is known only once merged: a line that ends with ":" keeps with the list it
// introduces, "Art. N." on a line of its own with its text, and the last paragraph with the closing "Acte normative" line, which is otherwise
// left alone on a page.
function keptWithWhatFollows(xml: string, fireSafety: boolean) {
  const paragraphs = [...xml.matchAll(annexParagraph)];
  const acts = paragraphs.findIndex((match) => match[1] === 'AnnexActs');
  const next = paragraphs.map((match, index) => {
    const text = [...match[0].matchAll(/<w:t\b[^>]*>([^<]*)<\/w:t>/g)]
      .map((piece) => piece[1])
      .join('')
      .trim();
    const articleTail = /^Art\. \d+\.(.*)$/su.exec(text)?.[1];
    return (
      (match[1] !== 'AnnexHeading' && match[1] !== 'AnnexActs' && text.endsWith(':')) ||
      (match[1] === 'AnnexArticle' &&
        (articleTail === '' ||
          (articleTail &&
            match[0].includes('<w:i/>') &&
            sourceNote.exec(articleTail)?.[0] === articleTail))) ||
      index === acts - 1
    );
  });
  if (fireSafety) keepFireAnnexGroups(paragraphs, next);
  let index = 0;
  return xml.replace(annexParagraph, (paragraph) => {
    const keep = next[index] && !/<w:keepNext\/>/.test(paragraph);
    index += 1;
    return keep
      ? paragraph.replace(/(<w:pStyle w:val="Annex\w+"\/>)/, '$1<w:keepNext/>')
      : paragraph;
  });
}

// The page holds about 13200 twips of text; the room and the line height leave a margin for
// LibreOffice and Word setting lines differently.
const annexTextWidth = 9355;
const annexKeepRoom = 11500;
const annexLineHeight = 260;
const listIndent = 360;
const listLabelWidth = 454;

function annexLines(paragraph: string, style: string) {
  const tier = Number(style.at(-1)) || 0;
  const indent = tier
    ? tier * listIndent + (style.startsWith('AnnexItem') ? listLabelWidth : listIndent)
    : style === 'AnnexArticle'
      ? 1080
      : 0;
  const width = annexTextWidth - indent;
  const space = textWidth(' ', 20);
  return paragraph.split(/<w:(?:br|cr)\b[^>]*\/>/).reduce((total, line) => {
    const text = decode(
      [...line.matchAll(/<w:t\b[^>]*>([^<]*)<\/w:t>|<w:tab\/>/g)]
        .map((match) => match[1] ?? ' ')
        .join('')
    );
    let remaining = width;
    for (const word of text.trim().split(/\s+/u)) {
      const length = textWidth(word, 20, style === 'AnnexHeading');
      if (remaining < length && remaining < width) {
        total += 1;
        remaining = width;
      }
      const wrapped = Math.max(0, Math.ceil(length / width) - 1);
      total += wrapped;
      remaining -= length - wrapped * width + space;
    }
    return total + 1;
  }, 0);
}

const spacing: Record<string, number> = { AnnexHeading: 400, AnnexActs: 240, AnnexArticle: 120 };

function keepFireAnnexGroups(paragraphs: RegExpMatchArray[], next: boolean[]) {
  const styles = paragraphs.map((match) => match[1]!);
  const lines = paragraphs.map(([paragraph], index) => annexLines(paragraph, styles[index]!));
  const heights = lines.map(
    (count, index) => count * annexLineHeight + (spacing[styles[index]!] ?? 40)
  );
  const keeps = (index: number) => next[index] || styles[index] === 'AnnexHeading';
  const keep = (first: number, last: number) => {
    let start = first;
    let end = last;
    while (start > 0 && keeps(start - 1)) start -= 1;
    while (keeps(end)) end += 1;
    if (heights.slice(start, end + 1).reduce((sum, each) => sum + each, 0) > annexKeepRoom) {
      return false;
    }
    next.fill(true, first, last);
    return true;
  };
  for (let start = 0; start < styles.length; start += 1) {
    const style = styles[start]!;
    if (
      style === 'AnnexParagraph' &&
      lines[start] === 1 &&
      /^Annex(?:Article|Paragraph|Item|Dash)/.test(styles[start - 1] ?? '') &&
      /^Annex(?:Article|Heading|Acts)$/.test(styles[start + 1] ?? '')
    ) {
      keep(start - 1, start);
    }
    if (!style.startsWith('AnnexItem')) continue;
    let end = start;
    while (styles[end + 1] === style) end += 1;
    if (end > start) {
      const lead = /^Annex(?:Paragraph|Article)$/.test(styles[start - 1] ?? '');
      const short = end - start < 4 && lines.slice(start, end + 1).every((count) => count <= 2);
      if (!short || !keep(lead ? start - 1 : start, end)) keep(end - 1, end);
    }
    start = end;
  }
}

const relationshipTypes = {
  header: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/header',
  footer: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer',
} as const;

const contentTypes = {
  header: 'application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml',
  footer: 'application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml',
} as const;

const finalSection = /<w:sectPr\b[^>]*>(?:(?!<w:sectPr\b)[\s\S])*?<\/w:sectPr>\s*<\/w:body>/;

function splitBody(xml: string) {
  const open = /<w:body>/.exec(xml);
  const section = finalSection.exec(xml);
  if (!open || !section) throw new Error('A Word document without a body or a final section.');
  const sectPr = section[0].replace(/\s*<\/w:body>$/, '');
  return {
    before: xml.slice(0, open.index + open[0].length),
    content: xml.slice(open.index + open[0].length, section.index),
    sectPr,
    after: xml.slice(section.index + sectPr.length),
  };
}

// A section ends with the paragraph that holds its properties.
function closeSection(content: string, sectPr: string) {
  const last = /<w:p\b(?:(?!<w:p\b)[\s\S])*<\/w:p>\s*$/.exec(content);
  if (!last || /<w:sectPr\b/.test(last[0])) return `${content}<w:p><w:pPr>${sectPr}</w:pPr></w:p>`;
  const paragraph = last[0];
  const closed = /<w:pPr>[\s\S]*?<\/w:pPr>/.test(paragraph)
    ? paragraph.replace(/<\/w:pPr>/, `${sectPr}</w:pPr>`)
    : paragraph.replace(/^(<w:p\b[^>]*?)(\/?)>/, (_, open: string, selfClosing: string) =>
        selfClosing ? `${open}><w:pPr>${sectPr}</w:pPr></w:p>` : `${open}><w:pPr>${sectPr}</w:pPr>`
      );
  return content.slice(0, last.index) + closed;
}

function relationshipTargets(rels: string) {
  const targets = new Map<string, string>();
  for (const match of rels.matchAll(/<Relationship\b[^>]*\/>/g)) {
    const id = /\bId="([^"]+)"/.exec(match[0])?.[1];
    const target = /\bTarget="([^"]+)"/.exec(match[0])?.[1];
    if (id && target) targets.set(id, target);
  }
  return targets;
}

function stylesById(styles: string) {
  const byId = new Map<string, string>();
  for (const match of styles.matchAll(/<w:style\b[^>]*>[\s\S]*?<\/w:style>/g)) {
    const id = /w:styleId="([^"]+)"/.exec(match[0])?.[1];
    if (id) byId.set(id, match[0]);
  }
  return byId;
}

// Word 2013's layout (compatibility mode 15) puts a table's lines on its indent; the modes
// before it put its text there and its lines a cell's padding further out. A revision generated
// before its set moved to mode 15 keeps its own settings, so the annexes appended to it take its
// mode by moving their tables' indents by their left padding (tools/import/word_layout.py).
const compatibilityMode = (settings: string | undefined) =>
  Number(
    /<w:compatSetting\b(?=[^>]*\bw:name="compatibilityMode")[^>]*\bw:val="(\d+)"/.exec(
      settings ?? ''
    )?.[1] ?? 12
  );

const isWord2013 = (mode: number) => mode >= 15;

// Word's default left padding of a cell when the table names none, 0.08".
const defaultCellPadding = 108;

function indentTablesFor(xml: string, fromWord2013: boolean, toWord2013: boolean) {
  if (fromWord2013 === toWord2013) return xml;
  const direction = toWord2013 ? -1 : 1;
  return xml.replace(/<w:tblPr>[\s\S]*?<\/w:tblPr>/g, (properties) => {
    const margins = /<w:tblCellMar>[\s\S]*?<\/w:tblCellMar>/.exec(properties)?.[0] ?? '';
    const padding = Number(
      /<w:(?:left|start)\b[^>]*\bw:w="(\d+)"/.exec(margins)?.[1] ?? defaultCellPadding
    );
    const indent = Number(/<w:tblInd\b[^>]*\bw:w="(-?\d+)"/.exec(properties)?.[1] ?? 0);
    const moved = `<w:tblInd w:w="${indent + direction * padding}" w:type="dxa"/>`;
    if (/<w:tblInd\b/.test(properties)) return properties.replace(/<w:tblInd\b[^>]*\/>/, moved);
    const following =
      /<w:(?:tblBorders|shd|tblLayout|tblCellMar|tblLook|tblCaption|tblDescription)\b/.exec(
        properties
      );
    return following
      ? `${properties.slice(0, following.index)}${moved}${properties.slice(following.index)}`
      : properties.replace(/<\/w:tblPr>$/, `${moved}</w:tblPr>`);
  });
}

// In one file `NUMPAGES` counts every section's pages. `SECTIONPAGES` counts a section's own,
// but LibreOffice prints it as the number saved in the file, so by default the boxes print
// "Pag. X" without "din Y" (ADR 034, "The Word download").
export type AnnexPageCount = 'section' | 'none';

export function appendAnnexes(
  common: Uint8Array,
  annexes: readonly (Uint8Array | PizZip)[],
  { pageCount = 'none' }: { pageCount?: AnnexPageCount } = {}
): Uint8Array {
  if (annexes.length === 0) return common;
  const zip = new PizZip(common);
  const documentXml = zip.file('word/document.xml')!.asText();
  let rels = zip.file('word/_rels/document.xml.rels')!.asText();
  let types = zip.file('[Content_Types].xml')!.asText();
  let styles = zip.file('word/styles.xml')!.asText();
  const knownStyles = stylesById(styles);
  const usedIds = new Set([...rels.matchAll(/\bId="([^"]+)"/g)].map((match) => match[1]!));
  const nextId = () => {
    let index = usedIds.size + 1;
    while (usedIds.has(`rId${index}`)) index += 1;
    usedIds.add(`rId${index}`);
    return `rId${index}`;
  };

  const commonWord2013 = isWord2013(compatibilityMode(zip.file('word/settings.xml')?.asText()));
  const { before, content, sectPr, after } = splitBody(documentXml);
  if ((documentXml.match(/<w:sectPr\b/g) ?? []).length === 1) {
    const targets = relationshipTargets(rels);
    for (const [, id] of sectPr.matchAll(/<w:headerReference\b[^>]*r:id="([^"]+)"/g)) {
      const part = zip.file(`word/${targets.get(id!)}`);
      if (part) zip.file(part.name, countSectionPages(part.asText(), pageCount));
    }
  }
  let body = closeSection(content, sectPr);
  let lastSection = '';

  annexes.forEach((annex, annexIndex) => {
    const annexZip = annex instanceof PizZip ? annex : new PizZip(annex);
    const annexTargets = relationshipTargets(
      annexZip.file('word/_rels/document.xml.rels')!.asText()
    );
    const annexWord2013 = isWord2013(
      compatibilityMode(annexZip.file('word/settings.xml')?.asText())
    );
    const inCommonMode = (xml: string) => indentTablesFor(xml, annexWord2013, commonWord2013);
    const parts = splitBody(annexZip.file('word/document.xml')!.asText());
    const copied = new Map<string, string>();
    const sectionXml = parts.sectPr.replace(
      /<w:(header|footer)Reference\b([^>]*?)r:id="([^"]+)"([^>]*)\/>/g,
      (_, kind: 'header' | 'footer', head: string, id: string, tail: string) => {
        const target = annexTargets.get(id);
        if (!target) throw new Error(`An annex's ${kind} has no part.`);
        if (annexZip.file(`word/_rels/${target}.rels`)) {
          throw new Error(`An annex's ${kind} refers to other parts, which are not copied.`);
        }
        let newId = copied.get(target);
        if (!newId) {
          newId = nextId();
          copied.set(target, newId);
          const name = `annex${annexIndex + 1}-${target.replace(/^.*\//, '')}`;
          let xml = inCommonMode(annexZip.file(`word/${target}`)!.asText());
          if (kind === 'header') xml = countSectionPages(xml, pageCount);
          zip.file(`word/${name}`, xml);
          rels = rels.replace(
            /<\/Relationships>/,
            `<Relationship Id="${newId}" Type="${relationshipTypes[kind]}" Target="${name}"/></Relationships>`
          );
          types = types.replace(
            /<\/Types>/,
            `<Override PartName="/word/${name}" ContentType="${contentTypes[kind]}"/></Types>`
          );
        }
        return `<w:${kind}Reference${head}r:id="${newId}"${tail}/>`;
      }
    );
    const section = everyPageType(restartPages(sectionXml));

    for (const [id, style] of stylesById(annexZip.file('word/styles.xml')!.asText())) {
      if (knownStyles.has(id)) continue;
      knownStyles.set(id, style);
      styles = styles.replace(/<\/w:styles>/, `${style}</w:styles>`);
    }

    if (lastSection) body = closeSection(body, lastSection);
    body += inCommonMode(parts.content);
    lastSection = section;
  });

  zip.file('word/document.xml', `${before}${body}${lastSection}${after}`);
  zip.file('word/_rels/document.xml.rels', rels);
  zip.file('[Content_Types].xml', types);
  zip.file('word/styles.xml', styles);
  return zip.generate({ type: 'uint8array', compression: 'DEFLATE' });
}

function countSectionPages(header: string, pageCount: AnnexPageCount) {
  if (pageCount === 'section') {
    return header.replace(/(<w:instrText\b[^>]*>\s*)NUMPAGES\b/g, '$1SECTIONPAGES');
  }
  return header.replace(
    /<w:r\b(?:(?!<w:r\b)[\s\S])*?<w:t\b[^>]*>\s*din\s*<\/w:t><\/w:r>[\s\S]*?<w:instrText\b[^>]*>\s*NUMPAGES\b[\s\S]*?<w:fldChar w:fldCharType="end"\/><\/w:r>/g,
    ''
  );
}

function restartPages(sectPr: string) {
  if (/<w:pgNumType\b/.test(sectPr)) {
    return sectPr.replace(/<w:pgNumType\b([^>]*?)\/>/, (_, attributes: string) => {
      const kept = attributes.replace(/\s+w:start="\d+"/, '');
      return `<w:pgNumType${kept} w:start="1"/>`;
    });
  }
  return sectPr.replace(/(<w:pgMar\b[^>]*\/>)/, '$1<w:pgNumType w:start="1"/>');
}

// A section without a header of a kind takes the one before it, the common part's.
function everyPageType(sectPr: string) {
  let section = sectPr;
  for (const kind of ['header', 'footer'] as const) {
    const reference = new RegExp(`<w:${kind}Reference\\b[^>]*w:type="default"[^>]*/>`).exec(
      section
    );
    if (!reference) continue;
    for (const type of ['even', 'first']) {
      if (new RegExp(`<w:${kind}Reference\\b[^>]*w:type="${type}"`).test(section)) continue;
      section = section.replace(
        reference[0],
        `${reference[0]}${reference[0].replace('w:type="default"', `w:type="${type}"`)}`
      );
    }
  }
  return section;
}
