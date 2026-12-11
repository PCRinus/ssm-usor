import {
  gravityConsequence,
  isUnacceptableRiskLevel,
  probabilityFrequency,
  workSystemComponentLabels,
} from '@ssm-usor/contracts/risk-levels';

import { type CalculatorFactor, computeSummary, factorCode, formatRomanianDecimal } from './model';

export interface TableExportInput {
  jobPosition: string;
  factors: readonly CalculatorFactor[];
}

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeTsvCell(text: string): string {
  const cleaned = text.replace(/[\t\r\n]+/g, ' ').trim();
  if (/^[=+\-@]/.test(cleaned)) return `'${cleaned}`;
  return cleaned;
}

export function slugifyFilenamePart(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

export function buildClipboardTableHtml({ jobPosition, factors }: TableExportInput): string {
  const summary = computeSummary(factors);
  const titleText = jobPosition.trim()
    ? `Calcul nivel de risc global — ${jobPosition.trim()}`
    : 'Calcul nivel de risc global (Metoda I.N.C.D.P.M.)';

  const cellStyle = 'border:1px solid #cbd5ce;padding:6px 8px;vertical-align:top;';
  const headStyle = `${cellStyle}background:#e3e8e0;color:#18342e;font-weight:600;text-align:left;`;

  const bodyRows = factors.map((factor, index) => {
    const code = factorCode(index);
    const component = workSystemComponentLabels[factor.component];
    const description = factor.description.trim() || '—';
    const gravity = `${factor.gravityClass} (${gravityConsequence(factor.gravityClass)})`;
    const freq = probabilityFrequency(factor.probabilityClass);
    const probability = `${factor.probabilityClass} (${freq.label})`;
    const level = summary.levels[index]!;
    const levelStyle = isUnacceptableRiskLevel(level)
      ? `${cellStyle}text-align:center;font-weight:700;background:#fdecea;color:#8c1c13;`
      : `${cellStyle}text-align:center;font-weight:600;color:#18342e;`;

    return (
      `<tr>` +
      `<td style="${cellStyle}text-align:center;font-weight:600;">${escapeHtml(code)}</td>` +
      `<td style="${cellStyle}">${escapeHtml(component)}</td>` +
      `<td style="${cellStyle}">${escapeHtml(description)}</td>` +
      `<td style="${cellStyle}">${escapeHtml(gravity)}</td>` +
      `<td style="${cellStyle}">${escapeHtml(probability)}</td>` +
      `<td style="${levelStyle}">${level}</td>` +
      `</tr>`
    );
  });

  const globalDisplay =
    summary.globalLevel === null ? '—' : formatRomanianDecimal(summary.globalLevel);
  const statusDisplay =
    summary.globalLevel === null
      ? 'Fără factori'
      : summary.isOverLimit
        ? 'Peste pragul de 3,50'
        : 'Acceptabil (≤ 3,50)';

  const summaryRowStyle = summary.isOverLimit
    ? `${cellStyle}text-align:center;font-weight:700;background:#fdecea;color:#8c1c13;`
    : `${cellStyle}text-align:center;font-weight:700;background:#eff6dc;color:#2e4712;`;

  return [
    `<table style="border-collapse:collapse;width:100%;font-family:Inter,Arial,sans-serif;font-size:13px;color:#18342e;">`,
    `<caption style="caption-side:top;text-align:left;font-weight:700;font-size:14px;padding:0 0 8px 0;">${escapeHtml(titleText)}</caption>`,
    `<thead><tr>`,
    `<th style="${headStyle}text-align:center;">Cod</th>`,
    `<th style="${headStyle}">Componenta sistemului de muncă</th>`,
    `<th style="${headStyle}">Factor de risc</th>`,
    `<th style="${headStyle}">Gravitate</th>`,
    `<th style="${headStyle}">Probabilitate</th>`,
    `<th style="${headStyle}text-align:center;">Nivel parțial</th>`,
    `</tr></thead>`,
    `<tbody>${bodyRows.join('')}</tbody>`,
    `<tfoot><tr>`,
    `<td colspan="5" style="${cellStyle}font-weight:700;background:#f8f7f1;">Nivel de risc global (N<sub>r</sub>) — ${escapeHtml(statusDisplay)}</td>`,
    `<td style="${summaryRowStyle}">${escapeHtml(globalDisplay)}</td>`,
    `</tr></tfoot>`,
    `</table>`,
  ].join('');
}

export function buildClipboardTableTsv({ jobPosition, factors }: TableExportInput): string {
  const summary = computeSummary(factors);
  const lines: string[] = [];

  if (jobPosition.trim()) {
    lines.push(`Post de lucru:\t${sanitizeTsvCell(jobPosition)}`);
  }

  lines.push(
    [
      'Cod',
      'Componenta sistemului de muncă',
      'Factor de risc',
      'Gravitate',
      'Probabilitate',
      'Nivel parțial',
    ].join('\t')
  );

  factors.forEach((factor, index) => {
    const freq = probabilityFrequency(factor.probabilityClass);
    lines.push(
      [
        factorCode(index),
        workSystemComponentLabels[factor.component],
        sanitizeTsvCell(factor.description) || '—',
        `${factor.gravityClass} (${gravityConsequence(factor.gravityClass)})`,
        `${factor.probabilityClass} (${freq.label})`,
        String(summary.levels[index]!),
      ].join('\t')
    );
  });

  const globalDisplay =
    summary.globalLevel === null ? '—' : formatRomanianDecimal(summary.globalLevel);
  const statusDisplay =
    summary.globalLevel === null
      ? 'Fără factori'
      : summary.isOverLimit
        ? 'Peste pragul de 3,50'
        : 'Acceptabil (≤ 3,50)';

  lines.push(`Nivel de risc global (Nr)\t\t\t\t${statusDisplay}\t${globalDisplay}`);

  return lines.join('\n');
}

export async function copyTableToClipboard(input: TableExportInput): Promise<'rich' | 'plain'> {
  const html = buildClipboardTableHtml(input);
  const tsv = buildClipboardTableTsv(input);

  if (typeof navigator !== 'undefined' && navigator.clipboard) {
    if (typeof ClipboardItem !== 'undefined' && typeof navigator.clipboard.write === 'function') {
      try {
        const item = new ClipboardItem({
          'text/html': new Blob([html], { type: 'text/html' }),
          'text/plain': new Blob([tsv], { type: 'text/plain' }),
        });
        await navigator.clipboard.write([item]);
        return 'rich';
      } catch {
        // ClipboardItem fails in browsers without rich clipboard permission.
      }
    }
    if (typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(tsv);
      return 'plain';
    }
  }

  throw new Error('Clipboard API indisponibil în acest browser.');
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadSvg(svgMarkup: string, filename: string): void {
  const blob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
  triggerBlobDownload(blob, filename);
}

function parseSvgDimensions(svgMarkup: string): { width: number; height: number } {
  const viewBoxMatch = /viewBox="0 0 (\d+(?:\.\d+)?) (\d+(?:\.\d+)?)"/.exec(svgMarkup);
  if (viewBoxMatch) {
    return {
      width: Math.ceil(Number(viewBoxMatch[1])),
      height: Math.ceil(Number(viewBoxMatch[2])),
    };
  }
  return { width: 880, height: 420 };
}

export async function downloadPngFromSvg(
  svgMarkup: string,
  filename: string,
  scale = 2
): Promise<void> {
  const { width, height } = parseSvgDimensions(svgMarkup);
  const svgBlob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
  const svgUrl = URL.createObjectURL(svgBlob);

  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Nu am putut randa graficul SVG ca imagine.'));
      img.src = svgUrl;
    });

    const canvas = document.createElement('canvas');
    canvas.width = width * scale;
    canvas.height = height * scale;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Contextul Canvas 2D nu este disponibil.');

    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.scale(scale, scale);
    context.drawImage(image, 0, 0, width, height);

    const pngBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Nu am putut exporta imaginea PNG.'));
      }, 'image/png');
    });

    triggerBlobDownload(pngBlob, filename);
  } finally {
    URL.revokeObjectURL(svgUrl);
  }
}
