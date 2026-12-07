// How the house tables stay together on a page, laid over again once
// the loops have repeated their rows: the import sets the same rule on the template, where a
// loop is still one row (`tools/import/table_style.py`, which holds its reasons). Only the
// tables it drew in the house style, which name the table style `HouseTable`, are touched.

import { textWidth } from './arial-width';
import { decode } from './text';

const houseTable = 'HouseTable';
const wholeRows = 6;
const tallRowText = 700;
// In twips.
const tallRowRoom = 280 * 20;
const keepRoom = 340 * 20;
const portraitKeepRoom = 580 * 20;
const referenceRoom = 400 * 20;
const padding = { vertical: 80, horizontal: 170 };
const characterWidth = 0.55;
const lineHeight = 1.15;
const emptyMark = '—';
// A column of these holds short values whatever they are; one of these, names and text.
const valueColumn =
  /^(nr\.?\s*(crt|întreb)|data\b|durata|nivel\b|nivelul|clas[ae]\b|cantitate|număr|nr\. bucăți|cod risc|termen|lunile|punctaj|răspunsul)/i;
const textColumn = /^(nume|numele|denumire|persoan|semnătur|observa|cine)/i;
// A list people sign by hand: a column of its header asks for the signature.
const signatureColumn = /^semnătur/i;
const shortWords = 3;
const shortText = 24;
const dashes = new Set(['-', '--', '–', '—', '---']);

const rowPattern = /<w:tr\b[^>]*>[\s\S]*?<\/w:tr>/g;
const cellPattern = /<w:tc\b[^>]*>[\s\S]*?<\/w:tc>/g;
const paragraphPattern = /<w:p\b[^>]*\/>|<w:p\b[^>]*>[\s\S]*?<\/w:p>/g;
const textPattern = /(<w:t\b[^>]*>)([^<]*)(<\/w:t>)/g;

const textOf = (xml: string) => [...xml.matchAll(textPattern)].map((match) => match[2]).join('');
const lengthOf = (text: string) => text.replace(/&\w+;/g, '_').length;

export function topLevelTables(xml: string) {
  const spans: [number, number][] = [];
  let depth = 0;
  let start = 0;
  for (const match of xml.matchAll(/<(\/?)w:tbl>/g)) {
    if (!match[1]) {
      if (depth === 0) start = match.index;
      depth += 1;
    } else {
      depth -= 1;
      if (depth === 0) spans.push([start, match.index + match[0].length]);
    }
  }
  return spans;
}

const cellProperties = (cell: string) =>
  /^<w:tc\b[^>]*>\s*<w:tcPr>([\s\S]*?)<\/w:tcPr>/.exec(cell)?.[1] ?? '';
const rowProperties = (row: string) =>
  /^<w:tr\b[^>]*>(?:<w:tblPrEx>[\s\S]*?<\/w:tblPrEx>)?\s*<w:trPr>([\s\S]*?)<\/w:trPr>/.exec(
    row
  )?.[1] ?? '';
export const spanOf = (cell: string) =>
  Number(/<w:gridSpan w:val="(\d+)"/.exec(cellProperties(cell))?.[1] ?? 1);
const continuesMerge = (cell: string) => {
  const merge = /<w:vMerge(?: w:val="(\w+)")?\/>/.exec(cellProperties(cell));
  return merge !== null && merge[1] !== 'restart';
};
export const isHeader = (row: string) =>
  /<w:tblHeader(?: w:val="(?:true|1|on)")?\/>/.test(rowProperties(row));
const runPattern = /<w:r\b[^>]*>[\s\S]*?<\/w:r>/g;

/** In half-points: the first run's with text, else the paragraph mark's, as the import guesses. */
export function paragraphSize(paragraph: string) {
  const run = [...paragraph.matchAll(runPattern)].find(([each]) => textOf(each).trim());
  const runProperties = run && /<w:rPr>[\s\S]*?<\/w:rPr>/.exec(run[0])?.[0];
  const mark = /<w:pPr>[\s\S]*?<\/w:pPr>/.exec(paragraph)?.[0];
  return (runProperties && sizeOf(runProperties)) || (mark && sizeOf(mark)) || 20;
}

const sizeOf = (xml: string) => {
  const size = /<w:sz w:val="(\d+)"\/>/.exec(xml);
  return size ? Number(size[1]) : null;
};

export function columnsOf(row: string) {
  let column = 0;
  return [...row.matchAll(cellPattern)].map((match) => {
    const placed = { column, cell: match[0] };
    column += spanOf(match[0]);
    return placed;
  });
}

function leastHeight(row: string) {
  const height = /<w:trHeight w:val="(\d+)"(?: w:hRule="(\w+)")?\/>/.exec(rowProperties(row));
  return height && height[2] !== 'auto' ? Number(height[1]) : 0;
}

/** A row's height in twips, guessed from its text: enough to tell a row that may take a page. */
function estimatedHeight(row: string, grid: number[], withSpacing = false) {
  let tallest = 0;
  for (const { column, cell } of columnsOf(row)) {
    if (continuesMerge(cell)) continue;
    const width = cellWidth(cell, column, grid);
    const rotated = cellProperties(cell).includes('<w:textDirection');
    let height = padding.vertical;
    for (const [paragraph] of cell.matchAll(paragraphPattern)) {
      height += estimatedParagraphHeight(paragraph, width, rotated, withSpacing);
    }
    tallest = Math.max(tallest, height);
  }
  return Math.max(tallest, leastHeight(row));
}

function estimatedParagraphHeight(
  paragraph: string,
  width: number,
  rotated = false,
  withSpacing = false
) {
  const lines = rotated ? 1 : paragraphLines(paragraph, width);
  const height = lines * lineHeight * paragraphSize(paragraph) * 10;
  if (!withSpacing) return height;
  const spacing = /<w:spacing\b[^>]*\/>/.exec(paragraph)?.[0] ?? '';
  return [...spacing.matchAll(/ w:(?:before|after)="(\d+)"/g)].reduce(
    (total, [, value]) => total + Number(value),
    height
  );
}

// The fill of a row of one cell across the table that names the group of rows under it: 6's
// post names. Its risk groups name theirs in bold.
const groupFill = 'F1F4EF';
const boldRun = /<w:rPr>(?:(?!<\/w:rPr>)[\s\S])*<w:b(?: w:val="(?:true|1|on)")?\/>/;
const isGroupRow = (row: string, grid: number[]) => {
  const cells = columnsOf(row);
  if (cells.length !== 1 || spanOf(cells[0]!.cell) !== grid.length) return false;
  if (cellProperties(cells[0]!.cell).includes(`w:fill="${groupFill}"`)) return true;
  const said = [...row.matchAll(runPattern)].filter(([run]) => textOf(run).trim());
  return said.length > 0 && said.every(([run]) => boldRun.test(run));
};

function keepTogether(
  rows: string[],
  header: number,
  grid: number[],
  room: number,
  policy: ReadonlySet<string>,
  trailingRoom: number
) {
  const heights = rows.map((row) => estimatedHeight(row, grid));
  const headerHeight = sum(heights, 0, header);
  const tall = rows.map((row, index) =>
    policy.has('rubrics')
      ? heights[index]! + headerHeight > room
      : lengthOf(textOf(row)) > tallRowText || heights[index]! > tallRowRoom
  );
  const dateBreak =
    policy.has('date-tail') && trailingRoom > 0 && sum(heights, 0) + trailingRoom > room;
  const groups = rows.map(
    (row, index) => index >= header && index < rows.length - 1 && isGroupRow(row, grid)
  );
  const spareTail = policy.has('spare-tail');
  const finish = (keeps: boolean[]) => {
    const tailRows = policy.has('closing-four') ? 4 : spareTail ? 3 : 2;
    const internal =
      policy.has('free-tail') || dateBreak
        ? keeps
        : tiedTail(keeps, heights, tall, header, room, tailRows);
    keepWithTail(
      internal,
      heights,
      tall,
      header,
      room,
      trailingRoom,
      dateBreak && !policy.has('free-tail') ? 2 : 1
    );
    return internal;
  };
  if (tall.some(Boolean)) {
    return {
      cantSplit: tall.map((each) => !each),
      keeps: finish(groups),
    };
  }
  const total = (count: number) => heights.slice(0, count).reduce((sum, each) => sum + each, 0);
  let chain: number;
  // A list people sign by hand may start under the text that asks for the signatures, as the
  // acknowledgement after a decision does, rather than leave most of that page empty.
  const signed = policy.has('signed') || isSignedList(rows, header);
  if (
    (!signed || spareTail) &&
    !dateBreak &&
    !policy.has('breakable') &&
    rows.length - header <= wholeRows &&
    total(rows.length) <= room
  ) {
    chain = rows.length - 1;
  } else {
    // A row keeps with the next one: the header and the first body row tie the second to them.
    chain = Math.min(header + 1, rows.length - 1);
    while (chain > 0 && total(chain + 1) > room) chain -= 1;
  }
  const keeps = rows.map((_, index) => index < chain || groups[index]!);
  if (policy.has('pauses')) {
    for (let index = header + 1; index < rows.length - 1; index += 1) {
      if (textOf(rows[index]!).trim() === 'PAUZA') {
        keeps[index - 1] = true;
        keeps[index] = true;
      }
    }
    if (policy.has('introductory-plan')) {
      const start = rows.findIndex((row) => textOf(row).startsWith('11.'));
      if (start >= header && total(header) + sum(heights, start) <= room) {
        keeps.fill(true, start, -1);
      }
    }
    capRowKeeps(keeps, heights, header, room);
  }
  return {
    cantSplit: rows.map(() => true),
    keeps: finish(keeps),
  };
}

const sum = (values: number[], start: number, end?: number) =>
  values.slice(start, end).reduce((total, each) => total + each, 0);

function capRowKeeps(keeps: boolean[], heights: number[], header: number, room: number) {
  let start = 0;
  for (let index = 0; index < keeps.length - 1; index += 1) {
    if (
      keeps[index] &&
      sum(heights, start, index + 2) + sum(heights, 0, Math.min(start, header)) > room
    )
      keeps[index] = false;
    if (!keeps[index]) start = index + 1;
  }
}

function keepWithTail(
  keeps: boolean[],
  heights: number[],
  tall: boolean[],
  header: number,
  room: number,
  trailingRoom: number,
  minimumRows: number
) {
  const last = keeps.length - 1;
  if (last < 0 || !trailingRoom || tall[last]) return;
  const first = Math.min(last, Math.max(header, last - minimumRows + 1));
  const latest = tall.slice(first).some(Boolean) ? last : first;
  let start = latest;
  while (start > 0 && keeps[start - 1]) start -= 1;
  let moving = sum(heights, start) + sum(heights, 0, Math.min(start, header)) + trailingRoom;
  while (start < latest && moving > room) {
    if (start >= header) moving -= heights[start]!;
    start += 1;
  }
  if (moving <= room) {
    if (start > 0) keeps[start - 1] = false;
    keeps.fill(true, start);
  } else if (latest < last) {
    keepWithTail(keeps, heights, tall, header, room, trailingRoom, 1);
  }
}

/**
 * The last body rows kept together, so the last never stands alone under the header repeated
 * on the next page, and two rows left for write-ins take the last named signer with them;
 * a longer closing group falls back to two rows, and none move where one may split or the
 * rows that would then move together, with that header, do not fit on a page.
 */
function tiedTail(
  keeps: boolean[],
  heights: number[],
  tall: boolean[],
  header: number,
  room: number,
  count: number
): boolean[] {
  const last = keeps.length - 1;
  const first = Math.max(last - count + 1, header);
  if (first >= last || tall.slice(first).some(Boolean)) {
    return count > 2 ? tiedTail(keeps, heights, tall, header, room, 2) : keeps;
  }
  let start = first;
  while (start > 0 && keeps[start - 1]) start -= 1;
  const moving = sum(heights, start) + (start >= header ? sum(heights, 0, header) : 0);
  if (moving > room) return count > 2 ? tiedTail(keeps, heights, tall, header, room, 2) : keeps;
  return keeps.map((keep, index) => keep || (index >= first && index < last));
}

// The properties that open `rest`, to their own closing tag: a paragraph's `w:pPrChange` holds
// another `w:pPr`, whose end is not the end of the paragraph's.
function leadingProperties(rest: string, tag: string) {
  if (new RegExp(`^<w:${tag}(?:\\s[^>]*)?/>`).test(rest)) {
    const whole = /^<[^>]*>/.exec(rest)![0];
    return { whole, inner: '' };
  }
  const opening = new RegExp(`^<w:${tag}(?:\\s[^>]*)?>`).exec(rest);
  if (!opening) return null;
  const tags = new RegExp(`<(/?)w:${tag}(?:\\s[^>]*)?(/?)>`, 'g');
  tags.lastIndex = opening[0].length;
  let depth = 1;
  for (let match = tags.exec(rest); match; match = tags.exec(rest)) {
    if (match[2]) continue;
    depth += match[1] ? -1 : 1;
    if (depth === 0) {
      return {
        whole: rest.slice(0, match.index + match[0].length),
        inner: rest.slice(opening[0].length, match.index),
      };
    }
  }
  return null;
}

function editProperties(xml: string, tag: string, change: (inner: string) => string) {
  let element = xml;
  if (element.endsWith('/>') && element.split('<').length === 2) {
    const name = /^<(w:\w+)/.exec(element)![1];
    element = `${element.slice(0, -2)}></${name}>`;
  }
  const opening = /^<w:\w+\b[^>]*>(?:<w:tblPrEx>[\s\S]*?<\/w:tblPrEx>)?/.exec(element)![0].length;
  const rest = element.slice(opening);
  const found = leadingProperties(rest, tag);
  const inner = found?.inner ?? '';
  // A revision is the properties' last child; its own copy of them is not edited.
  const revision =
    new RegExp(`<w:${tag}Change\\b[\\s\\S]*</w:${tag}Change>$`).exec(inner)?.[0] ?? '';
  const edited = change(inner.slice(0, inner.length - revision.length));
  const changed = edited || revision ? edited + revision : '';
  const after = opening + (found ? found.whole.length : 0);
  return (
    element.slice(0, opening) +
    (changed ? `<w:${tag}>${changed}</w:${tag}>` : '') +
    element.slice(after)
  );
}

const keepNextPattern = /<w:keepNext\b[^>]*\/>/g;

function keptWithNext(paragraph: string, keep: boolean, explicit = false) {
  return editProperties(paragraph, 'pPr', (inner) => {
    const without = inner.replace(keepNextPattern, '');
    if (!keep && !explicit) return without;
    const style = /^<w:pStyle\b[^>]*\/>/.exec(without)?.[0] ?? '';
    const setting = keep ? '<w:keepNext/>' : '<w:keepNext w:val="false"/>';
    return `${style}${setting}${without.slice(style.length)}`;
  });
}

const afterCantSplit = /<w:(?:trHeight|tblHeader|tblCellSpacing|jc|hidden|ins|del|trPrChange)\b/;

function withCantSplit(row: string, cantSplit: boolean) {
  return editProperties(row, 'trPr', (inner) => {
    const without = inner.replace(/<w:cantSplit\b[^>]*\/>/g, '');
    if (!cantSplit) return without;
    const at = afterCantSplit.exec(without)?.index ?? without.length;
    return `${without.slice(0, at)}<w:cantSplit/>${without.slice(at)}`;
  });
}

// The schema's order: what follows the alignment in a paragraph's properties.
const afterAlignment =
  /<w:(?:textDirection|textAlignment|textboxTightWrap|outlineLvl|divId|cnfStyle|rPr|sectPr|pPrChange)\b/;

function aligned(paragraph: string, value: 'center' | 'left') {
  return editProperties(paragraph, 'pPr', (inner) => {
    const without = inner.replace(/<w:jc\b[^>]*\/>/g, '');
    const at = afterAlignment.exec(without)?.index ?? without.length;
    return `${without.slice(0, at)}<w:jc w:val="${value}"/>${without.slice(at)}`;
  });
}

const centred = (paragraph: string) => aligned(paragraph, 'center');

function cellWidth(cell: string, column: number, grid: number[]) {
  return Math.max(
    grid.slice(column, column + spanOf(cell)).reduce((sum, each) => sum + each, 0) -
      padding.horizontal,
    200
  );
}

function paragraphLines(paragraph: string, width: number) {
  const size = paragraphSize(paragraph) / 2;
  return paragraph
    .split(/<w:(?:br|cr)\b[^>]*\/>/)
    .reduce(
      (sum, piece) =>
        sum +
        Math.max(1, Math.ceil((lengthOf(textOf(piece)) * characterWidth * size * 20) / width)),
      0
    );
}

/** The lines of text a cell holds, an empty paragraph none. */
function cellLines(cell: string, column: number, grid: number[], fire: boolean) {
  if (cellProperties(cell).includes('<w:textDirection')) return 1;
  const width = cellWidth(cell, column, grid);
  return [...cell.matchAll(paragraphPattern)]
    .filter(([paragraph]) => textOf(paragraph).trim())
    .reduce((sum, [paragraph]) => {
      if (!fire) return sum + paragraphLines(paragraph, width);
      const size = paragraphSize(paragraph);
      const pieces = paragraph.split(/<w:(?:br|cr)\b[^>]*\/>/);
      return pieces.reduce((lines, piece) => {
        const text = decode(textOf(piece)).trim().replaceAll('\u00ad', '');
        return lines + Math.max(1, Math.ceil(textWidth(text, size, boldRun.test(piece)) / width));
      }, sum);
    }, 0);
}

export function isSignedList(rows: string[], header: number) {
  return rows.slice(0, header).some((row) =>
    columnsOf(row).some(({ cell }) =>
      signatureColumn.test(
        textOf(cell)
          .replace(/\u00ad/g, '')
          .trim()
      )
    )
  );
}

/** The room for a table kept whole on the pages of its section, which the first section
 * properties after it describe. */
function pageRoom(following: string) {
  const size = /<w:pgSz\b[^>]*\/>/.exec(following)?.[0];
  if (!size) return keepRoom;
  const side = (name: string) => Number(new RegExp(`w:${name}="(\\d+)"`).exec(size)?.[1] ?? 0);
  return size.includes('w:orient="landscape"') || side('w') > side('h')
    ? keepRoom
    : portraitKeepRoom;
}

const isShort = (text: string) =>
  text === emptyMark ||
  /^\d/.test(text) ||
  /^[IVXL]+\.$/.test(text) ||
  (text.split(/\s+/).length <= shortWords && text.length <= shortText);

/** Per grid column, centred for short values and left for names and text; none where unknown. */
function columnAlignments(rows: string[], header: number, fire: boolean) {
  const labels = new Map<number, string[]>();
  for (const row of rows.slice(0, header)) {
    for (const { column, cell } of columnsOf(row)) {
      const label = textOf(cell)
        .replace(/\u00ad/g, '')
        .trim();
      if (!label) continue;
      for (let covered = column; covered < column + spanOf(cell); covered += 1)
        labels.set(covered, [...(labels.get(covered) ?? []), label]);
    }
  }
  const values = new Map<number, string[] | null>();
  for (const row of rows.slice(header)) {
    for (const { column, cell } of columnsOf(row)) {
      if (spanOf(cell) > 1 || continuesMerge(cell) || values.get(column) === null) continue;
      const text = textOf(cell).trim();
      const said = [...cell.matchAll(paragraphPattern)].filter(([each]) => textOf(each).trim());
      values.set(
        column,
        text.includes('{{')
          ? null
          : [...(values.get(column) ?? []), said.length > 1 ? `${text}\n` : text]
      );
    }
  }
  const alignments = new Map<number, 'center' | 'left'>();
  for (const [column, said] of values) {
    const named = labels.get(column) ?? [];
    if (named.some((label) => valueColumn.test(label))) alignments.set(column, 'center');
    else if (
      named.some(
        (label) =>
          textColumn.test(label) ||
          (fire &&
            (/^(?:Funcția|Amplasament|Locul|\d+\. Loc amplasare|Categorii de construcții)/i.test(
              label
            ) ||
              (label === 'Conținutul materialului de instruire' &&
                labels.get(0)?.includes('Luna'))))
      )
    )
      alignments.set(column, 'left');
    else if (said) {
      const filled = said.filter((text) => text && (fire ? !dashes.has(text) : text !== emptyMark));
      if (filled.length)
        alignments.set(
          column,
          filled.every(
            (text) => !text.endsWith('\n') && (isShort(text) || (fire && /^IPSU art\./i.test(text)))
          )
            ? 'center'
            : 'left'
        );
    }
  }
  return alignments;
}

function withVerticalAlignment(cell: string, value: 'center' | 'top') {
  return editProperties(cell, 'tcPr', (inner) => {
    const without = inner.replace(/<w:vAlign\b[^>]*\/>/g, '');
    const at = /<w:hideMark\b/.exec(without)?.index ?? without.length;
    return `${without.slice(0, at)}<w:vAlign w:val="${value}"/>${without.slice(at)}`;
  });
}

/**
 * A row of single lines reads centred; a row with more lines anywhere, or with a cell merged
 * down over the next row, reads from the top, so a group's name stands beside its first row.
 * A row of a list signed by hand is centred whatever it holds.
 */
function alignedRow(
  row: string,
  grid: number[],
  alignments: Map<number, 'center' | 'left'>,
  mergedOn: ReadonlySet<number>,
  signed = false,
  fire = false,
  form = false
) {
  const placed = columnsOf(row);
  const single =
    signed ||
    (mergedOn.size === 0 &&
      placed.every(
        ({ column, cell }) => continuesMerge(cell) || cellLines(cell, column, grid, fire) <= 1
      ));
  let index = 0;
  return row.replace(cellPattern, (cell) => {
    const { column } = placed[index]!;
    index += 1;
    let laid = form ? cell : withVerticalAlignment(cell, single ? 'center' : 'top');
    const alignment = alignments.get(column);
    if (fire && dashes.has(textOf(cell).trim())) {
      laid = laid.replace(paragraphPattern, centred);
    } else if (!form && alignment && spanOf(cell) === 1 && !continuesMerge(cell)) {
      laid = laid.replace(paragraphPattern, (paragraph) =>
        aligned(paragraph, textOf(paragraph).trim() === emptyMark ? 'center' : alignment)
      );
    }
    return laid;
  });
}

function withEmptyMark(cell: string) {
  if (continuesMerge(cell) || !dashes.has(textOf(cell).trim())) return cell;
  let first = true;
  return cell.replace(paragraphPattern, (paragraph) => {
    if (!first) return '';
    first = false;
    let marked = false;
    let laid = paragraph.replace(textPattern, (_, open: string, __, close: string) => {
      const text = marked ? '' : emptyMark;
      marked = true;
      return `${open}${text}${close}`;
    });
    if (!marked) {
      const mark =
        /<w:pPr>[\s\S]*?(<w:rPr>[\s\S]*?<\/w:rPr>)[\s\S]*?<\/w:pPr>/.exec(laid)?.[1] ?? '';
      const run = `<w:r>${mark}<w:t>${emptyMark}</w:t></w:r>`;
      laid = laid.endsWith('/>')
        ? `${laid.slice(0, -2)}>${run}</w:p>`
        : laid.replace(/<\/w:p>$/, `${run}</w:p>`);
    }
    return centred(laid);
  });
}

const mergePattern = /<w:vMerge(?: w:val="(\w+)")?\/>/;

/**
 * A template cell that restarts a merge down a loop's row (9's component and factor group) is
 * joined to the cell above wherever the data left it empty: the data names a group on its
 * first row only.
 */
function mergedDown(rows: string[], header: number) {
  const merging = new Set<number>();
  return rows.map((row, index) => {
    if (index < header) return row;
    const placed = columnsOf(row);
    let at = 0;
    return row.replace(cellPattern, (cell) => {
      const { column } = placed[at]!;
      at += 1;
      const merge = mergePattern.exec(cellProperties(cell));
      if (!merge) {
        merging.delete(column);
        return cell;
      }
      if (merge[1] !== 'restart') return cell;
      if (merging.has(column) && !textOf(cell).trim()) return cell.replace(merge[0], '<w:vMerge/>');
      merging.add(column);
      return cell;
    });
  });
}

/** The columns where a cell of `row` starts a merge that `next` continues. */
function mergedOnto(row: string, next: string | undefined) {
  const continued = new Set(
    columnsOf(next ?? '')
      .filter(({ cell }) => continuesMerge(cell))
      .map(({ column }) => column)
  );
  return new Set(
    columnsOf(row)
      .filter(({ column, cell }) => continued.has(column) && !continuesMerge(cell))
      .map(({ column }) => column)
  );
}

// A short sentence that closes a table and ends its page belongs on the table's page: alone it
// would fill a page of its own (9's „Niciunul dintre factorii de risc…” after V.3).
const closingLength = 300;

function closesItsPage(following: string) {
  const paragraph = /^<w:p(?:\s[^>]*[^/])?>(?:(?!<\/w:p>)[\s\S])*<\/w:p>/.exec(following)?.[0];
  if (!paragraph?.includes('<w:br w:type="page"/>')) return false;
  const length = lengthOf(textOf(paragraph).trim());
  return length > 0 && length <= closingLength;
}

// 9.2's builder marks its table to start under the first page's few lines: a zone may run
// over a page, since a whole row tall enough to miss the first page would leave it blank
// (`build_risk_zones.py`).
export const flowingRows = '<w:tblCaption w:val="FlowingRows"/>';

const fireTableCaption = /<w:tblCaption w:val="FireHouseTable(?: ([a-z -]+))?"\/>/;
const gridOf = (table: string) =>
  [...table.matchAll(/<w:gridCol\b[^>]*?\bw:w="(\d+)"/g)].map((match) => Number(match[1]));
const followingBlock = new RegExp(`^(?:${paragraphPattern.source}|<w:tbl>[\\s\\S]*?<\\/w:tbl>)`);
const keepsFollowing = /<w:keepNext(?: w:val="(?:true|1|on)")?\/>/;

function followingKeepHeight(following: string, width: number, dateOnly: boolean) {
  let height = 0;
  let rest = following.trimStart();
  for (let block = followingBlock.exec(rest)?.[0]; block; block = followingBlock.exec(rest)?.[0]) {
    const paragraph = block.startsWith('<w:p');
    if (!height && dateOnly && (!paragraph || !/^Data\s*:/.test(textOf(block).trim()))) break;
    if (paragraph) {
      height += estimatedParagraphHeight(block, width, false, true);
      if (!keepsFollowing.test(block)) break;
    } else {
      const grid = gridOf(block);
      for (const [row] of block.matchAll(rowPattern)) {
        height += estimatedHeight(row, grid, true);
        if (!keepsFollowing.test(row)) return height;
      }
    }
    rest = rest.slice(block.length).trimStart();
  }
  return height;
}

function keepTrainingDaysTogether(row: string) {
  let column = 0;
  return row.replace(cellPattern, (cell) => {
    const month = column >= 3 && column < 15;
    column += spanOf(cell);
    return month
      ? cell.replace(/(<w:t\b[^>]*>)(\d{1,2})–(\d{1,2})(<\/w:t>)/g, '$1$2–\u2060$3$4')
      : cell;
  });
}

function followsWithEquipmentQuality(following: string) {
  const divider = followingBlock.exec(following)?.[0];
  if (!divider?.startsWith('<w:p') || textOf(divider).trim()) return false;
  const fields = followingBlock.exec(following.slice(divider.length))?.[0];
  return fields?.startsWith('<w:tbl>') && textOf(fields).startsWith('Calitatea și funcționarea');
}

function laidOut(table: string, following: string, room: number, policy: ReadonlySet<string>) {
  const fire = policy.has('fire');
  const flowing = table.includes(flowingRows);
  const rows = [...table.matchAll(rowPattern)].map((match) => match[0]);
  let header = 0;
  while (header < rows.length && isHeader(rows[header]!)) header += 1;
  if (policy.has('training-months')) {
    for (let index = header; index < rows.length; index += 1) {
      rows[index] = keepTrainingDaysTogether(rows[index]!);
    }
  }
  const grid = gridOf(table);
  const trailingRoom =
    policy.has('tail') ||
    policy.has('date-tail') ||
    (policy.has('equipment-tail') && followsWithEquipmentQuality(following))
      ? followingKeepHeight(following, Math.max(sum(grid, 0), 200), policy.has('date-tail'))
      : 0;
  const withMarks = fire
    ? rows
    : mergedDown(rows, header).map((row, index) =>
        index < header ? row : row.replace(cellPattern, (cell) => withEmptyMark(cell))
      );
  const alignments = columnAlignments(withMarks, header, fire);
  // The rows of a signed list are as tall as a signature needs: a row read from the top beside
  // a centred one shows at once.
  const signed = policy.has('signed') || isSignedList(withMarks, header);
  const marked = withMarks.map((row, index) =>
    index < header
      ? row
      : alignedRow(
          row,
          grid,
          alignments,
          mergedOnto(row, withMarks[index + 1]),
          signed,
          fire,
          policy.has('form')
        )
  );
  const { cantSplit, keeps } = flowing
    ? {
        cantSplit: marked.map((_, index) => index < header),
        keeps: marked.map((_, index) => index < header),
      }
    : keepTogether(marked, header, grid, room, policy, trailingRoom);
  if (!flowing && closesItsPage(following) && keeps.slice(0, -1).every(Boolean))
    keeps[keeps.length - 1] = true;
  let index = 0;
  return table
    .replace(rowPattern, () => {
      const row = withCantSplit(marked[index]!, cantSplit[index]!);
      const keep = keeps[index]!;
      index += 1;
      return row.replace(paragraphPattern, (paragraph) => keptWithNext(paragraph, keep, fire));
    })
    .replace(fireTableCaption, '');
}

function keepEquipmentOpening(before: string, table: string, room: number) {
  const paragraphs = [...before.matchAll(paragraphPattern)];
  const heading = paragraphs.findIndex(([paragraph]) =>
    textOf(paragraph).startsWith('VI. Mijloacele de apărare împotriva incendiilor')
  );
  if (heading < 0) return before;
  const opening = paragraphs.slice(heading);
  const grid = gridOf(table);
  const rows = [...table.matchAll(rowPattern)].map(([row]) => row);
  const width = grid.reduce((total, column) => total + column, 0);
  const height = opening.reduce(
    (total, [paragraph]) =>
      total + paragraphLines(paragraph, width) * paragraphSize(paragraph) * 10 * lineHeight,
    rows.reduce((total, row) => total + estimatedHeight(row, grid), 0)
  );
  if (rows.length <= wholeRows + 1 && height <= room) return before;
  const firstFree = opening[3]?.index;
  const lead = opening.at(-1)?.index;
  if (firstFree === undefined || lead === undefined || firstFree >= lead) return before;
  return (
    before.slice(0, firstFree) +
    before
      .slice(firstFree, lead)
      .replace(paragraphPattern, (paragraph) => keptWithNext(paragraph, false, true)) +
    before.slice(lead)
  );
}

export function keepTablesTogether(document: string): string {
  if (!document.includes(`<w:tblStyle w:val="${houseTable}"/>`)) return document;
  const pieces: string[] = [];
  let at = 0;
  for (const [start, end] of topLevelTables(document)) {
    const table = document.slice(start, end);
    if (
      !table.includes(`<w:tblStyle w:val="${houseTable}"/>`) ||
      table.slice(7).includes('<w:tbl>')
    )
      continue;
    const following = document.slice(end);
    const caption = fireTableCaption.exec(table);
    const policy = new Set(caption ? ['fire', ...(caption[1]?.split(' ') ?? [])] : []);
    const room = policy.has('reference') ? referenceRoom : pageRoom(following);
    const before = document.slice(at, start);
    pieces.push(policy.has('opening') ? keepEquipmentOpening(before, table, room) : before);
    pieces.push(laidOut(table, following, room, policy));
    at = end;
  }
  pieces.push(document.slice(at));
  return pieces.join('');
}
