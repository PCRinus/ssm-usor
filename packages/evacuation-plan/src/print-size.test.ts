import { describe, expect, it } from 'vitest';

import { computeAutoLegend } from './checks';
import { getRoomLabelAnchor } from './floor-plan';
import { counterRotationForPoster, rotatePointAround } from './geometry';
import {
  estimateTextWidthMm,
  groupEl,
  placedIconGroup,
  type PosterClipRect,
  type PosterPageDoc,
} from './poster-primitives';
import {
  describePrintSize,
  evaluatePrintSize,
  evaluatePrintSizeChecks,
  evaluatePrintSizePage,
  type PrintSizePageReport,
} from './print-size';
import { PLAN_SIGN_MIN_HEIGHT_MM, signFieldUnits } from './print-size-rules';
import {
  evacuationDirections,
  evacuationInstructionStyles,
  evacuationPaperFormats,
  type EvacuationPlanScene,
  evacuationPosterLayouts,
  evacuationSymbolKinds,
} from './schema';
import { SYMBOL_BY_KIND } from './symbols';
import { createStarterPlan, type StarterTemplateId } from './templates';

const STARTERS: StarterTemplateId[] = ['birou_parter', 'pensiune_camera', 'cafenea_comercial'];
const icon = SYMBOL_BY_KIND.extinguisher.svgPrimitives;

function page(elements: PosterPageDoc['elements'], postingPointLabel?: string): PosterPageDoc {
  return {
    widthMm: 420,
    heightMm: 297,
    paperFormat: 'A3',
    postingPointId: postingPointLabel ?? null,
    postingPointLabel: postingPointLabel ?? null,
    rotationDeg: 0,
    elements,
  };
}

function withEverySymbol(plan: EvacuationPlanScene): EvacuationPlanScene {
  plan.rooms.push({
    id: 'refuge',
    x: 740,
    y: 320,
    w: 120,
    h: 160,
    label: 'Terasă',
    kind: 'terrace_refuge',
  });
  plan.symbols = evacuationSymbolKinds.map((kind, i) => ({
    id: `all-${i}`,
    kind,
    x: 120 + (i % 10) * 60,
    y: 90 + Math.floor(i / 10) * 110,
    label: i % 3 === 0 ? `S${i}` : undefined,
  }));
  return plan;
}

function* posterVariants() {
  for (const starter of [...STARTERS, 'every_symbol'] as const) {
    for (const layout of evacuationPosterLayouts) {
      for (const paperFormat of evacuationPaperFormats) {
        for (const bilingual of [true, false]) {
          for (const instructionStyle of evacuationInstructionStyles) {
            const plan =
              starter === 'every_symbol'
                ? withEverySymbol(createStarterPlan('birou_parter'))
                : createStarterPlan(starter);
            Object.assign(plan.meta, { layout, paperFormat, bilingual, instructionStyle });
            yield { name: `${starter} ${layout} ${paperFormat} ${bilingual}`, plan };
          }
        }
      }
    }
  }
}

describe('printed sign measurement', () => {
  it('uses the painted height of warning triangles instead of the full square', () => {
    for (const entry of Object.values(SYMBOL_BY_KIND).filter((s) => s.isoCode?.startsWith('W'))) {
      expect(signFieldUnits(entry.svgPrimitives)).toBeCloseTo(83.8, 1);
    }
    const plan = createStarterPlan('pensiune_camera');
    plan.symbols = [{ id: 'power', kind: 'electricity_warning', x: 580, y: 300 }];
    const [report] = evaluatePrintSize(plan, { colophonText: 'Realizat cu ssmusor.ro' });
    expect(report!.minMapFieldMm).toBeGreaterThanOrEqual(7 - 1e-6);
  });

  it('reads the safety field of each sign from its background shape', () => {
    expect(
      signFieldUnits([{ type: 'rect', x: 2, y: 2, width: 96, height: 96, fill: '#0a0' }])
    ).toBe(96);
    expect(
      signFieldUnits([
        { type: 'circle', cx: 50, cy: 50, r: 44, fill: '#fff', stroke: '#c00', strokeWidth: 8 },
      ])
    ).toBe(96);
    expect(
      signFieldUnits([
        {
          type: 'polygon',
          points: [
            [50, 8],
            [96, 88],
            [4, 88],
          ],
          fill: '#fc0',
          stroke: '#000',
          strokeWidth: 6,
        },
      ])
    ).toBe(86);
    expect(signFieldUnits([])).toBe(96);
  });

  it('measures the safety field, not the 100-unit box, through nested scale and rotation', () => {
    const justUnder = evaluatePrintSizePage(
      page([placedIconGroup(icon, 10, 10, 7.26, { role: 'map', id: 'small', fieldUnits: 96 })])
    );
    expect(justUnder.minMapFieldMm).toBeCloseTo(6.97, 2);
    expect(justUnder.undersizedMap.map((s) => s.id)).toEqual(['small']);

    const justOver = evaluatePrintSizePage(
      page([placedIconGroup(icon, 10, 10, 7.43, { role: 'map', id: 'room', fieldUnits: 96 })])
    );
    expect(justOver.minMapFieldMm).toBeCloseTo(7.13, 2);
    expect(justOver.undersizedMap).toHaveLength(0);

    const nested = evaluatePrintSizePage(
      page([
        groupEl(
          [
            groupEl(
              [placedIconGroup(icon, -13, -13, 26, { role: 'map', id: 'turned', fieldUnits: 85 })],
              { transform: { translateX: 40, translateY: 0, rotateDeg: 270 } }
            ),
          ],
          { transform: { translateX: 200, translateY: 150, rotateDeg: 90, scale: 0.3 } }
        ),
      ])
    );
    const turned = nested.signs[0]!;
    expect(turned.fieldMm).toBeCloseTo(26 * 0.3 * 0.85, 6);
    expect(turned.rotationDeg).toBeCloseTo(0, 6);
  });

  it('flags signs cut by a clip rectangle or spilling out of their legend frame', () => {
    const clip: PosterClipRect = { x: 0, y: 0, w: 50, h: 50 };
    const report = evaluatePrintSizePage(
      page([
        groupEl(
          [
            placedIconGroup(icon, 45, 10, 10, { role: 'map', id: 'edge' }),
            placedIconGroup(icon, 10, 10, 10, { role: 'map', id: 'inside' }),
          ],
          { clipRect: clip }
        ),
        placedIconGroup(icon, 60, 95, 10, {
          role: 'legend',
          id: 'symbol:no_lift',
          container: { x: 55, y: 60, w: 40, h: 40 },
        }),
      ])
    );
    expect(report.clippedMap.map((s) => s.id)).toEqual(['edge']);
    expect(report.clippedLegend.map((s) => s.id)).toEqual(['symbol:no_lift']);
  });
});

describe('printed sign sizes on every poster', () => {
  it('prints every map sign upright at the 7 mm minimum or larger, for every layout, size and facing', () => {
    for (const starter of STARTERS) {
      for (const layout of evacuationPosterLayouts) {
        for (const paperFormat of evacuationPaperFormats) {
          for (const facing of evacuationDirections) {
            const plan = createStarterPlan(starter);
            Object.assign(plan.meta, { layout, paperFormat });
            plan.postingPoints = [{ ...plan.postingPoints[0]!, facing }];
            const [report] = evaluatePrintSize(plan);
            const map = report!.signs.filter((s) => s.role === 'map');
            expect(map).toHaveLength(plan.symbols.length);
            for (const sign of map) {
              expect(sign.fieldMm, `${starter} ${layout} ${paperFormat} ${facing}`).toBeGreaterThan(
                PLAN_SIGN_MIN_HEIGHT_MM - 1e-6
              );
              expect(Math.min(sign.rotationDeg, 360 - sign.rotationDeg)).toBeLessThan(1e-6);
              expect(sign.clipped).toBe(false);
            }
          }
        }
      }
    }
  });

  it('keeps every legend row, including the lift prohibition, inside its frame', () => {
    for (const { name, plan } of posterVariants()) {
      if (plan.meta.layout === 'pvc_insert') continue;
      const expected = computeAutoLegend(plan).map((e) => e.id);
      for (const report of evaluatePrintSize(plan)) {
        const legend = report.signs.filter((s) => s.role === 'legend');
        expect(
          legend.map((s) => s.id),
          name
        ).toEqual(expected);
        expect(
          report.clippedLegend.map((s) => s.id),
          name
        ).toEqual([]);
      }
    }
  });

  it('fits a full-height dry riser plate beside square signs without stretching the whole legend', () => {
    const plan = createStarterPlan('birou_parter');
    plan.symbols.push({ kind: 'dry_riser', id: 'riser', x: 440, y: 506 });
    for (const layout of ['romanian_3col', 'iso_23601'] as const) {
      plan.meta.layout = layout;
      for (const facing of evacuationDirections) {
        plan.postingPoints[0]!.facing = facing;
        const [report] = evaluatePrintSize(plan);
        const plate = report!.signs.find((s) => s.id === 'riser')!;
        expect(plate.fieldMm).toBeGreaterThanOrEqual(7 - 1e-6);
        expect(plate.field.w).toBeGreaterThan(plate.field.h * 2);
        expect(plate.clipped).toBe(false);
        const key = report!.signs.find((s) => s.id === 'symbol:dry_riser')!;
        const extinguisher = report!.signs.find((s) => s.id === 'symbol:extinguisher')!;
        expect(key.field.w).toBeGreaterThan(extinguisher.field.w);
        expect(key.clipped).toBe(false);
      }
    }
  });

  it.each(STARTERS)('fits the wide inlet in Romanian A4 landscape legends for %s', (starter) => {
    const plan = createStarterPlan(starter);
    plan.meta.layout = 'romanian_3col';
    plan.meta.paperFormat = 'A4_landscape';
    plan.meta.bilingual = false;
    plan.symbols.push({ kind: 'dry_riser', id: 'inlet', x: 40, y: 300 });
    for (const facing of evacuationDirections) {
      plan.postingPoints[0]!.facing = facing;
      const [report] = evaluatePrintSize(plan, { maxPostingPoints: 1 });
      const inlet = report!.signs.find((s) => s.id === 'symbol:dry_riser')!;
      expect(inlet.fieldMm, String(facing)).toBeGreaterThanOrEqual(PLAN_SIGN_MIN_HEIGHT_MM - 1e-6);
      expect(report!.undersizedLegend).toEqual([]);
      expect(report!.clippedLegend).toEqual([]);
    }
  });

  it.each([false, true])(
    'keeps the other signs at full height in a dense inlet legend (bilingual %s)',
    (bilingual) => {
      const plan = createStarterPlan('birou_parter');
      plan.meta.layout = 'romanian_3col';
      plan.meta.paperFormat = 'A4_landscape';
      plan.meta.bilingual = bilingual;
      plan.postingPoints[0]!.facing = 90;
      plan.symbols.push({ kind: 'dry_riser', id: 'dry', x: 40, y: 300 });
      const additions = [
        'extinguisher_wheeled',
        'sand_box',
        'fire_post',
        'fire_blanket',
        'equipment_other',
        'alarm_panel',
        'hydrant_interior',
      ] as const;
      additions.forEach((kind, i) =>
        plan.symbols.push({ kind, id: kind, x: 220 + i * 70, y: 100 })
      );
      const [report] = evaluatePrintSize(plan, { maxPostingPoints: 1 });
      const small = report!.undersizedLegend.map((s) => s.id);
      expect(report!.signs.filter((s) => s.role === 'legend')).toHaveLength(21);
      if (bilingual) expect(small.filter((id) => id !== 'symbol:dry_riser')).toEqual([]);
      else expect(small).toEqual([]);
      expect(report!.clippedLegend).toEqual([]);
    }
  );

  it.each([
    ['cafenea_comercial', 'A4_landscape', 0, 5, false],
    ['birou_parter', 'A4', 0, 7, true],
    ['birou_parter', 'A4', 90, 17, false],
  ] as const)(
    'keeps square signs full size in a bilingual %s %s legend at %i°',
    (starter, paperFormat, facing, count, reverse) => {
      const plan = createStarterPlan(starter);
      Object.assign(plan.meta, { layout: 'romanian_3col', paperFormat, bilingual: true });
      plan.postingPoints[0]!.facing = facing;
      plan.symbols.push({ kind: 'dry_riser', id: 'dry', x: 440, y: 300 });
      const unused = evacuationSymbolKinds.filter(
        (kind) => kind !== 'no_lift' && !plan.symbols.some((s) => s.kind === kind)
      );
      if (reverse) unused.reverse();
      unused.slice(0, count).forEach((kind, i) =>
        plan.symbols.push({
          kind,
          id: kind,
          x: 130 + (i % 9) * 62,
          y: 100 + Math.floor(i / 9) * 76,
        })
      );
      const [report] = evaluatePrintSize(plan, {
        maxPostingPoints: 1,
        colophonText: 'Realizat cu ssmusor.ro',
      });
      expect(report!.undersizedLegend.map((s) => s.id)).toEqual([]);
      expect(report!.clippedLegend).toEqual([]);
      expect(
        report!.signs.find((s) => s.id === 'symbol:dry_riser')!.fieldMm
      ).toBeGreaterThanOrEqual(PLAN_SIGN_MIN_HEIGHT_MM - 1e-6);
    }
  );

  it('shows the P020 legend row on the ISO A3 office poster at full sign size', () => {
    const plan = createStarterPlan('birou_parter');
    plan.meta.layout = 'iso_23601';
    const [report] = evaluatePrintSize(plan);
    const noLift = report!.signs.find((s) => s.id === 'symbol:no_lift');
    expect(noLift?.clipped).toBe(false);
    expect(noLift!.fieldMm).toBeGreaterThan(PLAN_SIGN_MIN_HEIGHT_MM - 1e-6);
  });

  it('measures only map and legend signs, leaving instruction illustrations out of the rule', () => {
    const plan = createStarterPlan('birou_parter');
    const [report] = evaluatePrintSize(plan);
    expect(report!.signs).toHaveLength(plan.symbols.length + computeAutoLegend(plan).length);
  });
});

describe('print-size checks shown in the editor', () => {
  it('fits signs and full-height lettering on every starter in its own format', () => {
    for (const id of STARTERS) {
      const plan = createStarterPlan(id);
      for (const colophonText of [null, 'Realizat cu ssmusor.ro']) {
        const reports = evaluatePrintSize(plan, { colophonText });
        for (const report of reports) expect(report.minCapitalMm, id).toBeGreaterThanOrEqual(2);
        const checks = describePrintSize(reports);
        expect(checks.map((c) => c.id)).toEqual(['print_map_signs', 'print_legend']);
        expect(
          checks.every((c) => c.level === 'ok'),
          id
        ).toBe(true);
        expect(checks.map((c) => c.message).join(' ')).not.toMatch(/conform|certific/i);
      }
    }
  });

  it('checks the printed capital height instead of treating the nominal font size as lettering height', () => {
    const report = evaluatePrintSizePage(
      page([{ type: 'text', x: 10, y: 15, text: 'A', fill: '#111827', fontSizeMm: 2.5 }])
    );
    expect(report.minCapitalMm).toBeCloseTo(1.72, 2);
    expect(describePrintSize([report])).toContainEqual(
      expect.objectContaining({ id: 'print_letters', level: 'warn' })
    );
  });

  it('keeps full-size signs on compact Romanian office legends', () => {
    const plan = createStarterPlan('birou_parter');
    for (const paperFormat of ['A4', 'A4_landscape'] as const) {
      plan.meta.paperFormat = paperFormat;
      for (const report of evaluatePrintSize(plan)) {
        expect(report.minLegendFieldMm).toBeGreaterThanOrEqual(PLAN_SIGN_MIN_HEIGHT_MM - 1e-6);
      }
    }
  });

  it('uses spare row height for signs on bilingual ISO landscape legends', () => {
    for (const [id, minHeight] of [
      ['pensiune_camera', 6.5],
      ['cafenea_comercial', 5.9],
    ] as const) {
      const plan = createStarterPlan(id);
      Object.assign(plan.meta, {
        layout: 'iso_23601',
        paperFormat: 'A4_landscape',
        bilingual: true,
        instructionStyle: 'detailed',
      });
      const [report] = evaluatePrintSize(plan);
      expect(report!.minLegendFieldMm).toBeGreaterThan(minHeight);
      expect(report!.minCapitalMm).toBeGreaterThan(1.43);
    }
  });

  it('does not round a warning up to the required size', () => {
    const report = evaluatePrintSizePage(
      page([
        placedIconGroup(icon, 10, 10, 6.99, {
          role: 'legend',
          id: 'symbol:extinguisher',
          fieldUnits: 100,
        }),
      ])
    );
    expect(describePrintSize([report]).find((c) => c.id === 'print_legend')?.message).toContain(
      '6,99 mm'
    );
  });

  it('flags a shortened approval line even at full capital height', () => {
    const report = evaluatePrintSizePage(
      page([
        { type: 'text', x: 10, y: 15, text: 'Aprobat de Maria…', fontSizeMm: 3, fill: '#000000' },
      ])
    );
    expect(describePrintSize([report])).toContainEqual(
      expect.objectContaining({ id: 'print_shortened', level: 'warn' })
    );
  });

  it('warns about a legend too dense for A4 landscape instead of reporting it as passing', () => {
    const plan = createStarterPlan('birou_parter');
    Object.assign(plan.meta, { layout: 'iso_23601', paperFormat: 'A4_landscape' });
    const legend = evaluatePrintSizeChecks(plan).find((c) => c.id === 'print_legend');
    expect(legend?.level).toBe('warn');
    expect(legend?.message).toMatch(/mm/);
  });

  it('names every poster a warning applies to', () => {
    const small = (label: string) =>
      evaluatePrintSizePage(
        page(
          [placedIconGroup(icon, 10, 10, 6, { role: 'map', id: 'small', fieldUnits: 96 })],
          label
        )
      );
    const fine = evaluatePrintSizePage(
      page([placedIconGroup(icon, 10, 10, 9, { role: 'map', id: 'fine', fieldUnits: 96 })], 'Hol')
    );
    const signs = (reports: PrintSizePageReport[]) =>
      describePrintSize(reports).find((c) => c.id === 'print_map_signs')?.message;

    expect(signs([small('Recepție'), small('Hol')])).toMatch(/^Pe toate afișele,/);
    expect(signs([small('Recepție'), small('Bar'), fine])).toMatch(
      /^Pe afișele „Recepție”, „Bar”, câte un semn de pe schiță are sub 7 mm/
    );
    expect(signs([small('Recepție'), fine])).toMatch(
      /^Pe afișul „Recepție”, un semn de pe schiță are sub 7 mm/
    );
    expect(signs([small('Recepție')])).toMatch(/^Pe afiș,/);
  });

  it('reports no legend check for a layout that prints no legend', () => {
    const plan = createStarterPlan('birou_parter');
    plan.meta.layout = 'pvc_insert';
    const ids = evaluatePrintSizeChecks(plan).map((c) => c.id);
    expect(ids).toContain('print_map_signs');
    expect(ids).not.toContain('print_legend');
  });

  it('warns when the plan scale forces map signs to be enlarged noticeably', () => {
    const plan = createStarterPlan('birou_parter');
    plan.meta.paperFormat = 'A4';
    const checks = evaluatePrintSizeChecks(plan);
    expect(checks.find((c) => c.id === 'print_map_signs')?.level).toBe('ok');
    const scale = checks.find((c) => c.id === 'print_map_scale');
    expect(scale?.level).toBe('warn');
    expect(scale?.message).toMatch(/^Pe toate afișele,/);
  });

  it('warns when signs enlarged to 7 mm collide on a small-scale map', () => {
    const plan = createStarterPlan('birou_parter');
    plan.meta.paperFormat = 'A4';
    plan.symbols = Array.from({ length: 6 }, (_, i) => ({
      id: `crowd-${i}`,
      kind: 'extinguisher' as const,
      x: 300 + i * 20,
      y: 270,
    }));
    plan.rooms.push({ id: 'far', x: 2400, y: 1600, w: 100, h: 100, label: '', kind: 'office' });
    const checks = evaluatePrintSizeChecks(plan);
    expect(checks.find((c) => c.id === 'print_map_signs')?.level).toBe('ok');
    expect(checks.find((c) => c.id === 'print_map_overlap')?.level).toBe('warn');
  });
});

interface Box {
  what: string;
  owner: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

function turnedBox(
  what: string,
  owner: string,
  cx: number,
  cy: number,
  local: PosterClipRect,
  deg: number
): Box {
  const corners = [
    [local.x, local.y],
    [local.x + local.w, local.y],
    [local.x, local.y + local.h],
    [local.x + local.w, local.y + local.h],
  ].map(([x, y]) => rotatePointAround({ x: cx + x!, y: cy + y! }, { x: cx, y: cy }, deg));
  const xs = corners.map((p) => p.x);
  const ys = corners.map((p) => p.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { what, owner, x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

function boxesTouch(a: Box, b: Box) {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

function routeBoxes(plan: EvacuationPlanScene): Box[] {
  return plan.routes.flatMap((rt) =>
    rt.points.slice(1).map((b, i) => {
      const a = rt.points[i]!;
      const half = rt.kind === 'primary' ? 3.75 : 2.9;
      return {
        what: `route ${rt.id}`,
        owner: rt.id,
        x: Math.min(a.x, b.x) - half,
        y: Math.min(a.y, b.y) - half,
        w: Math.abs(b.x - a.x) + half * 2,
        h: Math.abs(b.y - a.y) + half * 2,
      };
    })
  );
}

function sceneMarks(plan: EvacuationPlanScene, facing: (typeof evacuationDirections)[number]) {
  const turn = counterRotationForPoster((360 - facing) % 360);
  const signs = plan.symbols.flatMap((s) => {
    const out = [turnedBox(`sign ${s.id}`, s.id, s.x, s.y, { x: -13, y: -13, w: 26, h: 26 }, turn)];
    if (s.label?.trim()) {
      const w = Math.max(36, s.label.trim().length * 6.2 + 10);
      out.push(
        turnedBox(`badge ${s.id}`, s.id, s.x, s.y, { x: -w / 2, y: 14.5, w, h: 13.5 }, turn)
      );
    }
    return out;
  });
  const labels = plan.rooms
    .filter((r) => r.label.trim())
    .map((r) => {
      const at = getRoomLabelAnchor(r);
      const w = Math.max(28, estimateTextWidthMm(r.label.trim(), 12.5, true) + 12);
      return turnedBox(`label ${r.id}`, r.id, at.x, at.y, { x: -w / 2, y: -9, w, h: 18 }, turn);
    });
  const pins = plan.postingPoints.flatMap((p) => [
    turnedBox(`pin ${p.id}`, p.id, p.x, p.y, { x: -13.5, y: -13.5, w: 27, h: 27 }, turn),
    turnedBox(`pin badge ${p.id}`, p.id, p.x, p.y, { x: -42, y: 15, w: 84, h: 16 }, turn),
  ]);
  const ratings = plan.openings
    .filter((o) => o.kind === 'fire_rated' && o.width >= 44)
    .map((o) => {
      const y = (o.flipSwing ? -1 : 1) * o.width * 0.42;
      const local = { x: -o.width * 0.08 - 5, y: y - 4, w: 10, h: 8 };
      return turnedBox(`fire rating ${o.id}`, o.id, o.x, o.y, local, o.angle);
    });
  return { signs, labels, pins, ratings, routes: routeBoxes(plan) };
}

describe('starter plans', () => {
  it('route every escape path through an opening, never through a wall', () => {
    for (const starter of STARTERS) {
      const plan = createStarterPlan(starter);
      for (const rt of plan.routes) {
        rt.points.slice(1).forEach((b, i) => {
          const a = rt.points[i]!;
          for (const r of plan.rooms) {
            const edges = [
              { horizontal: true, at: r.y, from: r.x, to: r.x + r.w },
              { horizontal: true, at: r.y + r.h, from: r.x, to: r.x + r.w },
              { horizontal: false, at: r.x, from: r.y, to: r.y + r.h },
              { horizontal: false, at: r.x + r.w, from: r.y, to: r.y + r.h },
            ];
            for (const e of edges) {
              const crossing = e.horizontal
                ? a.x === b.x && Math.min(a.y, b.y) < e.at && Math.max(a.y, b.y) > e.at
                  ? { x: a.x, y: e.at, along: a.x }
                  : null
                : a.y === b.y && Math.min(a.x, b.x) < e.at && Math.max(a.x, b.x) > e.at
                  ? { x: e.at, y: a.y, along: a.y }
                  : null;
              if (!crossing || crossing.along <= e.from || crossing.along >= e.to) continue;
              const door = plan.openings.find(
                (o) =>
                  o.kind !== 'window' &&
                  Math.hypot(o.x - crossing.x, o.y - crossing.y) < o.width / 2 - 3
              );
              expect(
                door,
                `${starter} ${rt.id} crosses ${r.label} at ${crossing.x},${crossing.y}`
              ).toBeDefined();
            }
          }
        });
      }
    }
  });

  it('keep signs, badges, room labels, door ratings and posting points off routes and off each other on each printed poster', () => {
    for (const starter of STARTERS) {
      for (const pin of createStarterPlan(starter).postingPoints.flatMap((p) =>
        evacuationDirections.map((facing) => ({ ...p, facing }))
      )) {
        const plan = createStarterPlan(starter);
        plan.postingPoints = [pin];
        const { signs, labels, pins, ratings, routes } = sceneMarks(plan, pin.facing);
        const pinBadges = pins.filter((p) => p.what.startsWith('pin badge'));
        const pairs: [Box[], Box[]][] = [
          [signs, signs],
          [signs, routes],
          [signs, labels],
          [signs, pins],
          [labels, routes],
          [labels, pins],
          [pinBadges, routes],
          [ratings, routes],
          [ratings, labels],
          [ratings, signs],
        ];
        const clashes: string[] = [];
        for (const [left, right] of pairs) {
          left.forEach((a, i) => {
            right.forEach((b, j) => {
              if ((left === right && j <= i) || a.owner === b.owner) return;
              if (boxesTouch(a, b)) clashes.push(`${a.what} × ${b.what}`);
            });
          });
        }
        expect(clashes, `${starter} ${pin.id} ${pin.facing}`).toEqual([]);
      }
    }
  });
});
