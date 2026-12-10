import { describe, expect, expectTypeOf, it } from 'vitest';

import { countyCodes } from './counties';
import {
  builtItmReportFormats,
  countyItmReportFormat,
  defaultItmReportFormat,
  formatArt15Points,
  isValidItmReportValue,
  itmReportCellsSchema,
  itmReportColumnKeys,
  itmReportColumns,
  itmReportDeadline,
  itmReportEventMarks,
  type ItmReportFillableColumnKey,
  itmReportFillableColumns,
  itmReportFormatRules,
  itmReportFormats,
  itmReportOverridesSchema,
  itmReportSemesterParamsSchema,
  itmReportTotalsSchema,
  latestEndedSemester,
  markItmReportSentRequestSchema,
  missingItmReportHeaderFields,
  offeredItmReportFormats,
  romanianDayStart,
  semesterDays,
  semesterHasEnded,
  semesterInstants,
  type UpdateItmReportRequest,
  updateItmReportRequestSchema,
} from './itm-reports';

const clientId = '5d0f1a9e-2a6b-4c3d-8e7f-1a2b3c4d5e6f';

describe('semesters', () => {
  it('runs from January to June and from July to December', () => {
    expect(semesterDays({ year: 2026, half: 1 })).toEqual({
      firstDay: '2026-01-01',
      lastDay: '2026-06-30',
    });
    expect(semesterDays({ year: 2026, half: 2 })).toEqual({
      firstDay: '2026-07-01',
      lastDay: '2026-12-31',
    });
  });

  it('starts and ends at Romanian midnight, in summer and in winter time', () => {
    expect(romanianDayStart('2026-07-01')).toBe('2026-06-30T21:00:00.000Z');
    expect(romanianDayStart('2027-01-01')).toBe('2026-12-31T22:00:00.000Z');
    expect(semesterInstants({ year: 2026, half: 2 })).toEqual({
      from: '2026-06-30T21:00:00.000Z',
      to: '2026-12-31T22:00:00.000Z',
    });
    expect(semesterInstants({ year: 2026, half: 1 })).toEqual({
      from: '2025-12-31T22:00:00.000Z',
      to: '2026-06-30T21:00:00.000Z',
    });
  });

  it('is due on the 15th of the month after it ends', () => {
    expect(itmReportDeadline({ year: 2026, half: 1 })).toBe('2026-07-15');
    expect(itmReportDeadline({ year: 2026, half: 2 })).toBe('2027-01-15');
  });

  it('reminds of the latest semester that has ended', () => {
    expect(latestEndedSemester('2027-01-01')).toEqual({ year: 2026, half: 2 });
    expect(latestEndedSemester('2026-12-31')).toEqual({ year: 2026, half: 1 });
    expect(latestEndedSemester('2026-07-01')).toEqual({ year: 2026, half: 1 });
    expect(latestEndedSemester('2026-06-30')).toEqual({ year: 2025, half: 2 });
    expect(semesterHasEnded({ year: 2026, half: 2 }, '2026-12-31')).toBe(false);
    expect(semesterHasEnded({ year: 2026, half: 2 }, '2027-01-01')).toBe(true);
  });

  it('reads the semester from the path', () => {
    expect(itmReportSemesterParamsSchema.parse({ year: '2026', half: '2' })).toEqual({
      year: 2026,
      half: 2,
    });
    expect(itmReportSemesterParamsSchema.safeParse({ year: '2026', half: '3' }).success).toBe(
      false
    );
  });
});

describe('formats', () => {
  it('follows the county of the registered office', () => {
    expect(countyItmReportFormat('TM')).toBe('timis');
    expect(['BH', 'IS', 'NT'].map((county) => countyItmReportFormat(county as 'BH'))).toEqual([
      'bihor',
      'bihor',
      'bihor',
    ]);
    expect(countyItmReportFormat('CS')).toBe('caras_severin');
    expect(countyItmReportFormat('BV')).toBe('brasov');
    expect(countyItmReportFormat('CV')).toBe('brasov');
    expect(countyItmReportFormat('CJ')).toBe('standard');
    expect(countyItmReportFormat(null)).toBe('standard');
  });

  it('gives every county its own ITM’s format, now that all are built', () => {
    expect(builtItmReportFormats).toEqual([...itmReportFormats]);
    expect(defaultItmReportFormat('CS')).toBe('caras_severin');
    expect(defaultItmReportFormat('TM')).toBe('timis');
    expect(['BH', 'IS', 'NT'].map((county) => defaultItmReportFormat(county as 'BH'))).toEqual([
      'bihor',
      'bihor',
      'bihor',
    ]);
    expect(['BV', 'CV'].map((county) => defaultItmReportFormat(county as 'BV'))).toEqual([
      'brasov',
      'brasov',
    ]);
    for (const county of countyCodes) {
      expect(defaultItmReportFormat(county)).toBe(countyItmReportFormat(county));
    }
  });

  it('offers the default and the standard', () => {
    expect(offeredItmReportFormats('TM')).toEqual(['timis', 'standard']);
    expect(offeredItmReportFormats('CJ')).toEqual(['standard']);
    expect(offeredItmReportFormats('IS')).toEqual(['bihor', 'standard']);
    expect(offeredItmReportFormats('CS')).toEqual(['caras_severin', 'standard']);
    expect(offeredItmReportFormats('CV')).toEqual(['brasov', 'standard']);
  });

  it('has rules for every format', () => {
    expect(Object.keys(itmReportFormatRules).sort()).toEqual([...itmReportFormats].sort());
    expect(itmReportFormatRules.standard.marks).toEqual({ yes: 'X', no: 'X' });
    expect(itmReportFormatRules.timis).toEqual({
      file: 'xlsx',
      marks: null,
      beneficiary: 'name',
      cause: 'text',
    });
    expect(itmReportFormatRules.bihor).toEqual({
      file: 'xlsx',
      marks: null,
      beneficiary: 'name',
      cause: 'textForOneEvent',
    });
    expect(itmReportFormatRules.brasov).toEqual({
      file: 'docx',
      marks: { yes: 'X', no: 'X' },
      beneficiary: 'name',
      cause: 'text',
    });
    expect(itmReportFormatRules.caras_severin).toEqual({
      file: 'docx',
      marks: { yes: 'DA', no: 'NU' },
      beneficiary: 'nameAndOffice',
      cause: 'code',
    });
  });

  it('marks Da or Nu by whether col. 6 counts an event', () => {
    expect(itmReportEventMarks('standard', 2)).toEqual({ yes: 'X', no: '' });
    expect(itmReportEventMarks('standard', 0)).toEqual({ yes: '', no: 'X' });
    expect(itmReportEventMarks('caras_severin', 1)).toEqual({ yes: 'DA', no: '' });
    expect(itmReportEventMarks('caras_severin', null)).toEqual({ yes: '', no: 'NU' });
    expect(itmReportEventMarks('timis', 3)).toBeNull();
  });
});

describe('columns', () => {
  it('numbers the 17 columns of anexa nr. 10 from 1, the controls as 16', () => {
    expect(itmReportColumns.map((column) => column.number)).toEqual(
      Array.from({ length: 17 }, (_, index) => index + 1)
    );
    expect(itmReportColumnKeys).toEqual([
      'activities',
      'beneficiary',
      'caen',
      'employees',
      'participants',
      'eventsYes',
      'eventsNo',
      'minorAccidents',
      'workAccidents',
      'commuteAccidents',
      'dangerousIncidents',
      'occupationalDiseases',
      'cause',
      'people',
      'hours',
      'controls',
      'remarks',
    ]);
  });

  it('has a cell for every column, in order', () => {
    expect(Object.keys(itmReportCellsSchema.shape)).toEqual(itmReportColumnKeys);
  });

  it('takes counts, hours with one decimal and text by the column', () => {
    expect(isValidItmReportValue('employees', 12)).toBe(true);
    expect(isValidItmReportValue('employees', 1.5)).toBe(false);
    expect(isValidItmReportValue('employees', '12')).toBe(false);
    expect(isValidItmReportValue('hours', 0.3)).toBe(true);
    expect(isValidItmReportValue('hours', 1.1)).toBe(true);
    expect(isValidItmReportValue('hours', 7.5 + 0.1 + 0.2)).toBe(true);
    expect(isValidItmReportValue('hours', 1.25)).toBe(false);
    expect(isValidItmReportValue('hours', -1)).toBe(false);
    expect(isValidItmReportValue('controls', 'tematic')).toBe(true);
    expect(isValidItmReportValue('controls', 3)).toBe(false);
    expect(isValidItmReportValue('remarks', null)).toBe(true);
  });

  it('limits typed text, and not the text a report shows', () => {
    const long = 'Nefolosirea echipamentului individual de protecție; '.repeat(60);
    expect(isValidItmReportValue('remarks', 'x'.repeat(2000))).toBe(true);
    expect(isValidItmReportValue('remarks', long)).toBe(false);
    expect(itmReportCellsSchema.shape.cause.shape.value.parse(long)).toBe(long);
  });

  it('leaves the TOTAL cells under Da and Nu empty where the format marks an X', () => {
    const totals = {
      eventsYes: null,
      eventsNo: null,
      minorAccidents: 0,
      workAccidents: 1,
      commuteAccidents: 0,
      dangerousIncidents: 0,
      occupationalDiseases: 0,
      people: 2,
      hours: 12.5,
    };
    expect(itmReportTotalsSchema.parse(totals)).toEqual(totals);
  });
});

describe('header', () => {
  it('lists what is missing', () => {
    expect(
      missingItmReportHeaderFields({
        organizationName: 'PREVENT SSM SRL',
        countyCode: 'TM',
        locality: 'Timișoara',
        addressLine: 'Str. Lungă 5',
        postalCode: null,
        phone: '0256 000 000',
        email: ' ',
        cui: '1590082',
        tradeRegisterNumber: 'J35/1234/2015',
        tradeRegisterDate: '2015-03-02',
        authorizationCertificateNumber: '17664',
        authorizationCertificateDate: '2022-09-30',
        legalRepresentativeName: 'Maria Popescu',
        legalRepresentativeRole: 'Administrator',
        headOfServiceName: null,
      })
    ).toEqual(['postalCode', 'email', 'headOfServiceName']);
  });
});

describe('updateItmReportRequestSchema', () => {
  it('takes cells set or reset, rows included or excluded, and a column filled', () => {
    const request = {
      format: 'standard',
      reportNumber: '412',
      reportDate: '2027-01-12',
      rows: [{ clientId, inclusion: 'exclude' }],
      fillColumn: { column: 'hours', value: 4.5 },
      cells: [
        { action: 'set', clientId, column: 'controls', value: 'tematic' },
        { action: 'reset', clientId, column: 'employees' },
      ],
    };
    expect(updateItmReportRequestSchema.parse(request)).toEqual(request);
  });

  it('refuses an empty change and a value that does not fit its column', () => {
    expect(updateItmReportRequestSchema.safeParse({}).success).toBe(false);
    const cells = updateItmReportRequestSchema.safeParse({
      cells: [{ action: 'set', clientId, column: 'hours', value: 'multe' }],
    });
    expect(cells.error?.issues[0]?.path).toEqual(['cells', 0, 'value']);
    const fill = updateItmReportRequestSchema.safeParse({
      fillColumn: { column: 'hours', value: 1.25 },
    });
    expect(fill.error?.issues[0]?.path).toEqual(['fillColumn', 'value']);
    expect(
      updateItmReportRequestSchema.safeParse({ fillColumn: { column: 'beneficiary', value: 'x' } })
        .success
    ).toBe(false);
  });

  it('types a filled column as one of the fillable columns only', () => {
    expectTypeOf<
      NonNullable<UpdateItmReportRequest['fillColumn']>['column']
    >().toEqualTypeOf<ItmReportFillableColumnKey>();
    expect(itmReportFillableColumns.map(({ key }) => key)).not.toContain('beneficiary');
  });

  it('returns to the default format with null', () => {
    expect(updateItmReportRequestSchema.parse({ format: null })).toEqual({ format: null });
  });
});

describe('markItmReportSentRequestSchema', () => {
  it('takes the day and, optionally, the ITM number', () => {
    expect(markItmReportSentRequestSchema.parse({ sentOn: '2027-01-14' })).toEqual({
      sentOn: '2027-01-14',
    });
    expect(
      markItmReportSentRequestSchema.parse({ sentOn: '2027-01-14', registrationNumber: ' 8812 ' })
    ).toEqual({ sentOn: '2027-01-14', registrationNumber: '8812' });
    expect(markItmReportSentRequestSchema.safeParse({}).success).toBe(false);
  });
});

describe('itmReportOverridesSchema', () => {
  it('reads an empty object as no overrides', () => {
    expect(itmReportOverridesSchema.parse({})).toEqual({ cells: {}, rows: {} });
  });

  it('keeps an emptied cell apart from one not overridden', () => {
    expect(
      itmReportOverridesSchema.parse({ cells: { [clientId]: { remarks: null, hours: 3 } } }).cells[
        clientId
      ]
    ).toEqual({ remarks: null, hours: 3 });
  });
});

describe('art. 15 (1)', () => {
  it('writes the points as each format asks', () => {
    expect(formatArt15Points([7, 1, 2, 7], 'standard')).toBe(
      'Art. 15 alin. (1) pct. 1, 2, 7 din H.G. 1425/2006'
    );
    expect(formatArt15Points([1, 2, 7], 'timis')).toBe(
      'Art. 15 alin. (1) pct. 1, 2, 7 din H.G. 1425/2006'
    );
    expect(formatArt15Points([7, 2, 1], 'bihor')).toBe('1;2;7');
    expect(formatArt15Points([1, 2], 'caras_severin')).toBe('Art. 15 pct. 1; pct. 2');
    expect(formatArt15Points([], 'standard')).toBe('');
  });
});
