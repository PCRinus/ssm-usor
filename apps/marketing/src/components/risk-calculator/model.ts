import {
  componentShares,
  evaluationGlobalRiskLevel,
  type GravityClass,
  isOverAcceptableLimit,
  isUnacceptableRiskLevel,
  type ProbabilityClass,
  probabilityFrequency,
  type RiskLevel,
  riskLevel,
  sheetComponents,
  type WorkSystemComponent,
  workSystemComponentLabels,
  workSystemComponents,
} from '@ssm-usor/contracts/risk-levels';

export interface CalculatorFactor {
  id: string;
  component: WorkSystemComponent;
  description: string;
  gravityClass: GravityClass;
  probabilityClass: ProbabilityClass;
}

export interface CalculatorState {
  jobPosition: string;
  factors: CalculatorFactor[];
}

export interface UnacceptableFactorItem {
  index: number;
  code: string;
  factor: CalculatorFactor;
  level: RiskLevel;
}

export interface ComponentBreakdownItem {
  component: WorkSystemComponent;
  label: string;
  count: number;
  share: number;
}

export interface RiskSummary {
  totalCount: number;
  globalLevel: number | null;
  isOverLimit: boolean;
  levels: RiskLevel[];
  unacceptable: UnacceptableFactorItem[];
  componentBreakdown: ComponentBreakdownItem[];
}

export const orderedComponents = sheetComponents;

export const shortGravityLabels = {
  1: 'Minore reversibile',
  2: 'ITM 3-45 zile',
  3: 'ITM 45-180 zile',
  4: 'Invaliditate gr. III',
  5: 'Invaliditate gr. II',
  6: 'Invaliditate gr. I',
  7: 'Deces',
} as const satisfies Record<GravityClass, string>;

export function shortGravityLabel(gravityClass: GravityClass): string {
  return shortGravityLabels[gravityClass];
}

export function shortProbabilityLabel(probabilityClass: ProbabilityClass): string {
  return probabilityFrequency(probabilityClass).label;
}

export function gridCellFactorCodes(factors: readonly CalculatorFactor[]): Map<string, string[]> {
  const map = new Map<string, string[]>();
  factors.forEach((factor, index) => {
    const key = `${factor.gravityClass}-${factor.probabilityClass}`;
    const list = map.get(key);
    const code = factorCode(index);
    if (list) list.push(code);
    else map.set(key, [code]);
  });
  return map;
}

export const defaultDemoJobPosition = 'Electrician întreținere';

const demoFactorSeeds: ReadonlyArray<Omit<CalculatorFactor, 'id'>> = [
  {
    component: 'means_of_production',
    description:
      'Atingere directă a părților aflate sub tensiune la intervenții în tablouri electrice',
    gravityClass: 7,
    probabilityClass: 2,
  },
  {
    component: 'means_of_production',
    description:
      'Proiectare de particule sau arc electric la conectarea și deconectarea circuitelor',
    gravityClass: 5,
    probabilityClass: 2,
  },
  {
    component: 'means_of_production',
    description: 'Lovire sau tăiere la manipularea sculelor manuale și a echipamentelor portabile',
    gravityClass: 2,
    probabilityClass: 4,
  },
  {
    component: 'work_environment',
    description: 'Iluminat insuficient în spații tehnice, subsoluri sau camere de distribuție',
    gravityClass: 2,
    probabilityClass: 5,
  },
  {
    component: 'work_environment',
    description: 'Curenți de aer și variații de temperatură la intervenții în exterior',
    gravityClass: 1,
    probabilityClass: 5,
  },
  {
    component: 'work_task',
    description: 'Poziții de lucru forțate sau lucru pe scară la intervenții la înălțime',
    gravityClass: 3,
    probabilityClass: 4,
  },
  {
    component: 'executant',
    description: 'Neutilizarea echipamentului electroizolant (mănuși, covor, scule izolate)',
    gravityClass: 7,
    probabilityClass: 1,
  },
  {
    component: 'executant',
    description:
      'Efectuarea de manevre fără verificarea lipsei tensiunii și fără blocarea separatorului',
    gravityClass: 7,
    probabilityClass: 2,
  },
];

let nextFactorCounter = 1;

export function createFactorId(): string {
  nextFactorCounter += 1;
  return `f-${Date.now().toString(36)}-${nextFactorCounter.toString(36)}`;
}

export function createDemoState(): CalculatorState {
  return {
    jobPosition: defaultDemoJobPosition,
    factors: demoFactorSeeds.map((seed, index) => ({
      ...seed,
      id: `demo-${index + 1}`,
    })),
  };
}

export function isStarterExampleState(
  state: Pick<CalculatorState, 'jobPosition' | 'factors'>
): boolean {
  if (state.jobPosition.trim() !== defaultDemoJobPosition) return false;
  if (state.factors.length !== demoFactorSeeds.length) return false;
  return state.factors.every((factor, index) => {
    const seed = demoFactorSeeds[index]!;
    return (
      factor.component === seed.component &&
      factor.description.trim() === seed.description &&
      factor.gravityClass === seed.gravityClass &&
      factor.probabilityClass === seed.probabilityClass
    );
  });
}

export function createEmptyFactor(
  component: WorkSystemComponent = 'means_of_production'
): CalculatorFactor {
  return {
    id: createFactorId(),
    component,
    description: '',
    gravityClass: 2,
    probabilityClass: 3,
  };
}

export function factorCode(index: number): string {
  return `F${index + 1}`;
}

export function moveFactor(
  factors: readonly CalculatorFactor[],
  fromIndex: number,
  toIndex: number
): CalculatorFactor[] {
  if (
    !Number.isInteger(fromIndex) ||
    !Number.isInteger(toIndex) ||
    fromIndex < 0 ||
    fromIndex >= factors.length ||
    toIndex < 0 ||
    toIndex >= factors.length ||
    fromIndex === toIndex
  ) {
    return [...factors];
  }
  const next = [...factors];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved!);
  return next;
}

export function formatRomanianDecimal(value: number): string {
  return value.toFixed(2).replace('.', ',');
}

export function formatRomanianPercent(value: number): string {
  return `${formatRomanianDecimal(value)}%`;
}

export function factorCountLabel(count: number): string {
  if (count === 1) return '1 factor';
  const mod100 = Math.abs(count) % 100;
  if (count !== 0 && (mod100 === 0 || mod100 >= 20)) return `${count} de factori`;
  return `${count} factori`;
}

export function computeSummary(factors: readonly CalculatorFactor[]): RiskSummary {
  const levels = factors.map((factor) => riskLevel(factor.gravityClass, factor.probabilityClass));
  const globalLevel = evaluationGlobalRiskLevel(factors);
  const shares = componentShares(factors);

  const counts = Object.fromEntries(workSystemComponents.map((c) => [c, 0])) as Record<
    WorkSystemComponent,
    number
  >;
  for (const factor of factors) {
    counts[factor.component] += 1;
  }

  const unacceptable: UnacceptableFactorItem[] = factors
    .map((factor, index) => ({
      index,
      code: factorCode(index),
      factor,
      level: levels[index]!,
    }))
    .filter((item) => isUnacceptableRiskLevel(item.level))
    .sort((a, b) => b.level - a.level || a.index - b.index);

  const componentBreakdown: ComponentBreakdownItem[] = orderedComponents.map((component) => ({
    component,
    label: workSystemComponentLabels[component],
    count: counts[component],
    share: shares[component],
  }));

  return {
    totalCount: factors.length,
    globalLevel,
    isOverLimit: isOverAcceptableLimit(globalLevel),
    levels,
    unacceptable,
    componentBreakdown,
  };
}

const validComponents = new Set<string>(workSystemComponents);

const maxStoredFactors = 200;

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return fallback;
    return Math.min(max, Math.max(min, Math.round(value)));
  }
  if (typeof value === 'string' && value.trim().length > 0) {
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) return fallback;
    return Math.min(max, Math.max(min, Math.round(parsed)));
  }
  return fallback;
}

export function normalizeStoredState(raw: unknown): CalculatorState | null {
  if (!raw || typeof raw !== 'object') return null;
  const candidate = raw as Record<string, unknown>;
  if (!Array.isArray(candidate.factors)) return null;

  const seenIds = new Set<string>();
  const factors: CalculatorFactor[] = [];
  for (const item of candidate.factors) {
    if (factors.length >= maxStoredFactors) break;
    if (!item || typeof item !== 'object') continue;
    const entry = item as Record<string, unknown>;
    const component =
      typeof entry.component === 'string' && validComponents.has(entry.component)
        ? (entry.component as WorkSystemComponent)
        : 'means_of_production';
    const description =
      typeof entry.description === 'string' ? entry.description.slice(0, 500) : '';
    const gravityClass = clampInt(entry.gravityClass, 1, 7, 2) as GravityClass;
    const probabilityClass = clampInt(entry.probabilityClass, 1, 6, 3) as ProbabilityClass;
    const candidateId =
      typeof entry.id === 'string' && entry.id.trim().length > 0 ? entry.id.trim() : '';
    const id = candidateId && !seenIds.has(candidateId) ? candidateId : createFactorId();
    seenIds.add(id);
    factors.push({ id, component, description, gravityClass, probabilityClass });
  }

  return {
    jobPosition:
      typeof candidate.jobPosition === 'string' ? candidate.jobPosition.slice(0, 160) : '',
    factors,
  };
}
