import {
  lineEl,
  type PosterClipRect,
  type PosterElement,
  rectEl,
  textEl,
  truncateText,
} from '../poster-primitives';
import { buildApprovalLine, buildWorkplaceLine, drawFramedSchematic } from '../poster-shared';
import { MIN_FONT_MM } from '../print-size-rules';
import type { EvacuationPlanScene, EvacuationPostingPoint } from '../schema';
import { ISO_COLORS } from '../symbols';

export function buildPvcInsertElements(
  plan: EvacuationPlanScene,
  widthMm: number,
  heightMm: number,
  activePin: EvacuationPostingPoint | null,
  rotationDeg: number,
  colophonText: string | null
): PosterElement[] {
  const elements: PosterElement[] = [rectEl(0, 0, widthMm, heightMm, { fill: '#ffffff' })];
  const pad = 7;
  const innerW = widthMm - pad * 2;
  const bilingual = plan.meta.bilingual;
  const approvalLine = buildApprovalLine(plan);
  const workplaceLine = buildWorkplaceLine(plan);

  const headerH = 16;
  const leftMaxW = innerW * 0.56;
  const rightMaxW = innerW * 0.36;
  const assemblyHeader = bilingual ? 'PUNCT DE ADUNARE / ASSEMBLY POINT:' : 'PUNCT DE ADUNARE:';

  elements.push(
    rectEl(pad, pad, innerW, headerH, {
      rx: 1.5,
      fill: '#f8fafc',
      stroke: '#cbd5e1',
      strokeWidth: 0.45,
    }),
    textEl(
      pad + 4,
      pad + 6.8,
      truncateText(
        [plan.meta.levelTitle.trim() || 'SCHIȚĂ DE EVACUARE', activePin?.label.trim()]
          .filter(Boolean)
          .join(' · '),
        leftMaxW,
        4.4,
        true
      ),
      4.4,
      '#111827',
      { fontWeight: 'bold' }
    ),
    textEl(
      pad + 4,
      pad + 12.6,
      truncateText(
        [plan.meta.companyName.trim(), workplaceLine].filter(Boolean).join(' · '),
        leftMaxW,
        MIN_FONT_MM,
        false
      ),
      MIN_FONT_MM,
      '#475569'
    ),
    textEl(
      pad + innerW - 4,
      pad + 6.8,
      truncateText(assemblyHeader, rightMaxW, MIN_FONT_MM, true),
      MIN_FONT_MM,
      ISO_COLORS.green,
      { fontWeight: 'bold', anchor: 'end' }
    ),
    textEl(
      pad + innerW - 4,
      pad + 12.2,
      truncateText(plan.meta.assemblyPoint.trim(), rightMaxW, 3.0, true),
      3.0,
      '#111827',
      { fontWeight: 'bold', anchor: 'end' }
    )
  );

  const hasFooter = Boolean(approvalLine || colophonText);
  const footerH = hasFooter ? 7 : 0;

  const mapY = pad + headerH + 3;
  const mapH = heightMm - pad - footerH - (hasFooter ? 2 : 0) - mapY;
  const mapBox: PosterClipRect = { x: pad, y: mapY, w: innerW, h: mapH };

  const captionText = activePin ? `Afișaj: ${activePin.label} · Orientare ${rotationDeg}°` : null;
  elements.push(
    ...drawFramedSchematic(plan, mapBox, activePin, rotationDeg, captionText, {
      stroke: '#1f2937',
      strokeWidth: 0.65,
      rx: 1.5,
      captionStripH: 8,
      captionFontSize: MIN_FONT_MM,
    })
  );

  if (hasFooter) {
    const fY = heightMm - pad - footerH + 1.5;
    elements.push(lineEl(pad, fY, pad + innerW, fY, '#e2e8f0', 0.3));
    if (approvalLine) {
      elements.push(
        textEl(
          pad,
          fY + 4.0,
          truncateText(approvalLine, colophonText ? innerW - 46 : innerW, MIN_FONT_MM, false),
          MIN_FONT_MM,
          '#475569'
        )
      );
    }
    if (colophonText) {
      elements.push(
        textEl(pad + innerW, fY + 4.0, colophonText, MIN_FONT_MM, '#6b7280', { anchor: 'end' })
      );
    }
  }

  return elements;
}
