import {
  foldText,
  hardwoods,
  isNotApplicableAnswer,
  type Microclimate,
  type PreventionMeasureKind,
  type RiskSheetAnswers,
  riskSheetLongTextMaxLength,
  type RiskSheetQuestion,
  type RiskSheetSuggestion,
  type SheetBiologicalAgent,
  type SheetChemicalAgent,
  type SheetDust,
  type SheetRisk,
  sheetRisks,
  updateRiskSheetRequestSchema,
  type VibrationZone,
  type WorkSystemComponent,
} from '@ssm-usor/contracts';

import { sha256 } from '../../lib/hash';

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
  burn: says(
    /\barsur|\bcontact\w* (?:\w+ ){0,2}(?:suprafe|obiect|pies|element)\w* (?:\w+ )?(?:fierbint|incins)/
  ),
  scald: says(/\bopari/),
  frostbite: says(/\bdegera/),
};

// Each pattern also reads the saved text, so a risk already written in other words is not offered.
const otherRisks: { answer: string; pattern: RegExp }[] = [
  {
    answer: 'cădere la același nivel prin alunecare sau împiedicare',
    pattern:
      /\bcader\w* (?:de )?la acelasi nivel|\bcader\w* pe (?:pardose|gresi|podea|gheat|suprafe)|(?<!\binaltime\b.{0,40})\balunecar\w*\b(?! (?:\w+ )?scar)(?! (?:(?!pe\b|prin\b)\w+ ){0,3}(?:sarcin|material|obiect|marf|teren|pamant))|\balunecoas|\bimpiedicar\w*(?= (?:de|in|prin|sau|si|la|pe)\b|$)/,
  },
  {
    answer: 'cădere de la înălțime',
    pattern:
      /\bcader\w* (?:(?:persoan|lucrator|salariat)\w* )?(?:de la inaltime|in gol|de pe (?:scar|schel|acoperis|platform))|\blucr\w* la inaltime/,
  },
  {
    answer: 'căderea obiectelor sau a materialelor',
    pattern:
      /\bcader\w* (?:liber\w* )?(?:de )?(?:obiect|material|marf|pies|sarcin|corpuri|unelt|scul)/,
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
  chemical('benzină', /\bbenzin/, { carcinogenic: true, absorbedThroughSkin: true }),
  chemical('motorină', /\bmotorin/, { absorbedThroughSkin: true }),
  chemical('carburanți', /\bcarburant/, { carcinogenic: true, absorbedThroughSkin: true }),
  chemical('gaze de eșapament', /\besapament/, { carcinogenic: true }),
  chemical('fum de sudură', /\b(?:fum|gaz)\w* (?:\w+ ){0,2}sud(?:ur|ar)/, { carcinogenic: true }),
  chemical('monoxid de carbon', /\bmonoxid\w* de carbon/),
  chemical('pesticide', /\b(?:pesticid|erbicid|insecticid|fungicid)/, {
    absorbedThroughSkin: true,
  }),
];

const flags = ['veryDangerous', 'carcinogenic', 'absorbedThroughSkin'] as const;

// "Vopsele și lacuri" stands for one more paint, but not for one that is worse.
const covers = (saved: SheetChemicalAgent, agent: SheetChemicalAgent) =>
  chemicalAgents.some(
    ({ pattern }) => pattern.test(foldText(saved.name)) && pattern.test(foldText(agent.name))
  ) && flags.every((flag) => saved[flag] || !agent[flag]);

const biological = (
  name: string,
  group: SheetBiologicalAgent['group'],
  pattern: RegExp
): Agent<SheetBiologicalAgent> => ({ answer: { name, group }, pattern });

// The group is theirs in annex III to Directive 2000/54/EC.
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

const unnamedBiologicalAgent: Agent<SheetBiologicalAgent> = {
  answer: { name: 'agenți biologici neidentificați', group: null },
  pattern: /./,
};

const dust = (name: string, pattern: RegExp): Agent<SheetDust> => ({
  answer: { name, exposure: 'not_measured' },
  pattern,
});

// "Pulbere" alone is what an extinguisher holds.
const isDust = /\b(?:pulberi|praf)/;

const woodDust = /\b(?:pulberi|praf)\w* (?:\w+ ){0,2}lemn|\brumegus/;

// Only some hardwoods' dust is a carcinogen, so the dust names its species, or asks for it.
const woodSpecies = [...hardwoods, 'brad', 'molid', 'pin', 'larice', 'zadă'].map((name) => ({
  name,
  pattern: new RegExp(String.raw`\b${foldText(name)}(?:ul|ului|i|ilor)?\b`),
}));

const woodDustNamed = (texts: readonly string[]) => {
  const species = woodSpecies.find(({ pattern }) => texts.some((text) => pattern.test(text)));
  return dust(species ? `praf de lemn de ${species.name}` : 'praf de lemn (esența: …)', woodDust);
};

const dusts = [
  dust('praf de lemn', woodDust),
  dust('pulberi metalice', /\b(?:pulberi|praf)\w* (?:\w+ ){0,2}metal/),
  dust('praf de ciment', /\b(?:pulberi|praf)\w* (?:\w+ ){0,2}ciment/),
  dust('praf de făină', /\b(?:pulberi|praf)\w* (?:\w+ ){0,2}faina/),
  dust('azbest', /\bazbest/),
];

const vibrationZones: Record<VibrationZone, RegExp> = {
  spine: /\bcoloan/,
  upper_limbs: /\b(?:main|mana\b|brat|membr\w* superioar)/,
  whole_body: /\bintreg\w* (?:corp|organism)/,
};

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
  /\b(?:ochelari|manus|antifoane|casc(?:a|i|ilor)\b|casti(?:le|lor)?\b|dopuri|imbracamint|genunchier|masc[ai]\b|masti|semimasc|vizier|bocanc|cizm|incaltamin|salopet|vest[ae]\b|halat|combinezon|pelerin|sort(?:ul|uri)?\b|centur|ham(?:ul|uri)?\b|eip\b|echipament\w* (?:individual|de protectie))/;

const nonIonizingKinds: Record<string, RegExp> = {
  ultraviolete: /\bultraviolet|\b(?:raze|radiati)\w* uv\b/,
  infraroșii: /\binfraros/,
  laser: /\blaser\b/,
  microunde: /\bradiati\w* (?:\w+ ){0,2}micround/,
  'câmpuri electromagnetice': /\b(?:camp|radiati)\w* electromagnetic/,
};

const join = (parts: string[], separator: string, max: number) =>
  parts.reduce((text, part) => {
    const longer = text ? `${text}${separator}${part}` : part;
    return longer.length <= max ? longer : text;
  }, '');

type Draft = Omit<RiskSheetSuggestion, 'id'> & {
  // What is suggested beyond the saved answers. A text taken from the source is its own wording.
  value: unknown;
};

const withId = async ({ value, ...suggestion }: Draft): Promise<RiskSheetSuggestion> => {
  const wordings = [...new Set(suggestion.evidence.map(foldText))].sort();
  const hash = await sha256(JSON.stringify([suggestion.question, value, wordings]));
  return { id: hash.slice(0, 16), ...suggestion };
};

/**
 * What the post's data already says about its sheet, one value of one question at a time. A list
 * holds the saved entries too. A free text the specialist answered is never offered again, since
 * their wording stands; "other risks" is, because its risks are known by their words.
 */
export async function riskSheetSuggestions(
  saved: RiskSheetAnswers,
  sources: SuggestionSources
): Promise<RiskSheetSuggestion[]> {
  const drafts: Draft[] = [];
  const suggest = (
    basis: RiskSheetSuggestion['basis'],
    question: RiskSheetQuestion,
    value: unknown,
    answers: RiskSheetSuggestion['answers'],
    evidence: string[]
  ) => {
    // A full list or text has no room for one more.
    if (evidence.length === 0 || !updateRiskSheetRequestSchema.safeParse(answers).success) return;
    drafts.push({ question, basis, value, answers, evidence: [...new Set(evidence)] });
  };

  const factors = sources.factors.map((factor) => ({
    description: factor.description,
    component: factor.component,
    group: foldText(factor.group),
    text: foldText(factor.description),
  }));
  const evidenceOf = (mentions: Mentions) =>
    factors.filter(mentions).map((factor) => factor.description);

  for (const risk of sheetRisks) {
    if (saved.risks?.includes(risk)) continue;
    const risks = sheetRisks.filter((each) => each === risk || saved.risks?.includes(each));
    suggest('risk_factors', 'risks', risk, { risks }, evidenceOf(boxes[risk]));
  }

  const savedOther =
    saved.otherRisks && !isNotApplicableAnswer(saved.otherRisks) ? [saved.otherRisks] : [];
  for (const { answer, pattern } of otherRisks) {
    if (savedOther.some((text) => pattern.test(foldText(text)))) continue;
    suggest(
      'risk_factors',
      'otherRisks',
      answer,
      { otherRisks: [...savedOther, answer].join(', ') },
      evidenceOf(says(pattern))
    );
  }

  function suggestAgents<T extends { name: string }>(
    question: 'chemicalAgents' | 'biologicalAgents' | 'dusts',
    savedAgents: T[] | null,
    agents: Agent<T>[],
    isRelevant: Mentions = () => true
  ) {
    const kept = savedAgents ?? [];
    for (const { answer, pattern } of agents) {
      if (kept.some((agent) => pattern.test(foldText(agent.name)))) continue;
      suggest(
        'risk_factors',
        question,
        answer,
        { [question]: [...kept, answer] },
        evidenceOf((factor) => isRelevant(factor) && pattern.test(factor.text))
      );
    }
  }

  suggestAgents('chemicalAgents', saved.chemicalAgents, chemicalAgents, isChemical);
  const namedBiological = biologicalAgents.filter(
    ({ pattern }) => evidenceOf(says(pattern)).length > 0
  );
  if (namedBiological.length > 0 || saved.biologicalAgents?.length) {
    suggestAgents('biologicalAgents', saved.biologicalAgents, namedBiological);
  } else {
    suggestAgents('biologicalAgents', null, [unnamedBiologicalAgent], boxes.infection);
  }
  const namedDusts = dusts
    .filter(({ pattern }) => evidenceOf(says(pattern)).length > 0)
    .map((each) =>
      each.pattern === woodDust
        ? woodDustNamed(factors.filter(says(woodDust)).map(({ text }) => text))
        : each
    );
  suggestAgents(
    'dusts',
    saved.dusts,
    namedDusts.length > 0 ? namedDusts : saved.dusts?.length ? [] : [dust('praf, pulberi', isDust)]
  );

  const isOpen = (exposure: RiskSheetAnswers['noise']) => exposure === null || exposure === 'none';
  if (isOpen(saved.noise)) {
    const noise = 'not_measured';
    suggest('risk_factors', 'noise', noise, { noise }, evidenceOf(says(/\bzgomot/)));
  }
  if (isOpen(saved.vibration)) {
    const vibration = 'not_measured';
    const isVibration = /\b(?:vibrati|trepidati)/;
    const zones = (Object.keys(vibrationZones) as VibrationZone[]).filter((zone) =>
      factors.some(({ text }) => isVibration.test(text) && vibrationZones[zone].test(text))
    );
    suggest(
      'risk_factors',
      'vibration',
      vibration,
      { vibration, ...(zones.length > 0 && { vibrationZones: zones }) },
      evidenceOf(says(isVibration))
    );
  }

  if (!saved.nonIonizingRadiation) {
    const kinds = Object.entries(nonIonizingKinds).filter(
      ([, pattern]) => evidenceOf(says(pattern)).length > 0
    );
    suggest(
      'risk_factors',
      'nonIonizingRadiation',
      true,
      {
        nonIonizingRadiation: true,
        ...(kinds.length > 0 && {
          nonIonizingRadiationKind: kinds.map(([kind]) => kind).join(', '),
        }),
      },
      evidenceOf(
        (factor) =>
          /\bneioniz/.test(factor.text) || kinds.some(([, pattern]) => pattern.test(factor.text))
      )
    );
  }
  if (!saved.ionizingRadiation) {
    suggest(
      'risk_factors',
      'ionizingRadiation',
      true,
      { ionizingRadiation: true },
      evidenceOf(says(/\bradiati\w* ioniz|\braze(?:le|lor)? x\b/))
    );
  }

  if (saved.microclimate === null || saved.microclimate === 'normal') {
    const heat = evidenceOf(isHeat);
    const cold = evidenceOf(isCold);
    const outdoors = evidenceOf(isOutdoors);
    const climate = (microclimate: Microclimate, evidence: string[]) =>
      suggest('risk_factors', 'microclimate', microclimate, { microclimate }, evidence);
    if (outdoors.length > 0) climate('outdoors', outdoors);
    else if (cold.length === 0) climate('heat', heat);
    else if (heat.length === 0) climate('cold', cold);
  }

  if (saved.collectiveProtection === null) {
    const measures = sources.factors.flatMap((factor) =>
      factor.measures
        .filter(({ kind }) => kind === 'technical')
        .map(({ description }) => description.trim())
        .filter((description) => !personalEquipment.test(foldText(description)))
    );
    const collectiveProtection = join(
      [...new Set(measures)].map((measure) => measure.replace(/[.;]+$/, '')),
      '; ',
      riskSheetLongTextMaxLength
    );
    suggest('technical_measures', 'collectiveProtection', null, { collectiveProtection }, measures);
  }

  const operations = sources.activities?.trim();
  if (saved.operations === null && operations) {
    suggest('activities', 'operations', null, { operations }, [operations]);
  }

  const savedAgents = saved.chemicalAgents ?? [];
  const names = new Set(savedAgents.map((agent) => foldText(agent.name)));
  for (const { name, classification } of sources.substances) {
    if (names.has(foldText(name))) continue;
    names.add(foldText(name));
    const agent: SheetChemicalAgent = {
      name,
      exposure: 'not_measured',
      // The hazard statements of Regulation (EC) 1272/2008: carcinogenic, harmful through the
      // skin. „Foarte periculos” is H.G. 1218/2006's own list of agents kept near zero, which no
      // hazard statement reads, so it is left to the specialist.
      veryDangerous: false,
      carcinogenic: /\bH350/.test(classification ?? ''),
      absorbedThroughSkin: /\bH31[0-2]/.test(classification ?? ''),
    };
    if (savedAgents.some((saved) => covers(saved, agent))) continue;
    suggest(
      'fire_substances',
      'chemicalAgents',
      agent,
      { chemicalAgents: [...savedAgents, agent] },
      [name]
    );
  }

  return Promise.all(drafts.map(withId));
}
