export const sectionIds = [
  'identity',
  'workplaces',
  'job-positions',
  'responsible',
  'training',
  'fire-safety',
  'equipment',
] as const;

export type SectionId = (typeof sectionIds)[number];

export const sectionLabels: Record<SectionId, string> = {
  identity: 'Identitatea clientului',
  workplaces: 'Puncte de lucru',
  'job-positions': 'Posturi de lucru',
  responsible: 'Responsabili',
  training: 'Instruire',
  'fire-safety': 'Apărarea împotriva incendiilor',
  equipment: 'Echipament de protecție',
};
