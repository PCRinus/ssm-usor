import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, type PDFFont, rgb } from 'pdf-lib';

import { loadLiberationSansFonts } from '../../lib/pdfFonts';
import { todayInRomania } from './maintenance';
import type { Report } from './model';

export async function makePdf(report: Report, count: boolean) {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const bytes = await loadLiberationSansFonts();
  const [regular, bold] = await Promise.all([
    doc.embedFont(bytes.regular, { subset: true }),
    doc.embedFont(bytes.bold, { subset: true }),
  ]);
  const title = count ? 'Necesar de stingătoare' : 'Verificări și valabilitate';
  doc.setTitle(title + ' | SSM Ușor');
  const ink = rgb(0.094, 0.204, 0.18),
    muted = rgb(0.33, 0.4, 0.37),
    line = rgb(0.84, 0.88, 0.85);
  const width = 595,
    height = 842,
    left = 42,
    body = width - 2 * left;
  function newPage() {
    const page = doc.addPage([width, height]);
    page.drawText('SSM Ușor    /    ' + title, {
      x: left,
      y: 794,
      font: bold,
      size: 13,
      color: ink,
    });
    page.drawText(todayInRomania().split('-').reverse().join('.'), {
      x: 492,
      y: 794,
      font: regular,
      size: 10,
      color: muted,
    });
    page.drawLine({ start: { x: left, y: 778 }, end: { x: width - left, y: 778 }, color: line });
    page.drawText('ssmusor.ro/calculator-stingatoare/    ·    Rezultat orientativ', {
      x: left,
      y: 30,
      font: regular,
      size: 10,
      color: muted,
    });
    page.drawText(String(doc.getPageCount()), {
      x: width - left - 12,
      y: 30,
      font: bold,
      size: 10,
      color: ink,
    });
    return page;
  }
  let page = newPage(),
    y = 753;
  function space(h: number) {
    if (y - h < 48) {
      page = newPage();
      y = 753;
    }
  }
  function paragraph(text: string, font: PDFFont = regular, size = 11, indent = 0) {
    const lines: string[] = [];
    for (const word of text.split(/\s+/)) {
      const last = lines.at(-1);
      if (last && font.widthOfTextAtSize(last + ' ' + word, size) <= body - indent * 2)
        lines[lines.length - 1] += ' ' + word;
      else lines.push(word);
    }
    for (const value of lines) {
      space(size * 1.45);
      page.drawText(value, { x: left + indent, y, font, size, color: font === bold ? ink : muted });
      y -= size * 1.45;
    }
    y -= 6;
  }
  page.drawRectangle({
    x: left,
    y: y + 14,
    width: body,
    height: 4,
    color: report.warning ? rgb(0.83, 0.53, 0.08) : rgb(0.58, 0.75, 0.32),
  });
  paragraph(report.label, bold);
  paragraph(report.title, bold, 21);
  paragraph(report.summary, regular, 12);
  if (report.rows.length) {
    const [head, ...rows] = report.rows;
    function writeRow(row: string[], header: boolean) {
      page.drawRectangle({
        x: left,
        y: y - 7,
        width: body,
        height: 23,
        color: header ? rgb(0.92, 0.95, 0.9) : rgb(0.97, 0.98, 0.97),
      });
      row.forEach((v, i) =>
        page.drawText(v, {
          x: left + 8 + (i ? 210 + (i - 1) * 100 : 0),
          y,
          size: 10,
          font: header ? bold : regular,
          color: ink,
        })
      );
      y -= 24;
    }
    space(60);
    writeRow(head, true);
    for (const row of rows) {
      if (y < 76) {
        space(60);
        writeRow(head, true);
      }
      writeRow(row, false);
    }
    y -= 6;
  }
  for (const detail of report.details) paragraph(detail);
  for (const item of report.agents) {
    space(65);
    paragraph(item.badge + '   /   ' + item.risk, bold);
    paragraph(item.description);
  }
  for (const note of report.notes) paragraph(note, bold);
  if (report.sources.length) {
    space(58);
    paragraph('Temeiuri și repere', bold);
    for (const source of report.sources) paragraph(source, regular, 10);
  }
  return doc.save();
}

export async function download(report: Report, count: boolean) {
  const bytes = await makePdf(report, count);
  const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: 'application/pdf' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = count ? 'estimare-stingatoare.pdf' : 'verificari-stingator.pdf';
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
