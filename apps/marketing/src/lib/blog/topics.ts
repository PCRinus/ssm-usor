export const topics = {
  'servicii-externe': {
    name: 'Servicii externe',
    intro:
      'Abilitarea, raportul semestrial, contractele cu clienții: ce cere legea unui serviciu extern de prevenire și protecție.',
  },
  ssm: {
    name: 'SSM',
    intro:
      'Instruirea lucrătorilor, evaluarea riscurilor și documentele SSM, explicate pe articolele din lege.',
  },
  'su-psi': {
    name: 'SU (PSI)',
    intro:
      'Situațiile de urgență: ce documente cere legea, cine răspunde de ele și ce se verifică la control.',
  },
  noutati: {
    name: 'Noutăți',
    intro:
      'Ce se schimbă pentru serviciile externe: acte noi, proiecte în dezbatere, formulare și controale anunțate.',
  },
} as const;

export type Topic = keyof typeof topics;

export const topicSlugs = Object.keys(topics) as [Topic, ...Topic[]];
