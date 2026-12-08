import {
  type maritalStatuses,
  type WorkAccidentConsequence,
  type WorkAccidentEnding,
  type WorkAccidentKind,
  type WorkAccidentRoute,
  type workAccidentSendingAnswers,
  type workAccidentSendingChannels,
  type WorkAccidentStepKey,
  workAccidentWorkingDays,
} from '@ssm-usor/contracts';

export const kindLabels: Record<WorkAccidentKind, string> = {
  accident: 'Accident',
  dangerous_incident: 'Incident periculos',
  commute: 'Accident de traseu',
  road: 'Accident de circulație',
  missing_person: 'Persoană dispărută',
};

export const consequenceLabels: Record<WorkAccidentConsequence, string> = {
  unknown: 'Nu știm încă',
  minor: 'Accident ușor',
  temporary_incapacity: 'Incapacitate temporară de muncă',
  obvious_invalidity: 'Invaliditate evidentă',
  confirmed_invalidity: 'Invaliditate confirmată',
  death: 'Deces',
};

export const routeLabels: Record<WorkAccidentRoute, string> = {
  commission: 'Comisia angajatorului',
  itm: 'ITM',
  minor: 'Fără comisie (accident ușor)',
};

export const endingLabels: Record<Exclude<WorkAccidentEnding, 'none'>, string> = {
  registered: 'Înregistrat',
  not_work_accident: 'Nu este accident de muncă',
  declaration_archived: 'Declarație arhivată',
};

export const stepTitles: Record<WorkAccidentStepKey, string> = {
  medical_declaration: 'Declarația lucrătorului',
  communication: 'Comunicarea evenimentului',
  commission_decision: 'Decizia de numire a comisiei',
  scene_note: 'Nota de constatare la fața locului',
  scene_changes: 'Procesul-verbal al modificărilor la locul evenimentului',
  statements: 'Declarații',
  evidence: 'Probe',
  investigation: 'Cercetarea comisiei',
  dossier_to_itm: 'Dosarul trimis la ITM pentru avizare',
  dossier_rework: 'Dosarul refăcut după returnare',
  itm_approval: 'Avizul ITM',
  inspector_documents: 'Actele cerute de inspector',
  itm_report: 'Procesul-verbal de cercetare de la ITM',
  minor_report: 'Procesul-verbal al accidentului ușor',
  fiam: 'FIAM',
  fiam_annex: 'Anexa FIAM',
  registers: 'Registrele clientului',
};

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

export const channelLabels: Record<(typeof workAccidentSendingChannels)[number], string> = {
  online_form: 'Formularul online',
  email: 'Email',
  post: 'Poștă',
  in_person: 'Depus personal',
};

export const answerLabels: Record<(typeof workAccidentSendingAnswers)[number], string> = {
  approved: 'Avizat',
  returned: 'Returnat',
  other: 'Alt răspuns',
};

export const maritalStatusLabels: Record<(typeof maritalStatuses)[number], string> = {
  married: 'Căsătorit(ă)',
  single: 'Necăsătorit(ă)',
  divorced: 'Divorțat(ă)',
  widowed: 'Văduv(ă)',
};

export const incapacityOutcomeLabels = {
  return_to_work: 'Reluarea activității',
  invalidity: 'Invaliditate',
  death: 'Deces',
} as const;
