export type ProfesionalFeatureId = 'radar' | 'offers' | 'branding' | 'support';

export interface ProfesionalFeatureCopy {
  id: ProfesionalFeatureId;
  label: string;
}

export const planWho = {
  start: 'Tot ce îți trebuie ca să ții la zi SSM și SU pentru toți clienții tăi.',
  profesional: 'Pentru firma care crește: clienți noi, echipă mai mare, suport prioritar.',
} as const;

/**
 * Profesional features beyond Start, shared by the marketing pricing page and the app so both
 * stay in sync.
 */
export const profesionalFeatures: readonly ProfesionalFeatureCopy[] = [
  { id: 'radar', label: 'Radar îți arată firmele noi din zonă' },
  { id: 'offers', label: 'Oferte și contracte pentru clienți noi' },
  { id: 'branding', label: 'Poți scoate marca SSM Ușor din documente' },
  { id: 'support', label: 'Suport prioritar' },
] as const;
