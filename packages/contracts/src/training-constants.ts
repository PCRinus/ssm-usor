export const trainingDomains = ['ssm', 'su'] as const;
export type TrainingDomain = (typeof trainingDomains)[number];

export const trainingDomainLabels: Record<TrainingDomain, string> = {
  ssm: 'SSM',
  su: 'SU',
};

export const minutesRange = { min: 1, max: 600 } as const;

export const inMinutesRange = (value: unknown) =>
  typeof value === 'number' &&
  Number.isInteger(value) &&
  value >= minutesRange.min &&
  value <= minutesRange.max;
