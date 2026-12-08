const registers = {
  annex15: { columns: 18, rows: 8 },
  annex16: { columns: 7, rows: 10 },
  annex17: { columns: 12, rows: 9 },
  annex18: { columns: 15, rows: 8 },
} as const;

export type EventRegister = keyof typeof registers;
export const eventRegisterAnnexes = Object.keys(registers) as EventRegister[];

export type EventRegisterRow = { caseId: string; cells: string[] };
export type EventRegisterRows = Record<EventRegister, EventRegisterRow[]>;

export const emptyEventRegisters = (): EventRegisterRows => ({
  annex15: [],
  annex16: [],
  annex17: [],
  annex18: [],
});

export function eventRegisterData(rows: EventRegisterRows) {
  return Object.fromEntries(
    eventRegisterAnnexes.map((annex) => {
      const entries = rows[annex];
      const { columns, rows: pageRows } = registers[annex];
      const blankRows =
        entries.length === 0 ? pageRows : Math.max(3, pageRows - entries.length - 2);
      const blanks = Array.from({ length: blankRows }, () => ({
        cells: Array.from({ length: columns - 1 }, () => ''),
      }));
      return [annex, [...entries, ...blanks]];
    })
  );
}
