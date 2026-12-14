import type { ComplianceCheckItem } from './checks';
import { buildPosterPages } from './poster';
import type {
  BuildPosterOptions,
  PosterClipRect,
  PosterElement,
  PosterPageDoc,
  PosterSignTag,
} from './poster-primitives';
import {
  type AffineMatrix as Matrix,
  applyPoint,
  decomposeMatrix,
  IDENTITY_MATRIX,
  matrixFromTransform,
  multiplyMatrix,
} from './poster-transform';
import {
  CAP_HEIGHT,
  MIN_LETTERING_MM,
  PLAN_SIGN_MIN_HEIGHT_MM,
  SIGN_FIELD_UNITS,
  SIGN_VIEWBOX_UNITS,
} from './print-size-rules';
import type { EvacuationPlanScene } from './schema';

// The pictures beside the written instructions are illustrations, not safety signs shown on the
// plan, so they stay untagged and outside the 7 mm rule; their legibility is a review matter.

export interface MeasuredSign {
  role: PosterSignTag['role'];
  id: string;
  fieldMm: number | null;
  grow: number;
  rotationDeg: number;
  field: PosterClipRect;
  clipped: boolean;
}

export interface PrintSizePageReport {
  paperFormat: PosterPageDoc['paperFormat'];
  postingPointId: string | null;
  postingPointLabel: string | null;
  rotationDeg: number;
  signs: MeasuredSign[];
  minCapitalMm: number | null;
  shortenedText: boolean;
  minMapFieldMm: number | null;
  minLegendFieldMm: number | null;
  maxMapGrow: number;
  undersizedMap: MeasuredSign[];
  undersizedLegend: MeasuredSign[];
  clippedMap: MeasuredSign[];
  clippedLegend: MeasuredSign[];
  overlappingMap: [string, string][];
}

const EPSILON_MM = 1e-6;
const CONTAINMENT_TOLERANCE_MM = 0.05;
const OVERLAP_TOLERANCE_MM = 0.3;
// Above this, enlarged signs cover noticeably more of the plan than the drawing intended.
const NOTICEABLE_GROW = 1.1;

function boundsOf(m: Matrix, rect: PosterClipRect): PosterClipRect {
  const xs: number[] = [];
  const ys: number[] = [];
  for (const [x, y] of [
    [rect.x, rect.y],
    [rect.x + rect.w, rect.y],
    [rect.x, rect.y + rect.h],
    [rect.x + rect.w, rect.y + rect.h],
  ] as const) {
    const point = applyPoint(m, x, y);
    xs.push(point.x);
    ys.push(point.y);
  }
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  return { x: minX, y: minY, w: Math.max(...xs) - minX, h: Math.max(...ys) - minY };
}

function contains(outer: PosterClipRect, inner: PosterClipRect): boolean {
  const t = CONTAINMENT_TOLERANCE_MM;
  return (
    inner.x >= outer.x - t &&
    inner.y >= outer.y - t &&
    inner.x + inner.w <= outer.x + outer.w + t &&
    inner.y + inner.h <= outer.y + outer.h + t
  );
}

function overlaps(a: PosterClipRect, b: PosterClipRect): boolean {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > OVERLAP_TOLERANCE_MM && h > OVERLAP_TOLERANCE_MM;
}

function measurePage(page: PosterPageDoc) {
  let minCapitalMm = Infinity;
  const signs: MeasuredSign[] = [];

  const walk = (elements: readonly PosterElement[], m: Matrix, clips: PosterClipRect[]) => {
    for (const el of elements) {
      if (el.type === 'text' && el.text.trim())
        minCapitalMm = Math.min(minCapitalMm, el.fontSizeMm * Math.hypot(m.a, m.b) * CAP_HEIGHT);
      if (el.type !== 'group') continue;
      const nextClips = el.clipRect ? [...clips, boundsOf(m, el.clipRect)] : clips;
      const next = multiplyMatrix(m, matrixFromTransform(el.transform));
      if (el.sign) {
        const units = el.sign.fieldUnits ?? SIGN_VIEWBOX_UNITS;
        const margin = (SIGN_VIEWBOX_UNITS - units) / 2;
        const width = Math.max(units, SIGN_FIELD_UNITS);
        const field = boundsOf(next, {
          x: (SIGN_VIEWBOX_UNITS - width) / 2,
          y: margin,
          w: width,
          h: units,
        });
        const container = el.sign.container ? boundsOf(m, el.sign.container) : null;
        const { scale, angleDeg } = decomposeMatrix(next);
        signs.push({
          role: el.sign.role,
          id: el.sign.id,
          fieldMm: el.sign.fieldUnits ? el.sign.fieldUnits * scale : null,
          grow: el.sign.grow ?? 1,
          rotationDeg: ((angleDeg % 360) + 360) % 360,
          field,
          clipped:
            nextClips.some((clip) => !contains(clip, field)) ||
            (container !== null && !contains(container, field)),
        });
      }
      walk(el.children, next, nextClips);
    }
  };
  walk(page.elements, IDENTITY_MATRIX, []);
  return { signs, minCapitalMm: Number.isFinite(minCapitalMm) ? minCapitalMm : null };
}

function minField(signs: readonly MeasuredSign[]): number | null {
  const sizes = signs.flatMap((s) => (s.fieldMm === null ? [] : [s.fieldMm]));
  return sizes.length > 0 ? Math.min(...sizes) : null;
}

export function evaluatePrintSizePage(page: PosterPageDoc): PrintSizePageReport {
  const { signs, minCapitalMm } = measurePage(page);
  const map = signs.filter((s) => s.role === 'map');
  const legend = signs.filter((s) => s.role === 'legend');
  const isUndersized = (s: MeasuredSign) =>
    s.fieldMm !== null && s.fieldMm < PLAN_SIGN_MIN_HEIGHT_MM - EPSILON_MM;
  const visibleMap = map.filter((s) => !s.clipped);
  const overlappingMap: [string, string][] = [];
  visibleMap.forEach((a, i) => {
    for (let j = i + 1; j < visibleMap.length; j++) {
      const b = visibleMap[j]!;
      if (overlaps(a.field, b.field)) overlappingMap.push([a.id, b.id]);
    }
  });
  return {
    paperFormat: page.paperFormat,
    postingPointId: page.postingPointId,
    postingPointLabel: page.postingPointLabel,
    rotationDeg: page.rotationDeg,
    signs,
    minCapitalMm,
    shortenedText: page.elements.some((el) => el.type === 'text' && el.text.endsWith('…')),
    minMapFieldMm: minField(map),
    minLegendFieldMm: minField(legend),
    maxMapGrow: Math.max(1, ...map.map((s) => s.grow)),
    undersizedMap: map.filter(isUndersized),
    undersizedLegend: legend.filter(isUndersized),
    clippedMap: map.filter((s) => s.clipped),
    clippedLegend: legend.filter((s) => s.clipped),
    overlappingMap,
  };
}

export function evaluatePrintSize(
  plan: EvacuationPlanScene,
  options?: BuildPosterOptions
): PrintSizePageReport[] {
  return buildPosterPages(plan, options).map(evaluatePrintSizePage);
}

const mm = (value: number) => value.toLocaleString('ro-RO', { maximumFractionDigits: 1 });
const belowMinimum = (value: number) =>
  (Math.floor(value * 100) / 100).toLocaleString('ro-RO', { maximumFractionDigits: 2 });

function posterNames(affected: readonly PrintSizePageReport[], total: number): string {
  if (total <= 1) return 'afiș';
  if (affected.length === total) return 'toate afișele';
  const names = affected.map((r) => `„${r.postingPointLabel ?? r.postingPointId ?? ''}”`);
  return names.length === 1 ? `afișul ${names[0]}` : `afișele ${names.join(', ')}`;
}

function undersizedSigns(affected: readonly PrintSizePageReport[], count: number): string {
  if (count > 1) return `${upTo(affected, count)} semne de pe schiță au`;
  return affected.length > 1 ? 'câte un semn de pe schiță are' : 'un semn de pe schiță are';
}

function upTo(affected: readonly PrintSizePageReport[], count: number): string {
  return affected.length > 1 ? `până la ${count}` : String(count);
}

function legendAdvice(report: PrintSizePageReport): string {
  return report.paperFormat === 'A3'
    ? 'Împarte planul pe zone.'
    : 'Alege A3 sau împarte planul pe zone.';
}

function worst<T>(reports: readonly PrintSizePageReport[], score: (r: PrintSizePageReport) => T) {
  return reports.reduce<PrintSizePageReport | null>(
    (best, r) => (best === null || score(r) > score(best) ? r : best),
    null
  );
}

function affectedBy(
  reports: readonly PrintSizePageReport[],
  count: (r: PrintSizePageReport) => number
) {
  const affected = reports.filter((r) => count(r) > 0);
  return { affected, worst: worst(affected, count) };
}

export function describePrintSize(reports: readonly PrintSizePageReport[]): ComplianceCheckItem[] {
  const checks: ComplianceCheckItem[] = [];
  const total = reports.length;
  const mapMins = reports.flatMap((r) => (r.minMapFieldMm === null ? [] : [r.minMapFieldMm]));

  if (mapMins.length > 0) {
    const undersized = affectedBy(reports, (r) => r.undersizedMap.length);
    const clipped = affectedBy(reports, (r) => r.clippedMap.length);
    const crowded = affectedBy(reports, (r) => r.overlappingMap.length);
    const grown = reports.filter((r) => r.maxMapGrow > NOTICEABLE_GROW);
    if (undersized.worst) {
      const smallest = Math.min(...undersized.affected.map((r) => r.minMapFieldMm ?? Infinity));
      checks.push({
        id: 'print_map_signs',
        level: 'warn',
        message: `Pe ${posterNames(undersized.affected, total)}, ${undersizedSigns(undersized.affected, undersized.worst.undersizedMap.length)} sub 7 mm la tipar (cel mai mic: ${belowMinimum(smallest)} mm). SR ISO 23601 cere cel puțin 7 mm.`,
      });
    } else {
      checks.push({
        id: 'print_map_signs',
        level: 'ok',
        message: `Semnele de pe schiță se tipăresc la cel puțin ${mm(Math.min(...mapMins))} mm (minimul cerut de SR ISO 23601 este 7 mm). Verifică și afișul tipărit.`,
      });
    }
    if (grown.length > 0) {
      checks.push({
        id: 'print_map_scale',
        level: 'warn',
        message: `Pe ${posterNames(grown, total)}, la scara planului semnele ar ieși sub 7 mm, așa că sunt mărite de până la ${mm(Math.max(...grown.map((r) => r.maxMapGrow)))} ori. Verifică dacă acoperă trasee, uși sau alte semne.`,
      });
    }
    if (crowded.worst) {
      const pairs = crowded.worst.overlappingMap.length;
      checks.push({
        id: 'print_map_overlap',
        level: 'warn',
        message: `Pe ${posterNames(crowded.affected, total)}, ${pairs === 1 && crowded.affected.length === 1 ? 'două semne se suprapun' : `${upTo(crowded.affected, pairs)} perechi de semne se suprapun`} la mărimea de tipar. Distanțează-le, alege un format mai mare sau împarte planul pe zone.`,
      });
    }
    if (clipped.worst) {
      const count = clipped.worst.clippedMap.length;
      checks.push({
        id: 'print_map_clipped',
        level: 'warn',
        message: `Pe ${posterNames(clipped.affected, total)}, ${upTo(clipped.affected, count)} ${count === 1 && clipped.affected.length === 1 ? 'semn iese' : 'semne ies'} din chenarul schiței. Verifică încadrarea schiței.`,
      });
    }
  }

  const legendReports = reports.filter((r) => r.minLegendFieldMm !== null);
  if (legendReports.length > 0) {
    const clipped = affectedBy(legendReports, (r) => r.clippedLegend.length);
    const undersized = affectedBy(legendReports, (r) => r.undersizedLegend.length);
    if (clipped.worst) {
      const rows = clipped.worst.clippedLegend.length;
      checks.push({
        id: 'print_legend',
        level: 'warn',
        message: `Pe ${posterNames(clipped.affected, total)}, ${upTo(clipped.affected, rows)} ${rows === 1 && clipped.affected.length === 1 ? 'rând din legendă nu încape' : 'rânduri din legendă nu încap'} în chenar. ${legendAdvice(clipped.worst)}`,
      });
    } else if (undersized.worst) {
      const smallest = Math.min(...undersized.affected.map((r) => r.minLegendFieldMm ?? Infinity));
      checks.push({
        id: 'print_legend',
        level: 'warn',
        message: `În legenda de pe ${posterNames(undersized.affected, total)}, simbolurile au doar ${belowMinimum(smallest)} mm, mai mici decât cei 7 mm ceruți pe schiță. ${legendAdvice(undersized.worst)}`,
      });
    } else {
      checks.push({
        id: 'print_legend',
        level: 'ok',
        message: 'Toate rândurile legendei încap, cu simboluri de cel puțin 7 mm.',
      });
    }
  }

  const small = reports.filter(
    (r) => r.minCapitalMm !== null && r.minCapitalMm < MIN_LETTERING_MM - EPSILON_MM
  );
  if (small.length)
    checks.push({
      id: 'print_letters',
      level: 'warn',
      message: `Pe ${posterNames(small, total)}, unele litere pot avea sub 2 mm în PDF. Verifică textul la dimensiunea de tipar.`,
    });
  const shortened = reports.filter((r) => r.shortenedText);
  if (shortened.length)
    checks.push({
      id: 'print_shortened',
      level: 'warn',
      message: `Pe ${posterNames(shortened, total)}, unele texte se termină cu „…”. Verifică dacă se văd toate informațiile importante înainte de tipărire.`,
    });
  return checks;
}

export function evaluatePrintSizeChecks(
  plan: EvacuationPlanScene,
  options?: BuildPosterOptions
): ComplianceCheckItem[] {
  try {
    return describePrintSize(evaluatePrintSize(plan, options));
  } catch (err) {
    return [
      {
        id: 'print_layout',
        level: 'error',
        message: `Afișul nu poate fi așezat în pagină: ${err instanceof Error ? err.message : String(err)}`,
      },
    ];
  }
}
