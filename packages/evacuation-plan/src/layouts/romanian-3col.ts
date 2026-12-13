import { computeAutoLegend, isLiftProhibitionActive } from '../checks';
import {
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
  drawLegendGrid,
  drawRulePill,
  drawSectionHeader,
  RULE_ICONS,
  type RulePillSpec,
} from '../poster-shared';
import type {
  EvacuationInstructionStyle,
  EvacuationPlanScene,
  EvacuationPostingPoint,
} from '../schema';
import { ISO_COLORS } from '../symbols';

export function buildRomanian3ColElements(
  plan: EvacuationPlanScene,
  widthMm: number,
  heightMm: number,
  activePin: EvacuationPostingPoint | null,
  rotationDeg: number,
  colophonText: string | null
): PosterElement[] {
  const elements: PosterElement[] = [rectEl(0, 0, widthMm, heightMm, { fill: '#ffffff' })];
  const bilingual = plan.meta.bilingual;
  const instructionStyle: EvacuationInstructionStyle = plan.meta.instructionStyle ?? 'detailed';
  const showNoLift = isLiftProhibitionActive(plan);
  const legend = computeAutoLegend(plan);
  const approvalLine = buildApprovalLine(plan);
  const workplaceLine = buildWorkplaceLine(plan);

  const smokingPolicyPill: RulePillSpec =
    plan.meta.smokingRule === 'forbidden_everywhere'
      ? {
          icon: RULE_ICONS.noSmoke,
          ro: 'Fumatul este interzis în toate spațiile unității',
          en: 'Smoking is forbidden everywhere on premises',
          shortRo: 'Fumatul interzis peste tot',
          shortEn: 'No smoking anywhere',
        }
      : {
          icon: RULE_ICONS.smokeAllowed,
          ro: 'Fumați numai în locurile special amenajate',
          en: 'Smoke only in designated areas',
          shortRo: 'Fumați doar în locul amenajat',
          shortEn: 'Smoke in designated area',
        };

  const preventionPills: RulePillSpec[] = [
    {
      icon: RULE_ICONS.noSmoke,
      ro: 'Nu fumați în spațiile unde este interzis',
      en: 'No smoking in prohibited areas',
      shortRo: 'Nu fumați unde e interzis',
      shortEn: 'No smoking',
    },
    {
      icon: RULE_ICONS.noFire,
      ro: 'Nu utilizați focul deschis în zone cu pericol',
      en: 'No open flame in hazardous areas',
      shortRo: 'Fără foc deschis',
      shortEn: 'No open flame',
    },
    {
      icon: RULE_ICONS.noFaultElec,
      ro: 'Nu folosiți aparate electrice cu defecțiuni',
      en: 'Do not use defective electrical devices',
      shortRo: 'Fără aparate electrice defecte',
      shortEn: 'No faulty electrical devices',
    },
    smokingPolicyPill,
    {
      icon: RULE_ICONS.noBlockFire,
      ro: 'Nu blocați accesul la mijloacele de apărare',
      en: 'Do not block fire-fighting equipment',
      shortRo: 'Nu blocați stingătoarele',
      shortEn: 'Keep extinguishers clear',
    },
  ];

  const fireActionPills: RulePillSpec[] = [
    {
      icon: RULE_ICONS.alertRed,
      ro: 'Păstrați-vă calmul și alertați personalul',
      en: 'Stay calm and alert personnel',
      shortRo: 'Alertați personalul',
      shortEn: 'Alert staff',
    },
    {
      icon: RULE_ICONS.phoneRed,
      ro: 'Anunțați incendiul la numărul unic 112',
      en: 'Call emergency number 112',
      shortRo: 'Sunați la 112',
      shortEn: 'Call 112',
    },
    {
      icon: RULE_ICONS.useExt,
      ro: 'Folosiți mijloacele de stingere din dotare',
      en: 'Use available fire extinguishers',
      shortRo: 'Folosiți stingătorul',
      shortEn: 'Use fire extinguisher',
    },
    {
      icon: RULE_ICONS.crawlSmoke,
      ro: 'În fum și căldură respirați aproape de sol',
      en: 'Stay low in smoke and heat',
      shortRo: 'În fum, stați aplecat',
      shortEn: 'Stay low in smoke',
    },
    {
      icon: RULE_ICONS.shutOff,
      ro: 'Întrerupeți energia electrică și gazele',
      en: 'Switch off power and gas',
      shortRo: 'Opriți curentul și gazul',
      shortEn: 'Shut off power & gas',
    },
  ];

  const noLiftPill: RulePillSpec = {
    icon: RULE_ICONS.noLift,
    ro: 'În caz de urgență nu utilizați liftul',
    en: 'Do not use the elevator',
    shortRo: 'Nu folosiți liftul',
    shortEn: 'Do not use lift',
  };

  const evacuationPills: RulePillSpec[] = [
    {
      icon: RULE_ICONS.alertGreen,
      ro: 'În caz de urgență alertați personalul',
      en: 'Alert responsible personnel',
      shortRo: 'Alertați personalul',
      shortEn: 'Alert staff',
    },
    {
      icon: RULE_ICONS.followGreen,
      ro: 'Urmăriți indicatoarele și responsabilul',
      en: 'Follow signs and evacuation warden',
      shortRo: 'Urmați indicatoarele',
      shortEn: 'Follow exit signs',
    },
    {
      icon: RULE_ICONS.exitGreen,
      ro: 'Folosiți traseele verzi de evacuare',
      en: 'Follow green evacuation routes',
      shortRo: 'Urmați traseele verzi',
      shortEn: 'Follow green routes',
    },
    {
      icon: RULE_ICONS.assemblyGreen,
      ro: 'Îndreptați-vă spre locul de adunare',
      en: 'Go to the assembly point',
      shortRo: 'La punctul de adunare',
      shortEn: 'Go to assembly point',
    },
    ...(showNoLift ? [noLiftPill] : []),
  ];

  const earthquakePills: RulePillSpec[] = [
    {
      icon: RULE_ICONS.noStairsEq,
      ro: 'În timpul cutremurului nu fugiți pe scări',
      en: 'Do not run on stairs during shaking',
      shortRo: 'Nu fugiți pe scări',
      shortEn: 'Do not use stairs',
    },
    {
      icon: RULE_ICONS.protectHead,
      ro: 'Păstrați-vă calmul și protejați-vă capul',
      en: 'Stay calm and protect your head',
      shortRo: 'Protejați-vă capul',
      shortEn: 'Protect your head',
    },
    {
      icon: RULE_ICONS.doorFrame,
      ro: 'Adăpostiți-vă sub grinzi sau cadrul ușilor',
      en: 'Take cover under beams or doorways',
      shortRo: 'Stați sub grinzi',
      shortEn: 'Shelter under beams',
    },
    {
      icon: RULE_ICONS.exitAfterEq,
      ro: 'Părăsiți clădirea după încetarea seismului',
      en: 'Exit only after shaking stops',
      shortRo: 'Ieșiți după seism',
      shortEn: 'Exit after shaking',
    },
    {
      icon: RULE_ICONS.noNearBldg,
      ro: 'Nu circulați pe lângă clădiri avariate',
      en: 'Stay away from damaged buildings',
      shortRo: 'Feriți clădirile avariate',
      shortEn: 'Avoid damaged buildings',
    },
  ];

  const titleText = bilingual
    ? 'PLAN DE EVACUARE ÎN CAZ DE URGENȚĂ  •  EMERGENCY EVACUATION PLAN'
    : 'PLAN DE EVACUARE ÎN CAZ DE URGENȚĂ';

  if (plan.meta.paperFormat === 'A3' || plan.meta.paperFormat === 'A4_landscape') {
    const s = widthMm / 420;
    const pad = 5 * s;
    const titleSize = 8.6 * s;
    elements.push(
      textEl(widthMm / 2, pad + 7.6 * s, titleText, titleSize, '#111827', {
        fontWeight: 'bold',
        anchor: 'middle',
      }),
      lineEl(pad, pad + 10.2 * s, widthMm - pad, pad + 10.2 * s, ISO_COLORS.red, 0.9 * s)
    );

    const bodyTop = pad + 12.2 * s;
    const bodyBottom = heightMm - pad;
    const bodyH = bodyBottom - bodyTop;
    const colW = 96 * s;
    const gap = 4 * s;
    const leftX = pad;
    const centerX = leftX + colW + gap;
    const centerW = widthMm - pad * 2 - colW * 2 - gap * 2;
    const rightX = centerX + centerW + gap;

    const hdrH = (bilingual ? 10.8 : 8.2) * s;
    const sectionGap = 3.0 * s;
    const pillGap = 1.6 * s;
    const leftPillCount = preventionPills.length + fireActionPills.length;
    const leftPillH =
      (bodyH - hdrH * 2 - sectionGap - pillGap * (leftPillCount - 1)) / leftPillCount;
    const rightPillCount = evacuationPills.length + earthquakePills.length;
    const rightPillH =
      (bodyH - hdrH * 2 - sectionGap - pillGap * (rightPillCount - 1)) / rightPillCount;

    let yL = bodyTop;
    elements.push(
      ...drawSectionHeader(
        leftX,
        yL,
        colW,
        hdrH,
        ISO_COLORS.red,
        'PREVENIREA INCENDIILOR',
        bilingual ? 'FIRE PREVENTION' : null,
        s
      )
    );
    yL += hdrH + pillGap;
    for (const pill of preventionPills) {
      elements.push(
        ...drawRulePill(leftX, yL, colW, leftPillH, pill, bilingual, instructionStyle, { scale: s })
      );
      yL += leftPillH + pillGap;
    }
    yL += sectionGap - pillGap;
    elements.push(
      ...drawSectionHeader(
        leftX,
        yL,
        colW,
        hdrH,
        ISO_COLORS.red,
        'ÎN CAZ DE INCENDIU',
        bilingual ? 'IN CASE OF FIRE' : null,
        s
      )
    );
    yL += hdrH + pillGap;
    for (const pill of fireActionPills) {
      elements.push(
        ...drawRulePill(leftX, yL, colW, leftPillH, pill, bilingual, instructionStyle, { scale: s })
      );
      yL += leftPillH + pillGap;
    }

    let yR = bodyTop;
    elements.push(
      ...drawSectionHeader(
        rightX,
        yR,
        colW,
        hdrH,
        ISO_COLORS.green,
        'EVACUARE DE URGENȚĂ',
        bilingual ? 'EMERGENCY EVACUATION' : null,
        s
      )
    );
    yR += hdrH + pillGap;
    for (const pill of evacuationPills) {
      elements.push(
        ...drawRulePill(rightX, yR, colW, rightPillH, pill, bilingual, instructionStyle, {
          scale: s,
        })
      );
      yR += rightPillH + pillGap;
    }
    yR += sectionGap - pillGap;
    elements.push(
      ...drawSectionHeader(
        rightX,
        yR,
        colW,
        hdrH,
        '#1e293b',
        'ÎN CAZ DE CUTREMUR',
        bilingual ? 'IN CASE OF EARTHQUAKE' : null,
        s
      )
    );
    yR += hdrH + pillGap;
    for (const pill of earthquakePills) {
      elements.push(
        ...drawRulePill(rightX, yR, colW, rightPillH, pill, bilingual, instructionStyle, {
          scale: s,
        })
      );
      yR += rightPillH + pillGap;
    }

    const blueHdrH = 7.2 * s;
    elements.push(
      ...drawSectionHeader(
        centerX,
        bodyTop,
        centerW,
        blueHdrH,
        '#1d6fb8',
        bilingual ? 'NUMĂR UNIC DE URGENȚĂ  /  EMERGENCY NUMBER' : 'NUMĂR UNIC DE URGENȚĂ',
        null,
        s
      )
    );

    const barY = bodyTop + blueHdrH + 1.6 * s;
    const barH = 21.5 * s;
    elements.push(
      rectEl(centerX, barY, centerW, barH, {
        rx: 1.8 * s,
        fill: '#f8fbfe',
        stroke: '#1d6fb8',
        strokeWidth: 0.45 * s,
      }),
      placedIconGroup(RULE_ICONS.phoneBlue, centerX + 2.6 * s, barY + 3.6 * s, 14.2 * s),
      textEl(centerX + 19.5 * s, barY + 16.6 * s, '112', 17 * s, ISO_COLORS.red, {
        fontWeight: 'bold',
      }),
      textEl(centerX + 54 * s, barY + 6.4 * s, 'Poliție', 3.3 * s, '#1e293b', {
        fontWeight: 'bold',
      }),
      textEl(centerX + 54 * s, barY + 11.6 * s, 'Ambulanță', 3.3 * s, '#1e293b', {
        fontWeight: 'bold',
      }),
      textEl(centerX + 54 * s, barY + 16.8 * s, 'Pompieri', 3.3 * s, '#1e293b', {
        fontWeight: 'bold',
      }),
      lineEl(
        centerX + 79 * s,
        barY + 2.5 * s,
        centerX + 79 * s,
        barY + barH - 2.5 * s,
        '#cbd5e1',
        0.35 * s
      )
    );

    const badgeMaxW = centerW - 83 * s;
    const companyText = truncateText(
      plan.meta.companyName || 'Denumire organizație / obiectiv',
      badgeMaxW,
      4.1 * s,
      true
    );
    const levelLabel = [plan.meta.levelTitle.trim(), activePin?.label.trim()]
      .filter(Boolean)
      .join(' · ');
    elements.push(
      textEl(centerX + centerW - 3 * s, barY + 6.8 * s, companyText, 4.1 * s, '#111827', {
        fontWeight: 'bold',
        anchor: 'end',
      }),
      textEl(
        centerX + centerW - 3 * s,
        barY + 12.4 * s,
        truncateText(levelLabel || 'Plan de nivel', badgeMaxW, 3.4 * s, true),
        3.4 * s,
        ISO_COLORS.green,
        { fontWeight: 'bold', anchor: 'end' }
      ),
      textEl(
        centerX + centerW - 3 * s,
        barY + 17.5 * s,
        truncateText(workplaceLine, badgeMaxW, Math.max(2.5, 2.9 * s), false),
        Math.max(2.5, 2.9 * s),
        '#374151',
        { anchor: 'end' }
      )
    );

    const hasMetaStrip = Boolean(approvalLine || colophonText);
    const legendLayout = computeLegendGridLayout(legend.length, centerW - 6 * s, 82 * s, {
      minCols: 3,
      maxCols: 4,
      bilingual,
      scale: s,
      baseRoSizeMm: 3.7,
      minRoSizeMm: 3.2,
      minEnSizeMm: Math.max(2.5, (legend.length <= 12 ? 3.5 : 2.6) * s),
      expandAfterCount: 12,
    });
    const legendHeaderH = 7.4 * s;
    const metaStripH = hasMetaStrip ? 6.4 * s : 2.0 * s;
    const legendH = legendHeaderH + Math.max(6 * s, legendLayout.contentH) + metaStripH;
    const mapY = barY + barH + 2.4 * s;
    const mapH = bodyBottom - mapY - legendH - 2.4 * s;
    const mapBox: PosterClipRect = { x: centerX, y: mapY, w: centerW, h: mapH };

    const mapCaption = [
      activePin ? `Orientare: ${rotationDeg}°` : null,
      plan.meta.assemblyPoint.trim()
        ? `${bilingual ? 'Punct de adunare / Assembly' : 'Punct de adunare'}: ${plan.meta.assemblyPoint.trim()}`
        : null,
    ]
      .filter(Boolean)
      .join('  •  ');

    elements.push(
      ...drawFramedSchematic(plan, mapBox, activePin, rotationDeg, mapCaption || null, {
        stroke: '#374151',
        strokeWidth: 0.6 * s,
        rx: 1.8 * s,
        captionStripH: 8.6 * s,
        captionFontSize: Math.max(2.5, 2.8 * s),
      })
    );

    const legY = mapY + mapH + 2.4 * s;
    elements.push(
      rectEl(centerX, legY, centerW, legendH, {
        rx: 1.8 * s,
        fill: '#ffffff',
        stroke: '#4b5563',
        strokeWidth: 0.45 * s,
      }),
      textEl(
        centerX + 3 * s,
        legY + 5.1 * s,
        bilingual ? 'LEGENDĂ  /  LEGEND' : 'LEGENDĂ — SEMNE CONVENȚIONALE',
        3.2 * s,
        '#111827',
        { fontWeight: 'bold' }
      ),
      ...drawLegendGrid(
        legend,
        centerX + 3 * s,
        legY + legendHeaderH,
        centerW - 6 * s,
        legendLayout,
        bilingual,
        false
      )
    );

    if (hasMetaStrip) {
      const stripY = legY + legendH - 5.4 * s;
      elements.push(
        lineEl(centerX + 3 * s, stripY, centerX + centerW - 3 * s, stripY, '#d1d5db', 0.3 * s)
      );
      if (approvalLine) {
        const fs = Math.max(2.2, 2.55 * s);
        elements.push(
          textEl(
            centerX + 3 * s,
            stripY + 3.8 * s,
            truncateText(
              approvalLine,
              colophonText ? centerW - 46 * s : centerW - 6 * s,
              fs,
              false
            ),
            fs,
            '#374151'
          )
        );
      }
      if (colophonText) {
        elements.push(
          textEl(
            centerX + centerW - 3 * s,
            stripY + 3.8 * s,
            colophonText,
            Math.max(2.2, 2.5 * s),
            '#6b7280',
            { anchor: 'end' }
          )
        );
      }
    }

    return elements;
  }

  const pad = 5;
  elements.push(
    textEl(
      widthMm / 2,
      pad + 5.2,
      bilingual ? 'PLAN DE EVACUARE • EVACUATION PLAN' : 'PLAN DE EVACUARE ÎN CAZ DE URGENȚĂ',
      5.8,
      '#111827',
      { fontWeight: 'bold', anchor: 'middle' }
    ),
    lineEl(pad, pad + 7.2, widthMm - pad, pad + 7.2, ISO_COLORS.red, 0.8)
  );

  const innerW = widthMm - pad * 2;
  const barY = pad + 8.8;
  const barH = 15.2;
  elements.push(
    rectEl(pad, barY, innerW, barH, {
      rx: 1.5,
      fill: '#f8fbfe',
      stroke: '#1d6fb8',
      strokeWidth: 0.45,
    }),
    placedIconGroup(RULE_ICONS.phoneBlue, pad + 2, barY + 2.4, 10.4),
    textEl(pad + 14.5, barY + 11.4, '112', 10.4, ISO_COLORS.red, { fontWeight: 'bold' }),
    textEl(pad + 34.5, barY + 5.8, 'Poliție · Ambulanță', 2.6, '#1e293b', { fontWeight: 'bold' }),
    textEl(pad + 34.5, barY + 10.2, 'Pompieri', 2.6, '#1e293b', { fontWeight: 'bold' }),
    textEl(
      pad + innerW - 2.5,
      barY + 4.9,
      truncateText(plan.meta.companyName || 'Denumire organizație', innerW - 76, 3.2, true),
      3.2,
      '#111827',
      { fontWeight: 'bold', anchor: 'end' }
    ),
    textEl(
      pad + innerW - 2.5,
      barY + 9.2,
      truncateText(
        [plan.meta.levelTitle.trim(), activePin?.label.trim()].filter(Boolean).join(' · '),
        innerW - 76,
        2.75,
        true
      ),
      2.75,
      ISO_COLORS.green,
      { fontWeight: 'bold', anchor: 'end' }
    ),
    textEl(
      pad + innerW - 2.5,
      barY + 13.1,
      truncateText(workplaceLine, innerW - 76, 2.5, false),
      2.5,
      '#374151',
      { anchor: 'end' }
    )
  );

  const footerH = approvalLine || colophonText ? 7.0 : 0;
  const compactFirePills: RulePillSpec[] = [
    smokingPolicyPill,
    preventionPills[1]!,
    fireActionPills[0]!,
    fireActionPills[1]!,
    fireActionPills[2]!,
  ];
  const compactEvacEqPills: RulePillSpec[] = showNoLift
    ? [
        evacuationPills[2]!,
        evacuationPills[3]!,
        noLiftPill,
        earthquakePills[0]!,
        earthquakePills[1]!,
      ]
    : [
        evacuationPills[1]!,
        evacuationPills[2]!,
        evacuationPills[3]!,
        earthquakePills[0]!,
        earthquakePills[1]!,
      ];

  const rulesHdrH = bilingual ? 8.8 : 6.4;
  const pGap = 1.2;
  const pillCountA4 = Math.max(compactFirePills.length, compactEvacEqPills.length);
  const rulesH = bilingual ? 96 : 78;
  const pH = (rulesH - rulesHdrH - pGap * pillCountA4) / pillCountA4;

  const legendLayout = computeLegendGridLayout(legend.length, innerW - 5, 52, {
    minCols: 3,
    maxCols: 4,
    bilingual,
    scale: 0.78,
    baseRoSizeMm: 3.4,
    minRoSizeMm: 2.7,
    minEnSizeMm: 2.5,
    expandAfterCount: 12,
  });
  const legH = 6.8 + Math.max(5.2, legendLayout.contentH) + 1.4;

  const mapY = barY + barH + 2.2;
  const mapH = Math.max(76, heightMm - pad - footerH - rulesH - legH - 4.4 - mapY);
  const mapBox: PosterClipRect = { x: pad, y: mapY, w: innerW, h: mapH };

  const a4Caption = activePin ? `Orientare: ${rotationDeg}°` : null;
  elements.push(
    ...drawFramedSchematic(plan, mapBox, activePin, rotationDeg, a4Caption, {
      stroke: '#374151',
      strokeWidth: 0.55,
      rx: 1.5,
      captionStripH: 7.5,
      captionFontSize: 2.5,
    })
  );

  const legY = mapY + mapH + 2.2;
  elements.push(
    rectEl(pad, legY, innerW, legH, {
      rx: 1.5,
      fill: '#ffffff',
      stroke: '#4b5563',
      strokeWidth: 0.4,
    }),
    textEl(pad + 2.5, legY + 4.4, bilingual ? 'LEGENDĂ / LEGEND' : 'LEGENDĂ', 2.8, '#111827', {
      fontWeight: 'bold',
    })
  );
  if (plan.meta.assemblyPoint.trim()) {
    elements.push(
      textEl(
        pad + innerW - 2.5,
        legY + 4.4,
        truncateText(
          `${bilingual ? 'Punct adunare / Assembly' : 'Punct de adunare'}: ${plan.meta.assemblyPoint.trim()}`,
          innerW - 44,
          2.5,
          true
        ),
        2.5,
        ISO_COLORS.green,
        { fontWeight: 'bold', anchor: 'end' }
      )
    );
  }
  elements.push(
    ...drawLegendGrid(legend, pad + 2.5, legY + 6.4, innerW - 5, legendLayout, bilingual, false)
  );

  const rulesY = legY + legH + 2.2;
  const colGap = 3.2;
  const halfW = (innerW - colGap) / 2;

  elements.push(
    ...drawSectionHeader(
      pad,
      rulesY,
      halfW,
      rulesHdrH,
      ISO_COLORS.red,
      'PREVENIRE ȘI ÎN CAZ DE INCENDIU',
      bilingual ? 'FIRE PREVENTION & ACTION' : null,
      0.8
    ),
    ...drawSectionHeader(
      pad + halfW + colGap,
      rulesY,
      halfW,
      rulesHdrH,
      ISO_COLORS.green,
      'EVACUARE ȘI CUTREMUR',
      bilingual ? 'EVACUATION & EARTHQUAKE' : null,
      0.8
    )
  );

  compactFirePills.forEach((pill, i) => {
    elements.push(
      ...drawRulePill(
        pad,
        rulesY + rulesHdrH + pGap + i * (pH + pGap),
        halfW,
        pH,
        pill,
        bilingual,
        instructionStyle,
        { compact: true }
      )
    );
  });
  compactEvacEqPills.forEach((pill, i) => {
    elements.push(
      ...drawRulePill(
        pad + halfW + colGap,
        rulesY + rulesHdrH + pGap + i * (pH + pGap),
        halfW,
        pH,
        pill,
        bilingual,
        instructionStyle,
        { compact: true }
      )
    );
  });

  if (footerH > 0) {
    const fY = heightMm - pad - footerH + 1.4;
    elements.push(lineEl(pad, fY, widthMm - pad, fY, '#d1d5db', 0.3));
    if (approvalLine) {
      elements.push(
        textEl(
          pad,
          fY + 4.1,
          truncateText(approvalLine, colophonText ? innerW - 42 : innerW, 2.4, false),
          2.4,
          '#374151'
        )
      );
    }
    if (colophonText) {
      elements.push(
        textEl(widthMm - pad, fY + 4.1, colophonText, 2.35, '#6b7280', { anchor: 'end' })
      );
    }
  }

  return elements;
}
