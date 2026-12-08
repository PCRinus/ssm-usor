import PizZip from 'pizzip';
import { expect, it } from 'vitest';

import { setSamples } from '../../tools/set-samples';
import { emptyEventRegisters, eventRegisterAnnexes, eventRegisterData } from '../event-registers';
import { renderTemplate } from '../render';
import { documentTextOf, read } from './read';

const template = read('7.1_event_registers.docx');

function tablesOf(rows = emptyEventRegisters()) {
  const { document, usedNames } = renderTemplate(template, {
    ...setSamples[0]!.data,
    eventRegisters: eventRegisterData(rows),
  });
  expect(usedNames).toContain('eventRegisters');
  return new PizZip(document)
    .file('word/document.xml')!
    .asText()
    .match(/<w:tbl>[\s\S]*?<\/w:tbl>/g)!
    .map((table) =>
      [...table.matchAll(/<w:tr\b[^>]*>[\s\S]*?<\/w:tr>/g)]
        .map(([row]) =>
          [...row.matchAll(/<w:tc\b[^>]*>[\s\S]*?<\/w:tc>/g)].map(([cell]) => documentTextOf(cell))
        )
        .filter(([number]) => /^\d+\.$/.test(number!))
    );
}

it('prints the original numbered blank rows in each register when there are no cases', () => {
  const expected = [
    [18, 8],
    [7, 10],
    [12, 9],
    [15, 8],
  ];
  expect(tablesOf()).toEqual(
    expected.map(([columns, count]) =>
      Array.from({ length: count! }, (_, index) => [
        `${index + 1}.`,
        ...Array(columns! - 1).fill(''),
      ])
    )
  );
});

it('prints every column in annex order and leaves numbered paper rows after the cases', () => {
  const columns = [18, 7, 12, 15];
  const rows = emptyEventRegisters();
  for (const [index, annex] of eventRegisterAnnexes.entries()) {
    rows[annex] = Array.from({ length: 11 }, (_, i) => ({
      caseId: `case-${i}`,
      cells: Array.from(
        { length: columns[index]! - 1 },
        (_, column) => `${annex} · ${i + 1} · ${column + 1}`
      ),
    }));
  }
  expect(tablesOf(rows)).toEqual(
    eventRegisterAnnexes.map((annex, index) => [
      ...rows[annex].map(({ cells }, i) => [`${i + 1}.`, ...cells]),
      ...['12.', '13.', '14.'].map((number) => [number, ...Array(columns[index]! - 1).fill('')]),
    ])
  );
});
