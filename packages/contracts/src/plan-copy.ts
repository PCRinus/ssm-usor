export const planWho = {
  start: 'Tot ce îți trebuie ca să ții la zi SSM și SU pentru toți clienții tăi.',
  profesional: 'Pentru firma care crește: clienți noi, echipă mai mare, suport prioritar.',
} as const;

export const profesionalFeatureLabels = {
  radar: 'Radar îți arată firmele noi din zonă',
  offers: 'Oferte și contracte pentru clienți noi',
  branding: 'Poți scoate marca SSM Ușor din documente',
  support: 'Suport prioritar',
} as const;

export type ProfesionalFeatureId = keyof typeof profesionalFeatureLabels;

export interface ProfesionalFeatureCopy {
  id: ProfesionalFeatureId;
  label: string;
}

export const profesionalFeatures: readonly ProfesionalFeatureCopy[] = (
  Object.keys(profesionalFeatureLabels) as ProfesionalFeatureId[]
).map((id) => ({ id, label: profesionalFeatureLabels[id] }));
