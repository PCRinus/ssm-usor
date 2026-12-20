export type CsvCellValue = string | number | boolean | null | undefined;

const UTF8_BOM = new Uint8Array([0xef, 0xbb, 0xbf]);
const FORMULA_PREFIX = /^[=+\-@\t\r]/;
const NUMBER_OR_PHONE = /^[+-]?(?=.*\d)[0-9 .()/-]+$/;
const NEEDS_QUOTING = /[;"\r\n]/;

const utf8Encoder = new TextEncoder();

export function escapeCsvFormula(text: string): string {
  if (!FORMULA_PREFIX.test(text) || NUMBER_OR_PHONE.test(text)) {
    return text;
  }
  return `'${text}`;
}

export function formatCsvCell(value: CsvCellValue): string {
  if (value === null || value === undefined) return '';
  const raw = typeof value === 'string' ? value : String(value);
  const safe = escapeCsvFormula(raw);
  if (!NEEDS_QUOTING.test(safe)) return safe;
  return `"${safe.replaceAll('"', '""')}"`;
}

export function formatCsvRow(cells: readonly CsvCellValue[]): string {
  return cells.map(formatCsvCell).join(';');
}

export function encodeCsv(
  headers: readonly string[],
  rows: readonly (readonly CsvCellValue[])[]
): Uint8Array {
  const lines: string[] = [];
  if (headers.length > 0) {
    lines.push(formatCsvRow(headers));
  }
  for (const row of rows) {
    lines.push(formatCsvRow(row));
  }
  const body =
    lines.length > 0 ? utf8Encoder.encode(`${lines.join('\r\n')}\r\n`) : new Uint8Array();
  const output = new Uint8Array(UTF8_BOM.byteLength + body.byteLength);
  output.set(UTF8_BOM, 0);
  output.set(body, UTF8_BOM.byteLength);
  return output;
}
