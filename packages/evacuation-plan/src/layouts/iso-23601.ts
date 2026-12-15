import { computeAutoLegend, isLiftProhibitionActive, type LegendEntry } from '../checks';
import {
  estimateTextWidthMm,
  lineEl,
  placedIconGroup,
  type PosterClipRect,
  type PosterElement,
  rectEl,
  textEl,
  truncateText,
} from '../poster-primitives';
import {
  buildApprovalLine,
  buildWorkplaceLine,
  computeLegendGridLayout,
  drawFramedSchematic,
  drawIsoInstructions,
  drawLegendGrid,
  drawSectionHeader,
  type LegendGridLayout,
} from '../poster-shared';
import { MIN_FONT_MM, minLegendSignBoxMm } from '../print-size-rules';
import type { EvacuationPlanScene, EvacuationPostingPoint } from '../schema';
import { ISO_COLORS, SYMBOL_BY_KIND } from '../symbols';

function fitLegendLayout(
  width: number,
  maxInnerH: number,
  options: Parameters<typeof computeLegendGridLayout>[3],
  legend: readonly LegendEntry[],
  bilingual: boolean
): LegendGridLayout {
  const iconSize = minLegendSignBoxMm(legend);
  if (legend.length) {
    const ro = Math.max(MIN_FONT_MM, (options.baseRoSizeMm ?? 3.7) * (options.scale ?? 1));
    for (let cols = options.minCols; cols <= options.maxCols; cols++) {
      const rows = Math.ceil(legend.length / cols);
      const rowH = Math.min(maxInnerH / rows, cols === 1 ? (bilingual ? 3.5 : 2.6) * ro : 5.2 * ro);
      if (rowH < iconSize + 0.6) continue;
      for (const size of [ro, MIN_FONT_MM]) {
        const layout = {
          cols,
          rows,
          contentH: rowH * rows,
          rowH,
          iconSize: Math.max(iconSize, Math.min(rowH * 0.56, 6)),
          fontSizeRo: size,
          fontSizeEn: MIN_FONT_MM,
          stackedBilingual: bilingual,
        };
        const fits = drawLegendGrid(legend, 0, 0, width, layout, bilingual, false).every(
          (el) => el.type !== 'text' || (el.fontSizeMm >= MIN_FONT_MM && !el.text.endsWith('…'))
        );
        if (fits) return layout;
      }
    }
  }
  const compact = computeLegendGridLayout(legend.length, width, maxInnerH, options);
  if (!compact.rows) return compact;
  const rowH = Math.min(maxInnerH / compact.rows, Math.max(compact.rowH, iconSize + 0.8));
  const target = Math.min(iconSize, rowH - 0.6);
  if (target <= compact.iconSize) return compact;

  const textFit = (layout: LegendGridLayout) => {
    const text = drawLegendGrid(legend, 0, 0, width, layout, bilingual, false).filter(
      (el) => el.type === 'text'
    );
    return {
      minimum: Math.min(...text.map((el) => el.fontSizeMm)),
      shortened: text.filter((el) => el.text.endsWith('…')).length,
    };
  };
  const baseline = textFit(compact);
  for (let size = target; size > compact.iconSize; size -= 0.5) {
    const candidate = { ...compact, rowH, contentH: rowH * compact.rows, iconSize: size };
    const fit = textFit(candidate);
    if (fit.minimum >= baseline.minimum && fit.shortened <= baseline.shortened) return candidate;
  }
  return compact;
}

export function buildIso23601Elements(
  plan: EvacuationPlanScene,
  widthMm: number,
  heightMm: number,
  activePin: EvacuationPostingPoint | null,
  rotationDeg: number,
  colophonText: string | null
): PosterElement[] {
  const elements: PosterElement[] = [rectEl(0, 0, widthMm, heightMm, { fill: '#ffffff' })];
  const isLandscape = plan.meta.paperFormat === 'A3' || plan.meta.paperFormat === 'A4_landscape';
  const s = isLandscape ? widthMm / 420 : 1;
  const pad = isLandscape ? 8 * s : 7;
  const innerW = widthMm - pad * 2;
  const bilingual = plan.meta.bilingual;
  const isConcise = (plan.meta.instructionStyle ?? 'detailed') === 'concise';
  const legend = computeAutoLegend(plan);
  const showNoLift = isLiftProhibitionActive(plan);
  const approvalLine = buildApprovalLine(plan);
  const workplaceLine = buildWorkplaceLine(plan);

  const hdrH = isLandscape ? 20 * s : 18;
  const titleFontSize = isLandscape ? 7.4 * s : 4.8;
  const titleText = 'PLAN DE EVACUARE ÎN CAZ DE INCENDIU';
  const titleMaxW = isLandscape ? innerW * 0.58 : innerW * 0.56;
  const renderedTitle = truncateText(titleText, titleMaxW, titleFontSize, true);
  const renderedTitleW = estimateTextWidthMm(renderedTitle, titleFontSize, true);

  elements.push(
    rectEl(pad, pad, innerW, hdrH, { rx: 2 * s, fill: ISO_COLORS.green }),
    textEl(
      pad + 6 * s,
      pad + (bilingual ? 8.8 : 12.6) * s,
      renderedTitle,
      titleFontSize,
      '#ffffff',
      {
        fontWeight: 'bold',
      }
    )
  );
  const subtitle = 'FIRE EVACUATION PLAN';
  const subtitleSize = isLandscape ? Math.max(MIN_FONT_MM, 4.2 * s) : 3.2;
  if (bilingual) {
    elements.push(textEl(pad + 6 * s, pad + 15.2 * s, subtitle, subtitleSize, '#dcfce7'));
  }

  const subMaxW = Math.max(
    42,
    Math.min(isLandscape ? 140 * s : 72, innerW - 12 * s - renderedTitleW - 6 * s)
  );
  elements.push(
    textEl(
      pad + innerW - 6 * s,
      pad + 7.8 * s,
      truncateText(
        plan.meta.companyName || '',
        subMaxW,
        Math.max(MIN_FONT_MM, isLandscape ? 4.0 * s : 3.0),
        true
      ),
      Math.max(MIN_FONT_MM, isLandscape ? 4.0 * s : 3.0),
      '#ffffff',
      { fontWeight: 'bold', anchor: 'end' }
    ),
    textEl(
      pad + innerW - 6 * s,
      pad + 14.0 * s,
      truncateText(
        [plan.meta.levelTitle.trim(), workplaceLine].filter(Boolean).join(' · '),
        bilingual ? innerW - 18 * s - estimateTextWidthMm(subtitle, subtitleSize, false) : subMaxW,
        isLandscape ? Math.max(MIN_FONT_MM, 3.1 * s) : MIN_FONT_MM,
        false
      ),
      isLandscape ? Math.max(MIN_FONT_MM, 3.1 * s) : MIN_FONT_MM,
      '#ecfdf5',
      { anchor: 'end' }
    )
  );

  const footerH = 12 * s;
  const bodyTop = pad + hdrH + 4 * s;
  const bodyBottom = heightMm - pad - footerH - 3 * s;
  const bodyH = bodyBottom - bodyTop;

  const assemblyRo = plan.meta.assemblyPoint.trim() || 'zona exterioară desemnată';
  const assemblyEn = plan.meta.assemblyPoint.trim() || 'designated outdoor assembly point';
  const instructions: { ro: string; en: string }[] = isConcise
    ? [
        { ro: 'Alertați personalul', en: 'Alert staff' },
        { ro: 'Sunați la 112', en: 'Call 112' },
        { ro: 'Urmați traseele verzi', en: 'Follow green routes' },
        ...(showNoLift
          ? [{ ro: 'Nu folosiți liftul', en: 'Do not use lift' }]
          : [{ ro: 'Nu vă întoarceți după bunuri', en: 'Do not go back' }]),
        { ro: 'În fum, mergeți aplecați', en: 'Stay low in smoke' },
        { ro: `La punctul de adunare: ${assemblyRo}`, en: `Assembly point: ${assemblyEn}` },
      ]
    : [
        {
          ro: 'Rămâneți calmi și anunțați-i pe cei din jur.',
          en: 'Stay calm and warn those nearby.',
        },
        {
          ro: 'Acționați butonul manual de alarmare și sunați la 112.',
          en: 'Activate the manual call point and call 112.',
        },
        {
          ro: 'Urmați traseele verzi spre cea mai apropiată ieșire.',
          en: 'Follow green routes to the nearest exit.',
        },
        ...(showNoLift
          ? [
              {
                ro: 'Nu folosiți liftul. Nu vă întoarceți după lucruri.',
                en: 'Do not use the lift. Do not go back for belongings.',
              },
            ]
          : [
              {
                ro: 'Nu vă întoarceți în clădire după bunuri personale.',
                en: 'Do not return to the building for personal belongings.',
              },
            ]),
        {
          ro: 'Dacă e fum, mergeți cât mai aproape de podea.',
          en: 'In dense smoke, stay low near the floor.',
        },
        {
          ro: `Mergeți la punctul de adunare: ${assemblyRo}.`,
          en: `Proceed to the assembly point: ${assemblyEn}.`,
        },
      ];

  if (isLandscape) {
    const sideW = 112 * s;
    const gap = 5 * s;
    const mapBox: PosterClipRect = {
      x: pad,
      y: bodyTop,
      w: innerW - sideW - gap,
      h: bodyH,
    };
    const sideX = mapBox.x + mapBox.w + gap;

    const mapCaption = activePin ? `Afișaj: ${activePin.label} · Orientare ${rotationDeg}°` : null;
    elements.push(
      ...drawFramedSchematic(plan, mapBox, activePin, rotationDeg, mapCaption, {
        stroke: '#1f2937',
        strokeWidth: 0.7 * s,
        rx: 1.5 * s,
        captionStripH: 9 * s,
        captionFontSize: Math.max(MIN_FONT_MM, 2.85 * s),
      })
    );

    const noLiftH = showNoLift ? 18 * s : 0;
    const legendTop = 9.5 * s;
    const legendBottomPad = 2 * s;
    const instrFontRo = Math.max(MIN_FONT_MM, (isConcise ? (bilingual ? 4.4 : 5.4) : 3.9) * s);
    const instrMinEn = MIN_FONT_MM;
    const instrTextH = Math.max(
      0,
      ...drawIsoInstructions(
        instructions,
        0,
        0,
        sideW - 7 * s,
        Infinity,
        bilingual,
        MIN_FONT_MM,
        MIN_FONT_MM,
        isConcise
      ).flatMap((el) => (el.type === 'text' ? [el.y + el.fontSizeMm] : []))
    );
    const legendMaxH = Math.max(
      bodyH * 0.32,
      bodyH - 4 * s - (12.2 * s + instrTextH) - (showNoLift ? noLiftH + 4 * s : 0)
    );
    const legendLayout = fitLegendLayout(
      sideW - 5 * s,
      legendMaxH - legendTop - legendBottomPad,
      {
        minCols: legend.length <= 16 ? 1 : 2,
        maxCols: 2,
        bilingual,
        scale: s,
        baseRoSizeMm: 3.5,
        minRoSizeMm: 2.8,
        minEnSizeMm: Math.max(2.1, 2.5 * s),
        expandAfterCount: 16,
      },
      legend,
      bilingual
    );
    const legendBlockH = Math.min(
      legendMaxH,
      Math.max(36 * s, legendTop + legendLayout.contentH + legendBottomPad)
    );
    const instrY = bodyTop + legendBlockH + 4 * s;
    const instrH = bodyBottom - instrY - (showNoLift ? noLiftH + 4 * s : 0);

    elements.push(
      rectEl(sideX, bodyTop, sideW, legendBlockH, {
        rx: 1.5 * s,
        fill: '#ffffff',
        stroke: '#cbd5e1',
        strokeWidth: 0.45 * s,
      }),
      ...drawSectionHeader(
        sideX,
        bodyTop,
        sideW,
        8 * s,
        ISO_COLORS.green,
        bilingual ? 'LEGENDĂ / LEGEND' : 'LEGENDĂ',
        null,
        s
      ),
      ...drawLegendGrid(
        legend,
        sideX + 2.5 * s,
        bodyTop + legendTop,
        sideW - 5 * s,
        legendLayout,
        bilingual,
        false,
        { x: sideX, y: bodyTop, w: sideW, h: legendBlockH }
      )
    );

    elements.push(
      rectEl(sideX, instrY, sideW, instrH, {
        rx: 1.5 * s,
        fill: '#ffffff',
        stroke: '#cbd5e1',
        strokeWidth: 0.45 * s,
      }),
      ...drawSectionHeader(
        sideX,
        instrY,
        sideW,
        8 * s,
        '#1f2937',
        bilingual ? 'ÎN CAZ DE INCENDIU / IN CASE OF FIRE' : 'ÎN CAZ DE INCENDIU',
        null,
        s
      ),
      ...drawIsoInstructions(
        instructions,
        sideX + 3.5 * s,
        instrY + 10.2 * s,
        sideW - 7 * s,
        instrH - 12.2 * s,
        bilingual,
        instrFontRo,
        instrMinEn,
        isConcise
      )
    );

    if (showNoLift) {
      const nlY = bodyBottom - noLiftH;
      elements.push(
        rectEl(sideX, nlY, sideW, noLiftH, {
          rx: 1.5 * s,
          fill: '#fef2f2',
          stroke: ISO_COLORS.red,
          strokeWidth: 0.7 * s,
        }),
        placedIconGroup(SYMBOL_BY_KIND.no_lift.svgPrimitives, sideX + 3 * s, nlY + 3 * s, 12 * s),
        textEl(
          sideX + 17.5 * s,
          nlY + 8 * s,
          'Nu folosiți liftul în caz de incendiu!',
          Math.max(MIN_FONT_MM, 3.2 * s),
          '#991b1b',
          { fontWeight: 'bold' }
        ),
        textEl(
          sideX + 17.5 * s,
          nlY + 13.2 * s,
          bilingual
            ? 'Folosiți scările. / Use the stairs, not the lift.'
            : 'Utilizați scările de evacuare.',
          Math.max(MIN_FONT_MM, 2.75 * s),
          '#991b1b'
        )
      );
    }
  } else {
    const halfW = (innerW - 4) / 2;
    const legendLayout = fitLegendLayout(
      halfW - 4,
      92,
      {
        minCols: legend.length <= 14 ? 1 : 2,
        maxCols: 2,
        bilingual,
        scale: 0.78,
        baseRoSizeMm: 3.1,
        minRoSizeMm: 2.4,
        minEnSizeMm: 2.0,
        expandAfterCount: 14,
      },
      legend,
      bilingual
    );
    const panelsH = Math.min(110, Math.max(bilingual ? 90 : 76, 9.5 + legendLayout.contentH + 2));
    const noLiftH = showNoLift ? 14 : 0;
    const bottomH = panelsH + (showNoLift ? noLiftH + 3 : 0);
    const mapBox: PosterClipRect = {
      x: pad,
      y: bodyTop,
      w: innerW,
      h: bodyH - bottomH - 4,
    };

    const a4Caption = activePin ? `Afișaj: ${activePin.label} · Orientare ${rotationDeg}°` : null;
    elements.push(
      ...drawFramedSchematic(plan, mapBox, activePin, rotationDeg, a4Caption, {
        stroke: '#1f2937',
        strokeWidth: 0.7,
        rx: 1.5,
        captionStripH: 8,
        captionFontSize: MIN_FONT_MM,
      })
    );

    const panelsY = mapBox.y + mapBox.h + 4;
    elements.push(
      rectEl(pad, panelsY, halfW, panelsH, {
        rx: 1.5,
        fill: '#ffffff',
        stroke: '#cbd5e1',
        strokeWidth: 0.45,
      }),
      ...drawSectionHeader(
        pad,
        panelsY,
        halfW,
        7,
        ISO_COLORS.green,
        bilingual ? 'LEGENDĂ / LEGEND' : 'LEGENDĂ',
        null,
        0.8
      ),
      ...drawLegendGrid(legend, pad + 2, panelsY + 8.5, halfW - 4, legendLayout, bilingual, false, {
        x: pad,
        y: panelsY,
        w: halfW,
        h: panelsH,
      }),
      rectEl(pad + halfW + 4, panelsY, halfW, panelsH, {
        rx: 1.5,
        fill: '#ffffff',
        stroke: '#cbd5e1',
        strokeWidth: 0.45,
      }),
      ...drawSectionHeader(
        pad + halfW + 4,
        panelsY,
        halfW,
        7,
        '#1f2937',
        bilingual ? 'ÎN CAZ DE INCENDIU / IN CASE OF FIRE' : 'ÎN CAZ DE INCENDIU',
        null,
        0.8
      ),
      ...drawIsoInstructions(
        instructions,
        pad + halfW + 7,
        panelsY + 9.2,
        halfW - 6,
        panelsH - 11.2,
        bilingual,
        isConcise ? (bilingual ? 3.5 : 4.2) : 2.95,
        MIN_FONT_MM,
        isConcise
      )
    );

    if (showNoLift) {
      const nlY = bodyBottom - noLiftH;
      elements.push(
        rectEl(pad, nlY, innerW, noLiftH, {
          rx: 1.5,
          fill: '#fef2f2',
          stroke: ISO_COLORS.red,
          strokeWidth: 0.65,
        }),
        placedIconGroup(SYMBOL_BY_KIND.no_lift.svgPrimitives, pad + 3, nlY + 2, 10),
        textEl(
          pad + 15.5,
          nlY + 8.3,
          bilingual
            ? 'Nu folosiți liftul în caz de incendiu! / Do not use lift in case of fire!'
            : 'Nu folosiți liftul în caz de incendiu! Utilizați scările.',
          MIN_FONT_MM,
          '#991b1b',
          { fontWeight: 'bold' }
        )
      );
    }
  }

  const fY = heightMm - pad - footerH;
  elements.push(
    lineEl(pad, fY, pad + innerW, fY, '#cbd5e1', 0.45 * s),
    rectEl(pad, fY + 2.5 * s, 36 * s, 7.5 * s, { rx: 1.2 * s, fill: ISO_COLORS.red }),
    textEl(pad + 18 * s, fY + 7.5 * s, 'URGENȚE: 112', Math.max(MIN_FONT_MM, 3.3 * s), '#ffffff', {
      fontWeight: 'bold',
      anchor: 'middle',
    })
  );
  if (approvalLine) {
    const fs = MIN_FONT_MM;
    elements.push(
      textEl(
        pad + 41 * s,
        fY + 7.4 * s,
        truncateText(approvalLine, innerW - (colophonText ? 90 : 44) * s, fs, false),
        fs,
        '#374151'
      )
    );
  }
  if (colophonText) {
    elements.push(
      textEl(pad + innerW, fY + 7.4 * s, colophonText, MIN_FONT_MM, '#6b7280', {
        anchor: 'end',
      })
    );
  }

  return elements;
}
