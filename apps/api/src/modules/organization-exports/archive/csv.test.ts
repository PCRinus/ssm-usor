import { describe, expect, it } from 'vitest';

import { encodeCsv, escapeCsvFormula, formatCsvCell } from './csv';

describe('escapeCsvFormula', () => {
  it('prefixes cells starting with =, +, -, @, tab or carriage return', () => {
    expect(escapeCsvFormula('=SUM(A1)')).toBe("'=SUM(A1)");
    expect(escapeCsvFormula('-1+WEBSERVICE("x")')).toBe('\'-1+WEBSERVICE("x")');
    expect(escapeCsvFormula("+1+cmd|' /C calc'!A0")).toBe("'+1+cmd|' /C calc'!A0");
    expect(escapeCsvFormula('@SUM(1+1)')).toBe("'@SUM(1+1)");
    expect(escapeCsvFormula('\t123')).toBe("'\t123");
    expect(escapeCsvFormula('\r123')).toBe("'\r123");
    expect(escapeCsvFormula('+1+2')).toBe("'+1+2");
    expect(escapeCsvFormula('-')).toBe("'-");
    expect(escapeCsvFormula('+')).toBe("'+");
    expect(escapeCsvFormula('+( )')).toBe("'+( )");
  });

  it('leaves negative numbers unescaped, but not arithmetic or a leading plus', () => {
    expect(escapeCsvFormula('-12.5')).toBe('-12.5');
    expect(escapeCsvFormula('-12,5')).toBe('-12,5');
    expect(escapeCsvFormula('-1-2')).toBe("'-1-2");
    expect(escapeCsvFormula('+1/2')).toBe("'+1/2");
    expect(escapeCsvFormula('+40 722 123 456')).toBe("'+40 722 123 456");
    expect(escapeCsvFormula('-0.75')).toBe('-0.75');
    expect(escapeCsvFormula('0722 123 456')).toBe('0722 123 456');
  });
});

describe('formatCsvCell', () => {
  it('applies RFC 4180 quoting after formula escaping', () => {
    expect(formatCsvCell('Popescu Ion')).toBe('Popescu Ion');
    expect(formatCsvCell('a;b')).toBe('"a;b"');
    expect(formatCsvCell('spune "da"')).toBe('"spune ""da"""');
    expect(formatCsvCell('linia 1\nlinia 2')).toBe('"linia 1\nlinia 2"');
    expect(formatCsvCell('linia 1\rlinia 2')).toBe('"linia 1\rlinia 2"');
    expect(formatCsvCell('-1+WEBSERVICE("x")')).toBe('"\'-1+WEBSERVICE(""x"")"');
    expect(formatCsvCell("+1+cmd|' /C calc'!A0")).toBe("'+1+cmd|' /C calc'!A0");
    expect(formatCsvCell('\r=1+1')).toBe('"\'\r=1+1"');
    expect(formatCsvCell(-12.5)).toBe('-12.5');
    expect(formatCsvCell(null)).toBe('');
    expect(formatCsvCell(undefined)).toBe('');
  });
});

describe('encodeCsv', () => {
  it('encodes UTF-8 with BOM, semicolon separators and CRLF line endings', () => {
    const bytes = encodeCsv(
      ['Nume', 'Telefon', 'Notă', 'Sold'],
      [
        ['Ionescu Ștefan', '0040 722 123 456', '=SUM(A1)', -12.5],
        ['Prevent; "S.R.L."', "+1+cmd|' /C calc'!A0", '-1+WEBSERVICE("x")', null],
      ]
    );

    expect(Array.from(bytes.slice(0, 3))).toEqual([0xef, 0xbb, 0xbf]);

    const decoded = new TextDecoder().decode(bytes.slice(3));
    expect(decoded).toBe(
      [
        'Nume;Telefon;Notă;Sold',
        "Ionescu Ștefan;0040 722 123 456;'=SUM(A1);-12.5",
        '"Prevent; ""S.R.L.""";\'+1+cmd|\' /C calc\'!A0;"\'-1+WEBSERVICE(""x"")";',
      ].join('\r\n') + '\r\n'
    );
  });

  it('writes only the UTF-8 BOM when both headers and rows are empty', () => {
    expect(Array.from(encodeCsv([], []))).toEqual([0xef, 0xbb, 0xbf]);
  });
});
