import {
  maritalStatusLabels,
  workAccidentConsequenceLabels,
  type WorkAccidentDocumentTypeKey,
  type WorkAccidentDossierEntrySection,
  workAccidentEndingLabels,
  workAccidentKindLabels,
  type WorkAccidentRoute,
  workAccidentRouteLabels,
  workAccidentSendingAnswerLabels,
  workAccidentSendingChannelLabels,
  type WorkAccidentStepKey,
  workAccidentStepTitles,
  workAccidentWorkingDays,
} from '@ssm-usor/contracts';

export const kindLabels = workAccidentKindLabels;
export const consequenceLabels = workAccidentConsequenceLabels;
export const routeLabels = workAccidentRouteLabels;
export const endingLabels = workAccidentEndingLabels;
export const stepTitles = workAccidentStepTitles;
export const channelLabels = workAccidentSendingChannelLabels;
export const answerLabels = workAccidentSendingAnswerLabels;

const withinWorkingDays = (days: number) => `în ${days} zile lucrătoare`;

export const waitingLabels: Partial<Record<WorkAccidentStepKey, string>> = {
  dossier_to_itm: `${withinWorkingDays(workAccidentWorkingDays.dossierToItm)} de la încheierea cercetării`,
  dossier_rework: `${withinWorkingDays(workAccidentWorkingDays.dossierRework)} de la returnare`,
  fiam_annex: `${withinWorkingDays(workAccidentWorkingDays.fiamAnnex)} de la încheierea incapacității`,
};

export const fiamWaitingLabel = (route: WorkAccidentRoute) =>
  `${withinWorkingDays(workAccidentWorkingDays.fiam)} de la primirea ${
    route === 'itm' ? 'procesului-verbal' : 'avizului'
  }`;

export { maritalStatusLabels };

export const incapacityOutcomeLabels = {
  return_to_work: 'Reluarea activității',
  invalidity: 'Invaliditate',
  death: 'Deces',
} as const;

// The letters of art. 122 (1) H.G. 1425/2006; `r` stands for the other papers of art. 122 (2).
export const dossierSectionLabels: Record<WorkAccidentDossierEntrySection, string> = {
  b: 'b) Procesul-verbal de cercetare',
  c: 'c) Nota de constatare',
  d: 'd) Schițe și fotografii',
  e: 'e) Declarațiile accidentaților',
  f: 'f) Declarațiile martorilor',
  g: 'g) Acte pentru împrejurările și cauzele evenimentului',
  h: 'h) Certificatul constatator și autorizațiile angajatorului',
  i: 'i) Fișa factorilor de risc și fișa de aptitudine',
  j: 'j) Contractul individual de muncă',
  k: 'k) Fișa de instruire individuală',
  l: 'l) Concluziile raportului medico-legal',
  m: 'm) Hotărârea judecătorească de declarare a decesului',
  n: 'n) Certificatele de concediu medical',
  o: 'o) Decizia de încadrare în grad de invaliditate',
  p: 'p) Actele unităților sanitare',
  q: 'q) Procesul-verbal al poliției rutiere',
  r: 'Alte acte (alin. 2)',
};

export const caseDocumentTitles = {
  accident_dossier_index: 'Opisul dosarului',
  accident_investigation_report: 'Procesul-verbal de cercetare',
  accident_scene_note: 'Nota de constatare la fața locului',
  accident_commission_appointment: 'Decizia de numire a comisiei',
  accident_communication: 'Comunicarea evenimentului (anexa 13)',
  accident_scene_changes: 'Procesul-verbal al modificărilor la locul evenimentului',
} as const satisfies Partial<Record<WorkAccidentDocumentTypeKey, string>>;
