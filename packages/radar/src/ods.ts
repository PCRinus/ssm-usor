import { createReadStream } from 'node:fs';

import { Unzip, UnzipInflate } from 'fflate';
import { SaxesParser, type SaxesTagPlain } from 'saxes';

import type { SpreadsheetRow } from './seap';

// SEAP published one quarter of 2026 as OpenDocument only, which DuckDB cannot read. The sheet is
// streamed out of the archive: unpacked it is gigabytes.
export function createOdsRowReader(onRow: (row: SpreadsheetRow) => void) {
  let header: string[] | null = null;
  let tables = 0;
  let cells: (string | null)[] = [];
  let cell: { value: string | null; text: string; repeat: number } | null = null;
  let rowRepeat = 1;
  let paragraphs = 0;

  const parser = new SaxesParser();
  parser.on('opentag', (node: SaxesTagPlain) => {
    const attributes = node.attributes as Record<string, string>;
    switch (node.name) {
      case 'table:table':
        tables++;
        break;
      case 'table:table-row':
        cells = [];
        rowRepeat = Number(attributes['table:number-rows-repeated'] ?? 1);
        break;
      case 'table:table-cell':
      case 'table:covered-table-cell':
        cell = {
          value: attributes['office:value'] ?? attributes['office:date-value'] ?? null,
          text: '',
          repeat: Number(attributes['table:number-columns-repeated'] ?? 1),
        };
        paragraphs = 0;
        break;
      case 'text:p':
        if (cell && paragraphs++ > 0) cell.text += '\n';
        break;
      case 'text:s':
        if (cell) cell.text += ' '.repeat(Number(attributes['text:c'] ?? 1));
        break;
    }
  });
  parser.on('text', (text) => {
    if (cell) cell.text += text;
  });
  parser.on('closetag', (node) => {
    if (node.name === 'table:table-cell' || node.name === 'table:covered-table-cell') closeCell();
    if (node.name === 'table:table-row') closeRow();
  });

  function closeCell() {
    if (!cell) return;
    const value = cell.value ?? (cell.text.trim() ? cell.text.trim() : null);
    // An empty run to the sheet's edge is written as one cell repeated thousands of times.
    const repeat = value === null ? Math.min(cell.repeat, 64) : cell.repeat;
    for (let index = 0; index < repeat; index++) cells.push(value);
    cell = null;
  }

  function closeRow() {
    if (tables !== 1 || cells.every((value) => value === null)) return;
    if (!header) {
      header = cells.map((value) => value ?? '');
      return;
    }
    const row: SpreadsheetRow = {};
    header.forEach((name, index) => {
      if (name) row[name] = cells[index] ?? null;
    });
    for (let index = 0; index < Math.min(rowRepeat, 1000); index++) onRow(row);
  }

  return {
    write: (text: string) => parser.write(text),
    close: () => parser.close(),
    header: () => header,
  };
}

export async function* odsRows(path: string): AsyncGenerator<SpreadsheetRow> {
  const pending: SpreadsheetRow[] = [];
  const reader = createOdsRowReader((row) => pending.push(row));
  const decoder = new TextDecoder();
  let found = false;
  let failure: unknown = null;
  const unzip = new Unzip((file) => {
    if (file.name !== 'content.xml') return;
    found = true;
    file.ondata = (error, chunk, final) => {
      if (error) {
        failure = error;
        return;
      }
      try {
        reader.write(decoder.decode(chunk, { stream: !final }));
        if (final) reader.close();
      } catch (caught) {
        failure = caught;
      }
    };
    file.start();
  });
  unzip.register(UnzipInflate);
  for await (const chunk of createReadStream(path, { highWaterMark: 1 << 20 })) {
    unzip.push(chunk as Uint8Array);
    if (failure) throw failure;
    yield* pending.splice(0);
  }
  unzip.push(new Uint8Array(0), true);
  if (failure) throw failure;
  if (!found) throw new Error(`${path} has no content.xml; not an OpenDocument spreadsheet.`);
  yield* pending.splice(0);
}
