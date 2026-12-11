// The figures of the I.N.C.D.P.M. method, as the risk assessment's chapter on the method
// states them (ADR 015).

export const workSystemComponents = [
  'executant',
  'work_task',
  'means_of_production',
  'work_environment',
] as const;

export type WorkSystemComponent = (typeof workSystemComponents)[number];

// The order of the provider's evaluation sheet, which the documents print and the app shows;
// `workSystemComponents` follows the method's chapter order instead.
export const sheetComponents = [
  'means_of_production',
  'work_environment',
  'executant',
  'work_task',
] as const satisfies readonly WorkSystemComponent[];

export const workSystemComponentLabels = {
  means_of_production: 'Mijloace de producție',
  work_environment: 'Mediul de muncă',
  work_task: 'Sarcina de muncă',
  executant: 'Executant',
} as const satisfies Record<WorkSystemComponent, string>;

export const gravityClasses = [1, 2, 3, 4, 5, 6, 7] as const;
export const probabilityClasses = [1, 2, 3, 4, 5, 6] as const;

export type GravityClass = (typeof gravityClasses)[number];
export type ProbabilityClass = (typeof probabilityClasses)[number];
export type RiskLevel = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export interface ClassedRiskFactor {
  gravityClass: number;
  probabilityClass: number;
}

/** Rows by gravity class 1–7, columns by probability class 1–6. */
export const riskLevelGrid = [
  [1, 1, 1, 1, 1, 1],
  [1, 2, 2, 2, 3, 3],
  [2, 2, 3, 3, 4, 4],
  [2, 3, 4, 4, 5, 5],
  [3, 4, 4, 5, 5, 6],
  [3, 4, 5, 6, 6, 7],
  [3, 4, 5, 6, 7, 7],
] as const satisfies readonly (readonly RiskLevel[])[];

export const maxAcceptableRiskLevel = 3;

export const maxAcceptableGlobalRiskLevel = 3.5;

export const gravityConsequences = {
  1: 'Minore reversibile',
  2: 'ITM 3–45 zile',
  3: 'ITM 45–180 zile',
  4: 'Invaliditate gradul III',
  5: 'Invaliditate gradul II',
  6: 'Invaliditate gradul I',
  7: 'Deces',
} as const satisfies Record<GravityClass, string>;

/** The probability classes as annex 3 of the method words them, with the period each stands for. */
export const probabilityFrequencies = {
  1: { label: 'Extrem de rare', period: 'o dată la peste 10 ani' },
  2: { label: 'Foarte rare', period: 'o dată la 5–10 ani' },
  3: { label: 'Rare', period: 'o dată la 2–5 ani' },
  4: { label: 'Puțin frecvente', period: 'o dată la 1–2 ani' },
  5: { label: 'Frecvente', period: 'o dată la 1 lună – 1 an' },
  6: { label: 'Foarte frecvente', period: 'mai des de o dată pe lună' },
} as const satisfies Record<ProbabilityClass, { label: string; period: string }>;

function isClass(value: number, max: number) {
  return Number.isInteger(value) && value >= 1 && value <= max;
}

export function riskLevel(gravityClass: number, probabilityClass: number): RiskLevel {
  if (!isClass(gravityClass, 7) || !isClass(probabilityClass, 6)) {
    throw new RangeError(
      `No risk level for gravity ${gravityClass}, probability ${probabilityClass}.`
    );
  }
  return riskLevelGrid[gravityClass - 1]![probabilityClass - 1]!;
}

export function gravityConsequence(gravityClass: number): string {
  if (!isClass(gravityClass, 7)) throw new RangeError(`No gravity class ${gravityClass}.`);
  return gravityConsequences[gravityClass as GravityClass];
}

export function probabilityFrequency(probabilityClass: number): {
  label: string;
  period: string;
} {
  if (!isClass(probabilityClass, 6)) {
    throw new RangeError(`No probability class ${probabilityClass}.`);
  }
  return probabilityFrequencies[probabilityClass as ProbabilityClass];
}

export function isUnacceptableRiskLevel(level: number): boolean {
  return level > maxAcceptableRiskLevel;
}

/** Σ R² / Σ R to two decimals: each level weighted by itself. Null without levels. */
export function globalRiskLevel(levels: readonly number[]): number | null {
  if (levels.length === 0) return null;
  let sum = 0;
  let sumOfSquares = 0;
  for (const level of levels) {
    sum += level;
    sumOfSquares += level * level;
  }
  // Scaled before dividing, so a mean that ends in a half hundredth rounds up exactly.
  return Math.round((sumOfSquares * 100) / sum) / 100;
}

export function evaluationGlobalRiskLevel(factors: readonly ClassedRiskFactor[]): number | null {
  return globalRiskLevel(factors.map((f) => riskLevel(f.gravityClass, f.probabilityClass)));
}

export function riskLevelTotals(factors: readonly ClassedRiskFactor[]): {
  globalRiskLevel: number | null;
  unacceptableFactorCount: number;
} {
  const levels = factors.map((f) => riskLevel(f.gravityClass, f.probabilityClass));
  return {
    globalRiskLevel: globalRiskLevel(levels),
    unacceptableFactorCount: levels.filter(isUnacceptableRiskLevel).length,
  };
}

export function isOverAcceptableLimit(globalLevel: number | null): boolean {
  return globalLevel !== null && globalLevel > maxAcceptableGlobalRiskLevel;
}

/** The factors above the acceptable level, the highest first; equal levels keep their order. */
export function unacceptableFactors<T extends ClassedRiskFactor>(factors: readonly T[]): T[] {
  return factors
    .map((factor) => ({ factor, level: riskLevel(factor.gravityClass, factor.probabilityClass) }))
    .filter(({ level }) => isUnacceptableRiskLevel(level))
    .sort((a, b) => b.level - a.level)
    .map(({ factor }) => factor);
}

/** Each component's share of the factors, in percent to two decimals; all zero without factors. */
export function componentShares(
  factors: readonly { component: WorkSystemComponent }[]
): Record<WorkSystemComponent, number> {
  const counts = Object.fromEntries(workSystemComponents.map((c) => [c, 0])) as Record<
    WorkSystemComponent,
    number
  >;
  for (const factor of factors) counts[factor.component] += 1;
  if (factors.length === 0) return counts;
  return Object.fromEntries(
    workSystemComponents.map((c) => [c, Math.round((counts[c] * 10_000) / factors.length) / 100])
  ) as Record<WorkSystemComponent, number>;
}
