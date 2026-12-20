const formulaStart = /^[=+\-@\t\r]/;
const numericOrPhone = /^[+-]?(?=[0-9 .()/-]*\d)[0-9 .()/-]+$/;
const needsQuotes = /[;"\r\n]/;

function csvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  let text = String(value);
  if (formulaStart.test(text) && !numericOrPhone.test(text)) {
    text = `'${text}`;
  }
  if (needsQuotes.test(text)) {
    return `"${text.replaceAll('"', '""')}"`;
  }
  return text;
}

// UTF-8 with BOM and `;` separator so Excel configured for Romanian opens columns directly (ADR 029).
export function toCsvBytes(
  headers: readonly string[],
  rows: readonly (readonly (string | number | null | undefined)[])[]
): Uint8Array {
  const lines = [headers.map(csvCell).join(';'), ...rows.map((row) => row.map(csvCell).join(';'))];
  return new TextEncoder().encode(`\uFEFF${lines.join('\r\n')}\r\n`);
}
