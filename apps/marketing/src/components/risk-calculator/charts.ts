import {
  isUnacceptableRiskLevel,
  maxAcceptableGlobalRiskLevel,
  type WorkSystemComponent,
} from '@ssm-usor/contracts/risk-levels';

import {
  type CalculatorFactor,
  computeSummary,
  factorCode,
  factorCountLabel,
  formatRomanianDecimal,
  formatRomanianPercent,
} from './model';

const FONT_STACK = 'Inter, Arial, Helvetica, sans-serif';

const COLORS = {
  bg: '#ffffff',
  ink: '#18342e',
  muted: '#56645e',
  grid: '#e2e8e3',
  axis: '#8a978f',
  acceptableBar: '#2a6f5c',
  unacceptableBar: '#c84b31',
  thresholdLine: '#b42318',
  thresholdBg: '#fdecea',
  thresholdBorder: '#efb3ad',
  thresholdText: '#8c1c13',
  okBadgeBg: '#eff6dc',
  okBadgeBorder: '#bfd98a',
  okBadgeText: '#2e4712',
  trackBg: '#edf0eb',
} as const;

const COMPONENT_COLORS: Record<WorkSystemComponent, string> = {
  means_of_production: '#18342e',
  work_environment: '#2a6f5c',
  work_task: '#6b8f3c',
  executant: '#4a6b8a',
};

function stripXmlControlChars(text: string): string {
  let out = '';
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code >= 0x20 && code !== 0x7f) {
      out += text[i]!;
    } else if (code === 0x09 || code === 0x0a || code === 0x0d) {
      out += text[i]!;
    }
  }
  return out;
}

export function escapeXml(text: string): string {
  return stripXmlControlChars(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function truncateText(text: string, maxChars: number): string {
  const chars = Array.from(text.trim());
  if (chars.length <= maxChars) return chars.join('');
  return `${chars.slice(0, Math.max(1, maxChars - 1)).join('')}…`;
}

export interface ChartRenderInput {
  jobPosition: string;
  factors: readonly CalculatorFactor[];
}

export function renderFactorLevelsChartSvg({ jobPosition, factors }: ChartRenderInput): string {
  const summary = computeSummary(factors);
  const count = factors.length;

  const padLeft = 58;
  const padRight = 108;
  const padTop = 86;
  const rotateLabels = count > 18;
  const padBottom = rotateLabels ? 86 : 70;
  const plotHeight = 252;

  const minSlotWidth = count > 30 ? 22 : count > 18 ? 26 : 38;
  const width = Math.max(880, padLeft + padRight + Math.max(count, 1) * minSlotWidth);
  const height = padTop + plotHeight + padBottom;
  const plotWidth = width - padLeft - padRight;

  const yForValue = (value: number) => padTop + plotHeight - (value / 7) * plotHeight;

  const subtitle = jobPosition.trim()
    ? `Post de lucru: ${truncateText(jobPosition, 72)}`
    : 'Niveluri parțiale calculate prin grila 7×6 (Metoda I.N.C.D.P.M.)';

  const badgeParts: string[] = [];
  if (summary.globalLevel !== null) {
    const formattedLevel = formatRomanianDecimal(summary.globalLevel);
    const badgeWidth = 196;
    const badgeX = width - 24 - badgeWidth;
    const badgeY = 22;
    const bg = summary.isOverLimit ? COLORS.thresholdBg : COLORS.okBadgeBg;
    const border = summary.isOverLimit ? COLORS.thresholdBorder : COLORS.okBadgeBorder;
    const textColor = summary.isOverLimit ? COLORS.thresholdText : COLORS.okBadgeText;
    badgeParts.push(
      `<rect x="${badgeX}" y="${badgeY}" width="${badgeWidth}" height="32" rx="8" fill="${bg}" stroke="${border}" stroke-width="1" />`,
      `<text x="${badgeX + badgeWidth / 2}" y="${badgeY + 21}" text-anchor="middle" font-size="13" font-weight="700" fill="${textColor}">Nivel global N<tspan dy="3" font-size="9.5">r</tspan><tspan dy="-3"> = ${escapeXml(formattedLevel)}</tspan></text>`
    );
  }

  const gridLines: string[] = [];
  for (let level = 0; level <= 7; level += 1) {
    const y = yForValue(level);
    const stroke = level === 0 ? COLORS.axis : COLORS.grid;
    gridLines.push(
      `<line x1="${padLeft}" y1="${y.toFixed(1)}" x2="${width - padRight}" y2="${y.toFixed(1)}" stroke="${stroke}" stroke-width="${level === 0 ? 1.2 : 1}" />`
    );
    if (level >= 1) {
      gridLines.push(
        `<text x="${padLeft - 12}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-size="12" font-weight="500" fill="${COLORS.muted}">${level}</text>`
      );
    }
  }

  const bars: string[] = [];
  if (count === 0) {
    bars.push(
      `<text x="${padLeft + plotWidth / 2}" y="${padTop + plotHeight / 2}" text-anchor="middle" font-size="14" fill="${COLORS.muted}">Adaugă cel puțin un factor de risc pentru a genera graficul.</text>`
    );
  } else {
    const slotWidth = plotWidth / count;
    const barWidth = Math.max(8, Math.min(44, Math.floor(slotWidth * 0.64)));
    const codeFontSize = count > 36 ? 9.5 : count > 18 ? 10.5 : 12;
    const valueFontSize = count > 36 ? 10 : count > 24 ? 11 : 12;

    for (let index = 0; index < count; index += 1) {
      const level = summary.levels[index]!;
      const code = factorCode(index);
      const centerX = padLeft + slotWidth * index + slotWidth / 2;
      const barX = centerX - barWidth / 2;
      const barY = yForValue(level);
      const barHeight = Math.max(2, padTop + plotHeight - barY);
      const unacceptable = isUnacceptableRiskLevel(level);
      const fill = unacceptable ? COLORS.unacceptableBar : COLORS.acceptableBar;
      const labelColor = unacceptable ? COLORS.thresholdText : COLORS.ink;

      bars.push(
        `<rect x="${barX.toFixed(1)}" y="${barY.toFixed(1)}" width="${barWidth}" height="${barHeight.toFixed(1)}" rx="3" fill="${fill}" />`,
        `<text x="${centerX.toFixed(1)}" y="${(barY - 6).toFixed(1)}" text-anchor="middle" font-size="${valueFontSize}" font-weight="700" fill="${labelColor}">${level}</text>`
      );

      if (rotateLabels) {
        const labelY = padTop + plotHeight + 14;
        bars.push(
          `<text x="${centerX.toFixed(1)}" y="${labelY}" text-anchor="end" font-size="${codeFontSize}" font-weight="500" fill="${COLORS.muted}" transform="rotate(-45 ${centerX.toFixed(1)} ${labelY})">${escapeXml(code)}</text>`
        );
      } else {
        bars.push(
          `<text x="${centerX.toFixed(1)}" y="${padTop + plotHeight + 20}" text-anchor="middle" font-size="${codeFontSize}" font-weight="500" fill="${COLORS.muted}">${escapeXml(code)}</text>`
        );
      }
    }
  }

  const thresholdY = yForValue(maxAcceptableGlobalRiskLevel);
  const thresholdLabel = `Prag ${formatRomanianDecimal(maxAcceptableGlobalRiskLevel)}`;
  const thresholdTagW = 84;
  const thresholdTagX = width - padRight + 8;
  const thresholdTagY = thresholdY - 10;

  const thresholdMarkup = [
    `<line x1="${padLeft}" y1="${thresholdY.toFixed(1)}" x2="${width - padRight}" y2="${thresholdY.toFixed(1)}" stroke="${COLORS.thresholdLine}" stroke-width="1.6" stroke-dasharray="6 4" />`,
    `<rect x="${thresholdTagX}" y="${thresholdTagY.toFixed(1)}" width="${thresholdTagW}" height="20" rx="5" fill="${COLORS.thresholdBg}" stroke="${COLORS.thresholdBorder}" stroke-width="1" />`,
    `<text x="${thresholdTagX + thresholdTagW / 2}" y="${(thresholdTagY + 13.5).toFixed(1)}" text-anchor="middle" font-size="11" font-weight="700" fill="${COLORS.thresholdText}">${escapeXml(thresholdLabel)}</text>`,
  ].join('');

  const legendY = height - 18;
  const legendMarkup = [
    `<rect x="${padLeft}" y="${legendY - 10}" width="11" height="11" rx="2.5" fill="${COLORS.acceptableBar}" />`,
    `<text x="${padLeft + 17}" y="${legendY}" font-size="11.5" fill="${COLORS.muted}">Nivel acceptabil (1–3)</text>`,
    `<rect x="${padLeft + 168}" y="${legendY - 10}" width="11" height="11" rx="2.5" fill="${COLORS.unacceptableBar}" />`,
    `<text x="${padLeft + 185}" y="${legendY}" font-size="11.5" fill="${COLORS.muted}">Nivel inacceptabil (4–7)</text>`,
    `<line x1="${padLeft + 348}" y1="${legendY - 4.5}" x2="${padLeft + 368}" y2="${legendY - 4.5}" stroke="${COLORS.thresholdLine}" stroke-width="1.6" stroke-dasharray="5 3" />`,
    `<text x="${padLeft + 375}" y="${legendY}" font-size="11.5" fill="${COLORS.muted}">Prag de acceptabilitate (3,50)</text>`,
  ].join('');

  const yAxisTitleY = padTop + plotHeight / 2;

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="Nivelurile parțiale de risc pe factori de risc">`,
    `<rect width="${width}" height="${height}" fill="${COLORS.bg}" />`,
    `<g font-family="${FONT_STACK}">`,
    `<text x="${padLeft}" y="34" font-size="17" font-weight="700" fill="${COLORS.ink}">Nivelurile parțiale de risc pe factori de risc</text>`,
    `<text x="${padLeft}" y="55" font-size="12.5" fill="${COLORS.muted}">${escapeXml(subtitle)}</text>`,
    ...badgeParts,
    `<text x="18" y="${yAxisTitleY.toFixed(1)}" text-anchor="middle" font-size="11.5" font-weight="600" fill="${COLORS.muted}" transform="rotate(-90 18 ${yAxisTitleY.toFixed(1)})">Nivel de risc</text>`,
    ...gridLines,
    ...bars,
    thresholdMarkup,
    legendMarkup,
    `</g>`,
    `</svg>`,
  ].join('');
}

export function renderComponentSharesChartSvg({ jobPosition, factors }: ChartRenderInput): string {
  const summary = computeSummary(factors);
  const width = 880;
  const padLeft = 204;
  const padRight = 168;
  const padTop = 86;
  const rowStep = 56;
  const barHeight = 28;
  const rowsHeight = summary.componentBreakdown.length * rowStep;
  const height = padTop + rowsHeight + 48;
  const plotWidth = width - padLeft - padRight;

  const subtitle = jobPosition.trim()
    ? `Post de lucru: ${truncateText(jobPosition, 64)} · Total: ${factorCountLabel(summary.totalCount)}`
    : `Total: ${factorCountLabel(summary.totalCount)}`;

  const gridLines: string[] = [];
  for (const pct of [0, 25, 50, 75, 100]) {
    const x = padLeft + (pct / 100) * plotWidth;
    gridLines.push(
      `<line x1="${x.toFixed(1)}" y1="${padTop - 8}" x2="${x.toFixed(1)}" y2="${padTop + rowsHeight - 14}" stroke="${pct === 0 ? COLORS.axis : COLORS.grid}" stroke-width="1" />`,
      `<text x="${x.toFixed(1)}" y="${padTop + rowsHeight + 6}" text-anchor="middle" font-size="11.5" fill="${COLORS.muted}">${pct}%</text>`
    );
  }

  const rows: string[] = [];
  summary.componentBreakdown.forEach((item, index) => {
    const y = padTop + index * rowStep;
    const fillWidth = item.share > 0 ? Math.max(4, (item.share / 100) * plotWidth) : 0;
    const fill = COMPONENT_COLORS[item.component];
    const valueText = `${formatRomanianPercent(item.share)} (${factorCountLabel(item.count)})`;

    rows.push(
      `<text x="${padLeft - 14}" y="${y + barHeight / 2 + 5}" text-anchor="end" font-size="13.5" font-weight="600" fill="${COLORS.ink}">${escapeXml(item.label)}</text>`,
      `<rect x="${padLeft}" y="${y}" width="${plotWidth}" height="${barHeight}" rx="6" fill="${COLORS.trackBg}" />`
    );

    if (fillWidth > 0) {
      rows.push(
        `<rect x="${padLeft}" y="${y}" width="${fillWidth.toFixed(1)}" height="${barHeight}" rx="6" fill="${fill}" />`
      );
    }

    rows.push(
      `<text x="${padLeft + plotWidth + 12}" y="${y + barHeight / 2 + 5}" font-size="13" font-weight="600" fill="${COLORS.ink}">${escapeXml(valueText)}</text>`
    );
  });

  const footerNote =
    summary.totalCount === 0
      ? `<text x="${padLeft}" y="${height - 14}" font-size="11.5" fill="${COLORS.muted}">Adaugă factori de risc pentru a vedea ponderea pe componente.</text>`
      : '';

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="Ponderea factorilor de risc pe elemente ale sistemului de muncă">`,
    `<rect width="${width}" height="${height}" fill="${COLORS.bg}" />`,
    `<g font-family="${FONT_STACK}">`,
    `<text x="28" y="34" font-size="17" font-weight="700" fill="${COLORS.ink}">Ponderea factorilor de risc pe elemente ale sistemului de muncă</text>`,
    `<text x="28" y="55" font-size="12.5" fill="${COLORS.muted}">${escapeXml(subtitle)}</text>`,
    ...gridLines,
    ...rows,
    footerNote,
    `</g>`,
    `</svg>`,
  ].join('');
}
