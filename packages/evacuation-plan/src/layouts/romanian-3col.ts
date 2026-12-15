import { isLiftProhibitionActive } from '../checks';
import {
  lineEl,
  placedIconGroup,
  type PosterElement,
  rectEl,
  textEl,
  truncateText,
} from '../poster-primitives';
import {
  buildApprovalLine,
  buildWorkplaceLine,
  drawRulePill,
  drawSectionHeader,
  RULE_ICONS,
  type RulePillSpec,
} from '../poster-shared';
import { MIN_FONT_MM } from '../print-size-rules';
import type { EvacuationPlanScene, EvacuationPostingPoint } from '../schema';
import { ISO_COLORS } from '../symbols';
import { drawMapAndLegend } from './romanian-map';

export function buildRomanian3ColElements(
  plan: EvacuationPlanScene,
  widthMm: number,
  heightMm: number,
  activePin: EvacuationPostingPoint | null,
  rotationDeg: number,
  colophonText: string | null
): PosterElement[] {
  const elements: PosterElement[] = [rectEl(0, 0, widthMm, heightMm, { fill: '#ffffff' })];
  const { bilingual, instructionStyle, smokingRule } = plan.meta;
  const showNoLift = isLiftProhibitionActive(plan);
  const approvalLine = buildApprovalLine(plan);

  const smoking: RulePillSpec =
    smokingRule === 'forbidden_everywhere'
      ? {
          icon: RULE_ICONS.noSmoke,
          ro: 'Fumatul este interzis peste tot',
          en: 'No smoking anywhere on site',
          shortRo: 'Fumatul interzis peste tot',
          shortEn: 'No smoking anywhere',
        }
      : {
          icon: RULE_ICONS.smokeAllowed,
          ro: 'Fumați doar în locurile special amenajate',
          en: 'Smoke only in designated areas',
          shortRo: 'Fumați doar în locurile amenajate',
          shortEn: 'Smoke only in designated areas',
        };
  const openFlames = {
    icon: RULE_ICONS.noFire,
    ro: 'Nu folosiți foc deschis în zonele de risc',
    en: 'No open flames in high-risk areas',
    shortRo: 'Fără foc deschis',
    shortEn: 'No open flames',
  };
  const prevention = [
    smoking,
    openFlames,
    {
      icon: RULE_ICONS.noFaultElec,
      ro: 'Nu folosiți aparate electrice defecte',
      en: 'Do not use faulty electrical equipment',
      shortRo: 'Nu folosiți aparate defecte',
      shortEn: 'Do not use faulty appliances',
    },
    {
      icon: RULE_ICONS.clearRoute,
      ro: 'Lăsați libere căile de evacuare',
      en: 'Keep escape routes clear',
      shortRo: 'Nu blocați ieșirile',
      shortEn: 'Keep exits clear',
    },
    {
      icon: RULE_ICONS.noBlockFire,
      ro: 'Nu blocați accesul la stingătoare și hidranți',
      en: 'Keep extinguishers and fire hoses accessible',
      shortRo: 'Nu blocați stingătoarele',
      shortEn: 'Keep extinguishers clear',
    },
  ];

  const alert = {
    icon: RULE_ICONS.alertRed,
    ro: 'Rămâneți calmi și avertizați-i pe ceilalți',
    en: 'Stay calm and warn others',
    shortRo: 'Anunțați-i pe cei din jur',
    shortEn: 'Warn others nearby',
  };
  const call = {
    icon: RULE_ICONS.phoneRed,
    ro: 'Sunați la 112 și spuneți adresa',
    en: 'Call 112 and give the address',
    shortRo: 'Sunați la 112',
    shortEn: 'Call 112',
  };
  const smoke = {
    icon: RULE_ICONS.crawlSmoke,
    ro: 'Dacă e fum, mergeți cât mai aproape de podea',
    en: 'If there is smoke, stay close to the floor',
    shortRo: 'În fum, mergeți aplecați',
    shortEn: 'Stay low in smoke',
  };
  const extinguisher = {
    icon: RULE_ICONS.useExt,
    ro: 'Folosiți stingătorul doar dacă sunteți instruiți și e sigur',
    en: 'Use an extinguisher only if you’re trained and it’s safe',
    shortRo: 'Folosiți stingătorul doar cu instruire și fără risc',
    shortEn: 'Use the extinguisher only if trained and safe',
  };
  const fire = [
    alert,
    call,
    smoke,
    extinguisher,
    {
      icon: RULE_ICONS.shutOff,
      ro: 'Doar personalul desemnat oprește gazul și curentul',
      en: 'Only designated staff may shut off gas and power',
      shortRo: 'Doar cei desemnați opresc gazul și curentul',
      shortEn: 'Only designated staff shut off gas and power',
    },
  ];

  const noLift = {
    icon: RULE_ICONS.noLift,
    ro: 'Nu folosiți liftul la evacuare',
    en: 'Do not use the lift',
    shortRo: 'Nu folosiți liftul',
    shortEn: 'Do not use the lift',
  };
  const signs = {
    icon: RULE_ICONS.followGreen,
    ro: 'Urmați indicațiile echipei de evacuare',
    en: 'Follow the evacuation warden’s instructions',
    shortRo: 'Urmați echipa de evacuare',
    shortEn: 'Follow the warden’s instructions',
  };
  const exits = {
    icon: RULE_ICONS.exitGreen,
    ro: 'Ieșiți pe traseele marcate cu verde',
    en: 'Follow the green signs to the exit',
    shortRo: 'Urmați traseele verzi',
    shortEn: 'Follow the green exit signs',
  };
  const assembly = {
    icon: RULE_ICONS.assemblyGreen,
    ro: 'Mergeți la punctul de adunare',
    en: 'Go to the assembly point',
    shortRo: 'Mergeți la punctul de adunare',
    shortEn: 'Go to the assembly point',
  };
  const evacuation = [
    {
      icon: RULE_ICONS.alertGreen,
      ro: 'Anunțați imediat personalul',
      en: 'Alert staff immediately',
      shortRo: 'Anunțați personalul',
      shortEn: 'Alert staff',
    },
    signs,
    exits,
    ...(showNoLift ? [noLift] : []),
    assembly,
  ];

  const stairs = {
    icon: RULE_ICONS.noStairsEq,
    ro: 'Nu folosiți scările în timpul cutremurului',
    en: 'Stay off the stairs while the ground shakes',
    shortRo: 'La cutremur, evitați scările',
    shortEn: 'Stay off stairs during shaking',
  };
  const head = {
    icon: RULE_ICONS.protectHead,
    ro: 'Rămâneți calmi și protejați-vă capul și gâtul',
    en: 'Stay calm and protect your head and neck',
    shortRo: 'Protejați-vă capul și gâtul',
    shortEn: 'Protect your head and neck',
  };
  const shelter = {
    icon: RULE_ICONS.shelter,
    ro: 'Adăpostiți-vă sub o masă solidă',
    en: 'Take cover under a sturdy table',
    shortRo: 'Stați sub o masă solidă',
    shortEn: 'Get under a sturdy table',
  };
  const earthquake = [
    stairs,
    head,
    shelter,
    {
      icon: RULE_ICONS.exitAfterEq,
      ro: 'Ieșiți doar după ce se termină cutremurul',
      en: 'Leave only after the shaking stops',
      shortRo: 'Ieșiți doar după cutremur',
      shortEn: 'Wait until the shaking stops to leave',
    },
    {
      icon: RULE_ICONS.noNearBldg,
      ro: 'Stați departe de clădirile avariate',
      en: 'Stay away from damaged buildings',
      shortRo: 'Evitați clădirile avariate',
      shortEn: 'Avoid damaged buildings',
    },
  ];

  const portrait = plan.meta.paperFormat === 'A4';
  const s = portrait ? 0.8 : widthMm / 420;
  const pad = Math.max(3, 3.5 * s);
  const gap = 2.4 * s;
  const innerW = widthMm - 2 * pad;
  const bodyTop = pad + 12 * s;
  const bodyBottom = heightMm - pad;
  const title = bilingual
    ? portrait
      ? 'PLAN DE EVACUARE • EVACUATION PLAN'
      : 'PLAN DE EVACUARE ÎN CAZ DE URGENȚĂ  •  EMERGENCY EVACUATION PLAN'
    : 'PLAN DE EVACUARE ÎN CAZ DE URGENȚĂ';
  elements.push(
    textEl(widthMm / 2, pad + 7.6 * s, title, portrait ? 5.8 : 8.6 * s, '#111827', {
      fontWeight: 'bold',
      anchor: 'middle',
    }),
    lineEl(pad, bodyTop - 2 * s, widthMm - pad, bodyTop - 2 * s, ISO_COLORS.red, 0.8 * s)
  );

  const colW = portrait ? (innerW - gap) / 2 : 80 * s;
  const headerH = (bilingual ? 10.8 : 8.2) * s;
  const pillGap = (portrait ? 1 : 1.4) * s;
  const sectionH = portrait ? (bilingual ? 91 : 82) : (bodyBottom - bodyTop - gap) / 2;

  function section(
    x: number,
    y: number,
    color: string,
    ro: string,
    en: string,
    pills: RulePillSpec[]
  ) {
    elements.push(...drawSectionHeader(x, y, colW, headerH, color, ro, bilingual ? en : null, s));
    const stride = (sectionH - headerH) / pills.length;
    pills.forEach((pill, i) => {
      elements.push(
        ...drawRulePill(
          x,
          y + headerH + pillGap + stride * i,
          colW,
          stride - pillGap,
          pill,
          bilingual,
          instructionStyle,
          { scale: s, compact: portrait }
        )
      );
    });
  }

  const rightX = widthMm - pad - colW;
  if (portrait) {
    const rulesY = bodyBottom - sectionH;
    const alertStaff = {
      icon: RULE_ICONS.alertRed,
      ro: 'Anunțați imediat personalul și pe cei din jur',
      en: 'Alert staff and others nearby immediately',
      shortRo: 'Anunțați personalul și pe cei din jur',
      shortEn: 'Alert staff and others nearby',
    };
    section(
      pad,
      rulesY,
      ISO_COLORS.red,
      'PREVENIRE ȘI EVACUARE ÎN CAZ DE INCENDIU',
      'FIRE PREVENTION AND RESPONSE',
      [smoking, openFlames, alertStaff, call, smoke, extinguisher, showNoLift ? noLift : signs]
    );
    section(
      rightX,
      rulesY,
      ISO_COLORS.green,
      'EVACUARE ȘI CUTREMUR',
      'EVACUATION AND EARTHQUAKES',
      [exits, assembly, ...earthquake]
    );
  } else {
    const lowerY = bodyTop + sectionH + gap;
    section(pad, bodyTop, ISO_COLORS.red, 'PREVENIREA INCENDIILOR', 'FIRE PREVENTION', prevention);
    section(pad, lowerY, ISO_COLORS.red, 'ÎN CAZ DE INCENDIU', 'IN CASE OF FIRE', fire);
    section(
      rightX,
      bodyTop,
      ISO_COLORS.green,
      'EVACUARE DE URGENȚĂ',
      'EMERGENCY EVACUATION',
      evacuation
    );
    section(rightX, lowerY, '#1e293b', 'ÎN CAZ DE CUTREMUR', 'IN AN EARTHQUAKE', earthquake);
  }

  const x = portrait ? pad : pad + colW + gap;
  const w = widthMm - 2 * x;
  const barH = 20 * s;
  const right = x + w - 3 * s;
  const badgeW = w - 115 * s;
  const level = [plan.meta.levelTitle.trim(), activePin?.label.trim()].filter(Boolean).join(' · ');
  const workplace = buildWorkplaceLine(plan);
  const detailSize = Math.max(MIN_FONT_MM, 3.2 * s);
  elements.push(
    rectEl(x, bodyTop, w, barH, {
      rx: 1.8 * s,
      fill: '#f8fbfe',
      stroke: '#1d6fb8',
      strokeWidth: 0.45 * s,
    }),
    placedIconGroup(RULE_ICONS.phoneBlue, x + 2.6 * s, bodyTop + 2.9 * s, 14.2 * s),
    textEl(x + 19.5 * s, bodyTop + 16 * s, '112', 17 * s, ISO_COLORS.red, { fontWeight: 'bold' }),
    textEl(
      x + 52 * s,
      bodyTop + 8.4 * s,
      bilingual ? 'URGENȚE / EMERGENCIES' : 'URGENȚE',
      Math.max(MIN_FONT_MM, 3.9 * s),
      '#1d6fb8',
      { fontWeight: 'bold' }
    ),
    textEl(
      x + 52 * s,
      bodyTop + 14.2 * s,
      'Poliție · Ambulanță · Pompieri',
      Math.max(MIN_FONT_MM, 3.7 * s),
      '#1e293b'
    ),
    lineEl(
      x + 110 * s,
      bodyTop + 2.5 * s,
      x + 110 * s,
      bodyTop + barH - 2.5 * s,
      '#cbd5e1',
      0.35 * s
    ),
    textEl(
      right,
      bodyTop + 6 * s,
      truncateText(plan.meta.companyName, badgeW, 4.3 * s, true),
      4.3 * s,
      '#111827',
      { fontWeight: 'bold', anchor: 'end' }
    ),
    textEl(
      right,
      bodyTop + 11.6 * s,
      truncateText(level.replaceAll('—', '·'), badgeW, Math.max(MIN_FONT_MM, 3.8 * s), true),
      Math.max(MIN_FONT_MM, 3.8 * s),
      ISO_COLORS.green,
      { fontWeight: 'bold', anchor: 'end' }
    ),
    textEl(
      right,
      bodyTop + 17 * s,
      truncateText(workplace, badgeW, detailSize, false),
      detailSize,
      '#374151',
      { anchor: 'end' }
    )
  );

  const bottom = bodyBottom - (portrait ? sectionH + gap : 0);
  const footerH = approvalLine || colophonText ? 7 * s : 0;
  const mapY = bodyTop + barH + gap;
  elements.push(
    ...drawMapAndLegend(
      plan,
      activePin,
      rotationDeg,
      { x, y: mapY, w, h: bottom - footerH - mapY },
      s
    )
  );
  if (footerH) {
    const fs = MIN_FONT_MM;
    const y = bottom - 1.4 * s;
    if (approvalLine) {
      elements.push(
        textEl(
          x,
          y,
          truncateText(approvalLine, w - (colophonText ? 44 : 0), fs, false),
          fs,
          '#374151'
        )
      );
    }
    if (colophonText) {
      elements.push(textEl(x + w, y, colophonText, fs, '#4b5563', { anchor: 'end' }));
    }
  }
  return elements;
}
