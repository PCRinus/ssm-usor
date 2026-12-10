import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';

// Written for the ITM report's own templates (ADR 051), not for any workbook: one sheet, inline
// strings, `{{name}}` placeholders, and one row of `{{row.…}}` cells written once per row given.

export type WorkbookValue = string | number | null;

export type WorkbookFill = {
  values: Record<string, WorkbookValue>;
  rows: Record<string, WorkbookValue>[];
  /** A row of the template, below the row of cells, that starts a new page when printed. */
  pageBreakBefore?: number;
};

const sheetPath = 'xl/worksheets/sheet1.xml';
const workbookPath = 'xl/workbook.xml';

const escapeXml = (text: string) =>
  text
    // eslint-disable-next-line no-control-regex -- XML 1.0 has no place for these characters.
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

const unescapeXml = (text: string) =>
  text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');

const placeholder = /\{\{([\w.]+)\}\}/g;
const rowElement = /<row\b[^>]*?(?:\/>|>[\s\S]*?<\/row>)/g;
const inlineCell =
  /<c r="([A-Z]+\d+)"((?: s="\d+")?) t="inlineStr"><is><t(?: xml:space="preserve")?>([^<]*)<\/t><\/is><\/c>/g;

function written(reference: string, style: string, value: WorkbookValue) {
  if (value === null || value === '') return `<c r="${reference}"${style}/>`;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error(`${reference} is not a finite number.`);
    return `<c r="${reference}"${style}><v>${value}</v></c>`;
  }
  return `<c r="${reference}"${style} t="inlineStr"><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`;
}

function filledCells(xml: string, valueOf: (name: string) => WorkbookValue) {
  return xml.replace(inlineCell, (cell, reference: string, style: string, text: string) => {
    const alone = /^\{\{([\w.]+)\}\}$/.exec(text);
    if (alone) return written(reference, style, valueOf(alone[1]!));
    if (!text.includes('{{')) return cell;
    const raw = unescapeXml(text).replace(placeholder, (_, name: string) =>
      String(valueOf(name) ?? '')
    );
    return written(reference, style, raw);
  });
}

function lookup(values: Record<string, WorkbookValue>, name: string) {
  if (!(name in values)) throw new Error(`The workbook asks for ${name}, which was not given.`);
  return values[name]!;
}

/** Moves references below the template row down by `delta`; a range ending on it grows with it. */
function shifted(text: string, at: number, delta: number) {
  const move = (row: number, rangeEnd: boolean) =>
    row > at || (row === at && rangeEnd) ? row + delta : row;
  return text
    .replace(
      /(?<![A-Za-z0-9_.$])(\$?)(\d+):(\$?)(\d+)(?![\d(])/g,
      (_, startMark: string, start: string, endMark: string, end: string) =>
        `${startMark}${move(Number(start), false)}:${endMark}${move(Number(end), true)}`
    )
    .replace(
      /(?<![A-Za-z0-9_.])(\$?[A-Z]{1,3}\$?)(\d+)(?![\d(])/g,
      (_, column: string, row: string, offset: number, whole: string) =>
        `${column}${move(Number(row), whole[offset - 1] === ':')}`
    );
}

function withRowNumber(row: string, from: number, to: number) {
  return row
    .replace(/^<row r="\d+"/, `<row r="${to}"`)
    .replace(new RegExp(`(<c r="[A-Z]+)${from}"`, 'g'), `$1${to}"`);
}

function cachedSums(sheet: string) {
  const numbers = new Map<string, number>();
  for (const [, reference, value] of sheet.matchAll(
    /<c r="([A-Z]+\d+)"(?: s="\d+")?><v>([^<]+)<\/v><\/c>/g
  )) {
    numbers.set(reference!, Number(value));
  }
  return sheet.replace(
    /<c r="([A-Z]+\d+)"((?: s="\d+")?)><f>([^<]*)<\/f>(?:<v>[^<]*<\/v>)?<\/c>/g,
    (_, reference: string, style: string, formula: string) => {
      const sum = /^SUM\(([A-Z]+)(\d+):\1(\d+)\)$/.exec(formula);
      if (!sum) return `<c r="${reference}"${style}><f>${formula}</f></c>`;
      let total = 0;
      for (let row = Number(sum[2]); row <= Number(sum[3]); row += 1) {
        total += numbers.get(`${sum[1]}${row}`) ?? 0;
      }
      return `<c r="${reference}"${style}><f>${formula}</f><v>${Math.round(total * 1e9) / 1e9}</v></c>`;
    }
  );
}

// A break's id is the zero-based row that starts the new page, so the one-based row less one.
function withPageBreak(sheet: string, row: number) {
  if (sheet.includes('<rowBreaks')) throw new Error('The template has page breaks of its own.');
  const breaks = `<rowBreaks count="1" manualBreakCount="1"><brk id="${row - 1}" max="16383" man="1"/></rowBreaks>`;
  const after = /<pageSetup\b[^>]*\/>|<headerFooter\b[\s\S]*?<\/headerFooter>/g;
  let end = -1;
  for (const match of sheet.matchAll(after)) end = match.index + match[0].length;
  if (end < 0) throw new Error('The template has no page setup to put the break after.');
  return sheet.slice(0, end) + breaks + sheet.slice(end);
}

export function fillWorkbook(template: Uint8Array, fill: WorkbookFill): Uint8Array {
  const parts = unzipSync(template);
  if (parts['xl/sharedStrings.xml']) throw new Error('The template must use inline strings.');
  const sheet = strFromU8(parts[sheetPath]!);
  const rows = [...sheet.matchAll(rowElement)];
  const templateRow = rows.find((match) => match[0].includes('{{row.'));
  if (!templateRow) throw new Error('The template has no row of {{row.…}} cells.');
  const at = Number(/<row r="(\d+)"/.exec(templateRow[0])![1]);
  // No rows still prints one empty row, so the head, the TOTAL row and its sums keep a range.
  const given = fill.rows.length > 0 ? fill.rows : [null];
  const delta = given.length - 1;

  const head = sheet.slice(0, templateRow.index);
  const tail = sheet.slice(templateRow.index + templateRow[0].length);
  const body = given
    .map((values, index) =>
      filledCells(withRowNumber(templateRow[0], at, at + index), (name) => {
        if (!name.startsWith('row.')) return lookup(fill.values, name);
        return values ? lookup(values, name.slice('row.'.length)) : null;
      })
    )
    .join('');
  const below = tail.replace(rowElement, (row) => {
    const number = Number(/<row r="(\d+)"/.exec(row)![1]);
    return withRowNumber(row, number, number + delta);
  });
  const valueOf = (name: string) => lookup(fill.values, name);
  const moved = (xml: string) =>
    xml
      .replace(/<f>([^<]*)<\/f>/g, (_, formula: string) => `<f>${shifted(formula, at, delta)}</f>`)
      .replace(
        /<(mergeCell|dimension) ref="([^"]+)"/g,
        (_, element: string, ref: string) => `<${element} ref="${shifted(ref, at, delta)}"`
      );
  const filled = cachedSums(
    moved(filledCells(head, valueOf)) + body + moved(filledCells(below, valueOf))
  );
  parts[sheetPath] = strToU8(
    fill.pageBreakBefore === undefined
      ? filled
      : withPageBreak(filled, fill.pageBreakBefore + delta)
  );

  const workbook = strFromU8(parts[workbookPath]!);
  parts[workbookPath] = strToU8(
    workbook.replace(
      /(<definedName\b[^>]*>)([^<]*)(<\/definedName>)/g,
      (_, open: string, ref: string, close: string) => `${open}${shifted(ref, at, delta)}${close}`
    )
  );
  return zipSync(parts, { level: 6, mtime: new Date('2026-01-01T00:00:00Z') });
}
