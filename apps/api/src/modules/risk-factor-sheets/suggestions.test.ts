import {
  emptyRiskSheetAnswers,
  notApplicableAnswer,
  type RiskSheetAnswers,
  riskSheetPresetKeys,
  riskSheetPresets,
  settledRiskSheetAnswers,
  type SheetRisk,
  updateRiskSheetRequestSchema,
} from '@ssm-usor/contracts';
import { describe, expect, it } from 'vitest';

import { officeEvaluation, workshopEvaluation } from '../documents/risk-evaluations.fixture';
import { riskSheetSuggestions, type SuggestionFactor, type SuggestionSources } from './suggestions';

const answersOf = (answers: Partial<RiskSheetAnswers>): RiskSheetAnswers => ({
  ...emptyRiskSheetAnswers,
  ...answers,
});

const factor = (description: string, rest: Partial<SuggestionFactor> = {}): SuggestionFactor => ({
  component: 'means_of_production',
  group: 'Factori de risc mecanic',
  description,
  measures: [],
  ...rest,
});

const sources = (rest: Partial<SuggestionSources>): SuggestionSources => ({
  factors: [],
  activities: null,
  substances: [],
  ...rest,
});

const suggest = (rest: Partial<SuggestionSources>, saved: Partial<RiskSheetAnswers> = {}) =>
  riskSheetSuggestions(answersOf(saved), sources(rest));

const answered = (rest: Partial<SuggestionSources>, saved: Partial<RiskSheetAnswers> = {}) =>
  Object.assign(
    {},
    ...suggest(rest, saved).map(({ answers }) => answers)
  ) as Partial<RiskSheetAnswers>;

const read = (description: string, rest: Partial<SuggestionFactor> = {}) =>
  answered({ factors: [factor(description, rest)] });

const environment = { component: 'work_environment', group: 'Factori de risc fizic' } as const;
const electric = { group: 'Factori de risc electric' };
const chemical = { component: 'work_environment', group: 'Factori de risc chimic' } as const;

describe('the "Risc de" boxes', () => {
  it.each<[string, SheetRisk[], Partial<SuggestionFactor>?]>([
    [
      'Electrocutare prin atingere directă la prize, prelungitoare sau echipamente cu izolația deteriorată.',
      ['electrocution', 'low_medium_voltage'],
      electric,
    ],
    [
      'Electrocutarea la atingerea aparatelor electrice cu mâinile ude',
      ['electrocution'],
      electric,
    ],
    [
      'Atingerea elementelor aflate sub tensiune la prizele și prelungitoarele defecte',
      ['electrocution', 'low_medium_voltage'],
      { group: 'Riscuri electrice' },
    ],
    ['Electrocutare la linia de înaltă tensiune', ['electrocution', 'high_voltage'], electric],
    ['Arsuri prin arc electric la manevrarea siguranțelor', ['burn'], electric],
    ['Opărirea cu băuturile fierbinți servite în camere', ['scald']],
    ['Tăiere sau înţepare cu sculele de mână ori cu muchiile pieselor.', ['cut', 'puncture']],
    ['Taierea mainilor cu cutitul de feliat paine', ['cut']],
    ['Loviri, striviri la manipularea paleților', ['impact', 'crushing']],
    ['Mușcături și zgârieturi de la animale', ['bite', 'scratch']],
    ['Contact cu persoane bolnave, cu risc de infectare.', ['infection']],
    ['Înecul la lucrul pe ponton', ['drowning']],
    ['Asfixierea în rezervoare', ['asphyxiation']],
    ['Blocarea lucrătorului în lift', ['entrapment']],
    ['Microtraumatisme repetate ale mâinii', ['repeated_microtrauma']],
    ['Împușcare în timpul pazei înarmate', ['shooting']],
    ['Degerături iarna', ['frostbite']],
  ])('reads %s', (description, risks, rest) => {
    expect(read(description, rest).risks).toEqual(risks);
  });

  it.each([
    'Împiedicarea de cablul aspiratorului electric',
    'Vibrații de la sculele electrice portabile',
    'Zgomot la tăierea tablei cu discuri de tăiere',
    'Blocarea accesului în spații înguste',
    'Blocarea ușilor de evacuare',
    'Contracția mușchilor în poziții forțate',
    'Muște și alte insecte în bucătărie',
    'Iritații de la dezinfectant',
    'Iluminat ineconomic și inechitabil',
    'Lucru sub tensiune nervoasă',
    'Verificarea prizei de pământ',
  ])('reads none in %s', (description) => {
    expect(read(description, { group: 'Alte riscuri' }).risks).toBeUndefined();
  });

  it('adds to the saved boxes, in the order of the form, with the factors they come from', () => {
    const factors = [factor('Tăiere cu cuțitul'), factor('Lovire de rafturi')];
    expect(suggest({ factors }, { risks: ['burn', 'impact'] })[0]).toEqual({
      basis: 'risk_factors',
      answers: { risks: ['impact', 'cut', 'burn'] },
      evidence: ['Tăiere cu cuțitul'],
    });
    expect(suggest({ factors }, { risks: ['impact', 'cut'] })).toEqual([]);
  });
});

describe('the other risks', () => {
  it.each([
    [
      'Cădere la același nivel prin împiedicare de cablurile lăsate pe pardoseală.',
      'cădere la același nivel prin alunecare sau împiedicare',
    ],
    ['Căderea obiectelor așezate pe rafturile înalte.', 'căderea obiectelor sau a materialelor'],
    ['Căderea materialelor de la înălțime', 'căderea obiectelor sau a materialelor'],
    ['Cădere de pe schelă', 'cădere de la înălțime'],
    [
      'Prinderea mâinilor sau a îmbrăcămintei de elementele în mișcare ale mașinilor neprotejate.',
      'prindere de elemente în mișcare',
    ],
    [
      'Proiectarea de așchii sau de fragmente de disc la lucrul cu polizorul unghiular.',
      'proiectare de așchii sau particule',
    ],
    ['Relația cu clienții nemulțumiți sau agresivi', 'agresiune din partea altor persoane'],
  ])('reads %s', (description, otherRisks) => {
    expect(read(description).otherRisks).toBe(otherRisks);
  });

  it.each(['Împiedicarea accesului la stingătoare', 'Alunecarea materialelor din stivă'])(
    'reads none in %s',
    (description) => {
      expect(read(description).otherRisks).toBeUndefined();
    }
  );

  it('are added to the saved text, and not to one that already says them in other words', () => {
    const factors = [factor('Alunecare pe gheață')];
    expect(answered({ factors }, { otherRisks: 'înec la baltă' }).otherRisks).toBe(
      'înec la baltă, cădere la același nivel prin alunecare sau împiedicare'
    );
    expect(answered({ factors }, { otherRisks: notApplicableAnswer }).otherRisks).toBe(
      'cădere la același nivel prin alunecare sau împiedicare'
    );
    expect(suggest({ factors }, { otherRisks: 'alunecări în curte' })).toEqual([]);
    expect(suggest({ factors }, { otherRisks: 'x'.repeat(290) })).toEqual([]);
  });
});

describe('the exposures', () => {
  it('are never measured, whatever the factor says', () => {
    const factors = [
      factor('Zgomot peste valorile de expunere, în timpul funcționării mașinilor.', environment),
      factor('Vibraţii transmise mâinilor', environment),
    ];
    expect(answered({ factors })).toEqual({ noise: 'not_measured', vibration: 'not_measured' });
    expect(answered({ factors }, { noise: 'none', vibration: 'below_limit' })).toEqual({
      noise: 'not_measured',
    });
    expect(suggest({ factors }, { noise: 'above_limit', vibration: 'not_measured' })).toEqual([]);
  });

  it.each([
    ['Temperatură ridicată în bucătărie în timpul verii', 'heat'],
    ['Temperaturi scăzute în camera frigorifică', 'cold'],
    ['Lucru în aer liber, la temperaturi ridicate vara și scăzute iarna', 'outdoors'],
    ['Temperaturi extreme în spațiile de lucru.', undefined],
    ['Temperatură ridicată sau scăzută a aerului', undefined],
    ['Temperatură necorespunzătoare în birou, vara sau iarna.', undefined],
    ['Temperatura ridicată a suprafețelor', undefined],
  ])('read the microclimate of %s', (description, microclimate) => {
    expect(read(description, environment).microclimate).toBe(microclimate);
  });

  it('leave a microclimate other than the normal one as answered', () => {
    const factors = [factor('Temperatură ridicată lângă cuptor', environment)];
    expect(answered({ factors }, { microclimate: 'normal' }).microclimate).toBe('heat');
    expect(suggest({ factors }, { microclimate: 'outdoors' })).toEqual([]);
  });

  it('name the dust where the factor does', () => {
    expect(read('Pulberi rezultate la șlefuire și la debitare.', chemical).dusts).toEqual([
      { name: 'praf, pulberi', exposure: 'not_measured' },
    ]);
    expect(read('Praf fin de lemn la tâmplărie', chemical).dusts).toEqual([
      { name: 'praf de lemn', exposure: 'not_measured' },
    ]);
    expect(read('Lipsa stingătorului cu pulbere').dusts).toBeUndefined();
    const factors = [factor('Praf în depozit', chemical)];
    const saved = [{ name: 'azbest', exposure: 'above_limit' as const }];
    expect(suggest({ factors }, { dusts: saved })).toEqual([]);
    expect(
      answered({ factors: [factor('Praf de ciment', chemical)] }, { dusts: saved }).dusts
    ).toEqual([...saved, { name: 'praf de ciment', exposure: 'not_measured' }]);
  });

  it('name chemical agents only where the factor is about exposure to them', () => {
    expect(
      read('Contactul pielii cu substanțele de curățenie iritante').chemicalAgents?.map(
        ({ name, exposure }) => [name, exposure]
      )
    ).toEqual([['detergenți și dezinfectanți', 'not_measured']]);
    expect(read('Alunecare pe pardoseala cu detergent').chemicalAgents).toBeUndefined();
    expect(read('Contact cu substanțe periculoase', chemical).chemicalAgents).toBeUndefined();
  });

  it('name a biological agent only when the factor does, with its legal group', () => {
    expect(
      read('Infectare cu virusul hepatitei B sau C', { group: 'Factori de risc biologic' })
        .biologicalAgents
    ).toEqual([
      { name: 'virusul hepatitei B', group: 3 },
      { name: 'virusul hepatitei C', group: 3 },
    ]);
    expect(
      read('Contact cu persoane bolnave', { group: 'Factori de risc biologic' }).biologicalAgents
    ).toBeUndefined();
  });
});

describe('the other sources', () => {
  it('reads collective protection from the technical measures, without the personal equipment', () => {
    const factors = [
      factor('Altele', {
        measures: [
          { kind: 'technical', description: 'Montarea apărătorilor la mașini.' },
          { kind: 'technical', description: 'Ochelari de protecție.' },
          { kind: 'technical', description: 'Mănuși termorezistente la fiecare cuptor.' },
          { kind: 'technical', description: 'Antifoane pentru lucrul lângă mașini.' },
          { kind: 'organizational', description: 'Instruirea lucrătorilor.' },
          { kind: 'technical', description: 'Cărucioare pentru piese.' },
        ],
      }),
    ];
    expect(suggest({ factors })).toEqual([
      {
        basis: 'technical_measures',
        answers: {
          collectiveProtection: 'Montarea apărătorilor la mașini; Cărucioare pentru piese',
        },
        evidence: ['Montarea apărătorilor la mașini.', 'Cărucioare pentru piese.'],
      },
    ]);
    expect(suggest({ factors }, { collectiveProtection: 'hotă' })).toEqual([]);
  });

  it('offers the activities as the operations until they are answered', () => {
    expect(answered({ activities: ' Sudură electrică ' }).operations).toBe('Sudură electrică');
    expect(suggest({ activities: 'Sudură' }, { operations: 'sudură' })).toEqual([]);
    expect(suggest({ activities: '  ' })).toEqual([]);
  });

  it('adds the dangerous substances to the saved agents, reading their hazard statements', () => {
    const saved = {
      name: 'Acetonă',
      exposure: 'below_limit',
      veryDangerous: false,
      carcinogenic: false,
      absorbedThroughSkin: false,
    } as const;
    const substances = [
      { name: 'acetona', classification: 'Flam. Liq. 2, H225' },
      { name: 'Benzină', classification: 'Flam. Liq. 1, H224; Carc. 1B, H350' },
      { name: 'Fenol', classification: 'Acute Tox. 3, H301, H311, H331' },
    ];
    expect(answered({ substances }, { chemicalAgents: [saved] }).chemicalAgents).toEqual([
      saved,
      { ...saved, name: 'Benzină', exposure: 'not_measured', carcinogenic: true },
      { ...saved, name: 'Fenol', exposure: 'not_measured', absorbedThroughSkin: true },
    ]);
    expect(suggest({ substances: [substances[0]!] }, { chemicalAgents: [saved] })).toEqual([]);
  });
});

describe('any suggestion', () => {
  const evaluated = sources({
    factors: [...officeEvaluation.factors, ...workshopEvaluation.factors],
    activities: 'Prelucrări mecanice',
    substances: [{ name: 'Diluant', classification: null }],
  });

  it.each([undefined, ...riskSheetPresetKeys])(
    'over the preset %s is a valid update that keeps the saved entries and is then no longer offered',
    (preset) => {
      let saved = settledRiskSheetAnswers(
        answersOf(preset ? riskSheetPresets[preset].answers : {})
      );
      const bases = riskSheetSuggestions(saved, evaluated).length;
      for (let confirmed = 0; confirmed < bases; confirmed++) {
        const next = riskSheetSuggestions(saved, evaluated)[0];
        if (!next) break;
        expect(next.evidence.length).toBeGreaterThan(0);
        const update = updateRiskSheetRequestSchema.parse(next.answers);
        for (const [question, answer] of Object.entries(update)) {
          const before: unknown = saved[question as keyof RiskSheetAnswers];
          if (Array.isArray(before)) expect(answer).toEqual(expect.arrayContaining(before));
          if (question === 'otherRisks' && before) expect(answer).toContain(before);
        }
        saved = settledRiskSheetAnswers({ ...saved, ...update });
      }
      expect(riskSheetSuggestions(saved, evaluated)).toEqual([]);
    }
  );
});
