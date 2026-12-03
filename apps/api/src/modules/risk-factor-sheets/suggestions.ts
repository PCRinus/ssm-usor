import {
  foldText,
  notApplicableAnswer,
  type PreventionMeasureKind,
  type RiskSheetAnswers,
  riskSheetLongTextMaxLength,
  riskSheetShortTextMaxLength,
  type RiskSheetSuggestion,
  type SheetBiologicalAgent,
  type SheetChemicalAgent,
  type SheetDust,
  type SheetRisk,
  sheetRisks,
  type WorkSystemComponent,
} from '@ssm-usor/contracts';

export interface SuggestionFactor {
  component: WorkSystemComponent;
  group: string;
  description: string;
  measures: { kind: PreventionMeasureKind; description: string }[];
}

export interface SuggestionSources {
  factors: SuggestionFactor[];
  activities: string | null;
  substances: { name: string; classification: string | null }[];
}

/** The factor's texts as `foldText` leaves them, which every pattern below is written for. */
interface Wording {
  component: WorkSystemComponent;
  group: string;
  text: string;
}

type Mentions = (factor: Wording) => boolean;

const says =
  (pattern: RegExp): Mentions =>
  ({ text }) =>
    pattern.test(text);

const isChemical: Mentions = ({ group, text }) =>
  /\b(?:chimic|toxic)/.test(group) ||
  /\b(?:chimic|toxic|intoxic|inhal|iritant|iritati|vapori|noxe|contact\w* (?:pielii )?cu)/.test(
    text
  );

const isElectrocution: Mentions = ({ group, text }) =>
  /\b(?:electrocut|curentar)|\bsoc\w* electric|\bsub tensiune(?! (?:nervo|psih|emoti))/.test(
    text
  ) ||
  (/\belectric/.test(group) && /\batinger|\btensiun\w* de pas\b/.test(text));

// "Discuri de tăiere" and "zgomot la tăierea tablei" name an operation; "risc de tăiere" a risk.
const isCut =
  /(?<!\b(?:la|dupa|timpul|din) )(?<!(?<!\b(?:risc|riscul|pericol|pericolul|accidentare) )de )\b(?:taietur|taiere\b|taierea (?:cu|la|in|main|palm|deget|membr|picio))|\btaioas/;

const boxes: Record<SheetRisk, Mentions> = {
  infection: ({ group, text }) =>
    /\b(?:infect|contagi|bacteri|microorganism|microb)|\bvirus(?!\w* informatic)|\bpersoan\w* bolnav/.test(
      text
    ) ||
    (/\bbiologic/.test(group) && /\b(?:sange|fluide biologice)\b/.test(text)),
  electrocution: isElectrocution,
  high_voltage: says(/\binalt\w* tensiun|\btensiun\w* inalt/),
  low_medium_voltage: (factor) =>
    /\b(?:joas\w*|medie) tensiun|\btensiun\w* joas/.test(factor.text) ||
    (isElectrocution(factor) &&
      /\bprize(?:le|lor)?\b|\bpriza\b(?! de pamant)|\bprelungito/.test(factor.text)),
  drowning: says(/\binec(?:ul|ului|ar\w*|at\w*)?\b/),
  asphyxiation: says(/\b(?:asfixi|sufocar)/),
  entrapment: says(
    /\b(?:ramaner\w*|ramas\w*) (?:bloca|captiv)|\bbloca\w* (?:(?:persoan|lucrator|salariat)\w* )?in (?:lift|ascensor|cabin|camer|incint|rezervor|canal)/
  ),
  repeated_microtrauma: says(/\bmicrotraum/),
  impact: says(/(?<!\b(?:la|dupa|timpul|din) )\b(?:lovi|izbi)/),
  bite: says(/\bmusca(?:tur|re|t)/),
  scratch: says(/\bzg[ai]ri/),
  crushing: says(/\bstrivi/),
  cut: says(isCut),
  puncture: says(/\bintepa/),
  shooting: says(/\bimpusc/),
  burn: says(/\barsur/),
  scald: says(/\bopari/),
  frostbite: says(/\bdegera/),
};

// Each pattern also reads the saved text, so a risk already written in other words is not offered.
const otherRisks: { answer: string; pattern: RegExp }[] = [
  {
    answer: 'cădere la același nivel prin alunecare sau împiedicare',
    pattern:
      /\bcader\w* (?:de )?la acelasi nivel|\bcader\w* pe (?:pardose|gresi|podea|gheat|suprafe)|\balunecar\w*\b(?! (?:\w+ )?(?:sarcin|material|obiect|marf|teren|scar|pamant))|\balunecoas|\bimpiedicar\w*(?= (?:de|in|prin|sau|si|la|pe)\b|$)/,
  },
  {
    answer: 'cădere de la înălțime',
    pattern:
      /\bcader\w* (?:(?:persoan|lucrator|salariat)\w* )?(?:de la inaltime|in gol|de pe (?:scar|schel|acoperis|platform))|\blucr\w* la inaltime/,
  },
  {
    answer: 'căderea obiectelor sau a materialelor',
    pattern: /\bcader\w* (?:de )?(?:obiect|material|marf|pies|sarcin|corpuri|unelt|scul)/,
  },
  {
    answer: 'prindere de elemente în mișcare',
    pattern:
      /\bprinder\w* (?:(?:sau|si) antrenar|a? ?(?:main|deget|membr|imbracamin|hain|parului))|\b(?:element|organ)\w* (?:de masini )?in miscare\b/,
  },
  {
    answer: 'proiectare de așchii sau particule',
    pattern: /\bproiectar\w* (?:\w+ ){0,2}(?:aschi|particul|fragment|corpuri|obiect|pies)/,
  },
  { answer: 'accident de circulație', pattern: /\baccident\w* (?:de (?:circulati|trafic)|rutier)/ },
  {
    answer: 'agresiune din partea altor persoane',
    pattern:
      /\bagresiun|\b(?:client|persoan|pacient|public)\w* (?:\w+ (?:sau|si) )?(?:agresiv|violent)/,
  },
  { answer: 'explozie', pattern: /\bexplozi/ },
  { answer: 'intoxicare', pattern: /\bintoxic/ },
];

type Agent<T> = { answer: T; pattern: RegExp };

const chemical = (
  name: string,
  pattern: RegExp,
  flags: Partial<Omit<SheetChemicalAgent, 'name' | 'exposure'>> = {}
): Agent<SheetChemicalAgent> => ({
  answer: {
    name,
    exposure: 'not_measured',
    veryDangerous: false,
    carcinogenic: false,
    absorbedThroughSkin: false,
    ...flags,
  },
  pattern,
});

const chemicalAgents = [
  chemical(
    'detergenți și dezinfectanți',
    /\b(?:detergent|dezinfectant|substant\w* de cura[tn]|produs\w* de cura[tn])/
  ),
  chemical('solvenți și diluanți', /\b(?:solvent|diluant)/, { absorbedThroughSkin: true }),
  chemical('vopsele și lacuri', /\b(?:vopsel|vopsea|lacuri)/),
  chemical('adezivi', /\badeziv/),
  chemical('acizi', /\baci(?:d|zi|zilor)\b/),
  chemical('benzină, motorină', /\b(?:benzin|motorin|carburant)/, {
    carcinogenic: true,
    absorbedThroughSkin: true,
  }),
  chemical('gaze de eșapament', /\besapament/, { carcinogenic: true }),
  chemical('fum de sudură', /\b(?:fum|gaz)\w* (?:\w+ ){0,2}sud(?:ur|ar)/, { carcinogenic: true }),
  chemical('monoxid de carbon', /\bmonoxid\w* de carbon/),
  chemical('pesticide', /\b(?:pesticid|erbicid|insecticid|fungicid)/, {
    absorbedThroughSkin: true,
  }),
];

const biological = (
  name: string,
  group: SheetBiologicalAgent['group'],
  pattern: RegExp
): Agent<SheetBiologicalAgent> => ({ answer: { name, group }, pattern });

// Only agents the factor names: the group is theirs in annex 3 to H.G. 1092/2006, and a wording
// such as "persoane bolnave" has none.
const biologicalAgents = [
  biological('virusul hepatitei B', 3, /\bhepatit\w* (?:\w+ ){0,3}b\b/),
  biological('virusul hepatitei C', 3, /\bhepatit\w* (?:\w+ ){0,3}c\b/),
  biological('HIV', 3, /\bhiv\b/),
  biological('Mycobacterium tuberculosis', 3, /\b(?:tuberculo|tbc\b)/),
  biological('SARS-CoV-2', 3, /\bsars cov 2\b|\bcovid/),
  biological('virusul gripal', 2, /\bgrip(?:a|ei|al|ale)\b/),
  biological('Clostridium tetani', 2, /\btetan(?:os|ic|i)/),
  biological('Leptospira interrogans', 2, /\bleptospir/),
  biological('Borrelia burgdorferi', 2, /\b(?:borreli|lyme\b)/),
];

const dust = (name: string, pattern: RegExp): Agent<SheetDust> => ({
  answer: { name, exposure: 'not_measured' },
  pattern,
});

// "Pulbere" alone is what an extinguisher holds.
const isDust = /\b(?:pulberi|praf)/;

const dusts = [
  dust('praf de lemn', /\b(?:pulberi|praf)\w* (?:\w+ ){0,2}lemn|\brumegus/),
  dust('pulberi metalice', /\b(?:pulberi|praf)\w* (?:\w+ ){0,2}metal/),
  dust('praf de ciment', /\b(?:pulberi|praf)\w* (?:\w+ ){0,2}ciment/),
  dust('praf de făină', /\b(?:pulberi|praf)\w* (?:\w+ ){0,2}faina/),
  dust('azbest', /\bazbest/),
];

// The temperature of a surface or of a liquid is a burn, not the climate someone works in.
const isWorkClimate: Mentions = ({ component, text }) =>
  component === 'work_environment' && !/\b(?:suprafe|obiect|lichid|pies)/.test(text);

const isHeat: Mentions = (factor) =>
  isWorkClimate(factor) &&
  /\btemperatur\w* (?:\w+ ){0,3}(?:ridicat|inalt)|\bcaldur\w* (?:excesiv|radiant)/.test(
    factor.text
  );
const isCold: Mentions = (factor) =>
  isWorkClimate(factor) &&
  /\btemperatur\w* (?:\w+ ){0,3}(?:scazut|joas)|\bfrig(?:ul|ului|orific\w*)?\b/.test(factor.text);
const isOutdoors: Mentions = (factor) =>
  isWorkClimate(factor) && /\baer(?:ul)? liber|\bintemperi/.test(factor.text);

const personalEquipment =
  /\b(?:ochelari|manus|antifoane|casc(?:a|i|ilor)\b|masc[ai]\b|masti|semimasc|vizier|bocanc|cizm|incaltamin|salopet|vest[ae]\b|halat|combinezon|pelerin|sort(?:ul|uri)?\b|centur|ham(?:ul|uri)?\b|eip\b|echipament\w* (?:individual|de protectie))/;

const isNotApplicable = (answer: string) => foldText(answer) === foldText(notApplicableAnswer);

const join = (parts: string[], separator: string, max: number) =>
  parts.reduce((text, part) => {
    const longer = text ? `${text}${separator}${part}` : part;
    return longer.length <= max ? longer : text;
  }, '');

/**
 * What the post's data already says about its sheet, question by question, so each is confirmed
 * on its own. A list holds the saved entries too. A free text the specialist answered is never
 * offered again, since their wording stands; "other risks" is, because its risks are known by
 * their words.
 */
export function riskSheetSuggestions(
  saved: RiskSheetAnswers,
  sources: SuggestionSources
): RiskSheetSuggestion[] {
  const suggestions: RiskSheetSuggestion[] = [];
  const suggest = (
    basis: RiskSheetSuggestion['basis'],
    answers: RiskSheetSuggestion['answers'],
    evidence: string[]
  ) => suggestions.push({ basis, answers, evidence: [...new Set(evidence)] });

  const factors = sources.factors.map((factor) => ({
    description: factor.description,
    component: factor.component,
    group: foldText(factor.group),
    text: foldText(factor.description),
  }));
  const evidenceOf = (mentions: Mentions) =>
    factors.filter(mentions).map((factor) => factor.description);

  const foundBoxes = sheetRisks
    .filter((risk) => !saved.risks?.includes(risk))
    .map((risk) => ({ risk, evidence: evidenceOf(boxes[risk]) }))
    .filter(({ evidence }) => evidence.length > 0);
  if (foundBoxes.length > 0) {
    const found = foundBoxes.map(({ risk }) => risk);
    suggest(
      'risk_factors',
      { risks: sheetRisks.filter((risk) => saved.risks?.includes(risk) || found.includes(risk)) },
      foundBoxes.flatMap(({ evidence }) => evidence)
    );
  }

  const savedOther =
    saved.otherRisks && !isNotApplicable(saved.otherRisks) ? [saved.otherRisks] : [];
  const foundOther = otherRisks
    .filter(({ pattern }) => !savedOther.some((text) => pattern.test(foldText(text))))
    .map(({ answer, pattern }) => ({ answer, evidence: evidenceOf(says(pattern)) }))
    .filter(({ evidence }) => evidence.length > 0);
  if (foundOther.length > 0) {
    const text = join(
      [...savedOther, ...foundOther.map(({ answer }) => answer)],
      ', ',
      riskSheetShortTextMaxLength
    );
    if (text !== saved.otherRisks) {
      suggest(
        'risk_factors',
        { otherRisks: text },
        foundOther.flatMap(({ evidence }) => evidence)
      );
    }
  }

  function suggestAgents<T extends { name: string }>(
    question: 'chemicalAgents' | 'biologicalAgents' | 'dusts',
    savedAgents: T[] | null,
    agents: Agent<T>[],
    max: number,
    isRelevant: Mentions = () => true
  ) {
    const kept = savedAgents ?? [];
    const found = agents
      .filter(({ pattern }) => !kept.some((agent) => pattern.test(foldText(agent.name))))
      .map(({ answer, pattern }) => ({
        answer,
        evidence: evidenceOf((factor) => isRelevant(factor) && pattern.test(factor.text)),
      }))
      .filter(({ evidence }) => evidence.length > 0)
      .slice(0, Math.max(0, max - kept.length));
    if (found.length === 0) return;
    suggest(
      'risk_factors',
      { [question]: [...kept, ...found.map(({ answer }) => answer)] },
      found.flatMap(({ evidence }) => evidence)
    );
  }

  suggestAgents('chemicalAgents', saved.chemicalAgents, chemicalAgents, 30, isChemical);
  suggestAgents('biologicalAgents', saved.biologicalAgents, biologicalAgents, 20);
  const namedDusts = dusts.filter(({ pattern }) => evidenceOf(says(pattern)).length > 0);
  suggestAgents(
    'dusts',
    saved.dusts,
    namedDusts.length > 0 ? namedDusts : saved.dusts?.length ? [] : [dust('praf, pulberi', isDust)],
    20
  );

  for (const [question, pattern] of [
    ['noise', /\bzgomot/],
    ['vibration', /\b(?:vibrati|trepidati)/],
  ] as const) {
    const evidence = evidenceOf(says(pattern));
    const answered = saved[question] !== null && saved[question] !== 'none';
    if (evidence.length > 0 && !answered) {
      suggest('risk_factors', { [question]: 'not_measured' }, evidence);
    }
  }

  if (saved.microclimate === null || saved.microclimate === 'normal') {
    const heat = evidenceOf(isHeat);
    const cold = evidenceOf(isCold);
    const outdoors = evidenceOf(isOutdoors);
    if (outdoors.length > 0) {
      suggest('risk_factors', { microclimate: 'outdoors' }, outdoors);
    } else if (heat.length > 0 && cold.length === 0) {
      suggest('risk_factors', { microclimate: 'heat' }, heat);
    } else if (cold.length > 0 && heat.length === 0) {
      suggest('risk_factors', { microclimate: 'cold' }, cold);
    }
  }

  const measures = [
    ...new Set(
      sources.factors.flatMap((factor) =>
        factor.measures
          .filter(({ kind }) => kind === 'technical')
          .map(({ description }) => description.trim())
          .filter((description) => !personalEquipment.test(foldText(description)))
      )
    ),
  ];
  const protection = join(
    measures.map((measure) => measure.replace(/[.;]+$/, '')),
    '; ',
    riskSheetLongTextMaxLength
  );
  if (saved.collectiveProtection === null && protection) {
    suggest('technical_measures', { collectiveProtection: protection }, measures);
  }

  const activities = sources.activities?.trim();
  if (saved.operations === null && activities) {
    suggest('activities', { operations: activities }, [activities]);
  }

  const savedAgents = saved.chemicalAgents ?? [];
  const savedNames = new Set(savedAgents.map((agent) => foldText(agent.name)));
  const substances = [
    ...new Map(sources.substances.map((substance) => [foldText(substance.name), substance])),
  ]
    .filter(([name]) => !savedNames.has(name))
    .map(([, substance]) => substance)
    .slice(0, Math.max(0, 30 - savedAgents.length));
  if (substances.length > 0) {
    suggest(
      'fire_substances',
      {
        chemicalAgents: [
          ...savedAgents,
          ...substances.map(({ name, classification }) => ({
            name,
            exposure: 'not_measured' as const,
            // The hazard statements of Regulation (EC) 1272/2008: fatal, carcinogenic, harmful
            // through the skin.
            veryDangerous: /\bH3[013]0/.test(classification ?? ''),
            carcinogenic: /\bH350/.test(classification ?? ''),
            absorbedThroughSkin: /\bH31[0-2]/.test(classification ?? ''),
          })),
        ],
      },
      substances.map(({ name }) => name)
    );
  }

  return suggestions;
}
