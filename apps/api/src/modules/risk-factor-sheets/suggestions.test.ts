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

/** What every suggestion adds, each accepted over the ones before it. */
async function answered(rest: Partial<SuggestionSources>, saved: Partial<RiskSheetAnswers> = {}) {
  let accepted: Partial<RiskSheetAnswers> = {};
  for (let i = 0; i < 50; i++) {
    const [next] = await suggest(rest, { ...saved, ...accepted });
    if (!next) return accepted;
    accepted = { ...accepted, ...next.answers };
  }
  throw new Error('A suggestion is offered again after it was accepted.');
}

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
    ['Contact cu suprafețe fierbinți: tăvi, cuptor', ['burn']],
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
  ])('reads %s', async (description, risks, rest) => {
    expect((await read(description, rest)).risks).toEqual(risks);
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
  ])('reads none in %s', async (description) => {
    expect((await read(description, { group: 'Alte riscuri' })).risks).toBeUndefined();
  });

  it('are suggested one by one, each with the saved ones in the order of the form', async () => {
    const factors = [factor('Tăiere cu cuțitul'), factor('Strivire și tăiere la presă')];
    expect(await suggest({ factors }, { risks: ['burn', 'impact'] })).toEqual([
      expect.objectContaining({
        question: 'risks',
        basis: 'risk_factors',
        answers: { risks: ['impact', 'crushing', 'burn'] },
        evidence: ['Strivire și tăiere la presă'],
      }),
      expect.objectContaining({
        answers: { risks: ['impact', 'cut', 'burn'] },
        evidence: ['Tăiere cu cuțitul', 'Strivire și tăiere la presă'],
      }),
    ]);
    expect(await suggest({ factors }, { risks: ['crushing', 'cut'] })).toEqual([]);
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
    ['Cădere liberă de piese', 'căderea obiectelor sau a materialelor'],
    ['Cădere de pe schelă', 'cădere de la înălțime'],
    ['Cădere de la înălțime prin alunecare', 'cădere de la înălțime'],
    [
      'Prinderea mâinilor sau a îmbrăcămintei de elementele în mișcare ale mașinilor neprotejate.',
      'prindere de elemente în mișcare',
    ],
    [
      'Proiectarea de așchii sau de fragmente de disc la lucrul cu polizorul unghiular.',
      'proiectare de așchii sau particule',
    ],
    ['Relația cu clienții nemulțumiți sau agresivi', 'agresiune din partea altor persoane'],
  ])('reads %s', async (description, otherRisks) => {
    expect((await read(description)).otherRisks).toBe(otherRisks);
  });

  it.each([
    'Împiedicarea accesului la stingătoare',
    'Alunecarea materialelor din stivă',
    'Rostogolirea, alunecarea sau răsturnarea de obiecte',
    'Cutremur, alunecări de teren',
  ])('reads none in %s', async (description) => {
    expect((await read(description)).otherRisks).toBeUndefined();
  });

  it('are added to the saved text, and not to one that already says them in other words', async () => {
    const factors = [factor('Alunecare pe gheață')];
    expect((await answered({ factors }, { otherRisks: 'înec la baltă' })).otherRisks).toBe(
      'înec la baltă, cădere la același nivel prin alunecare sau împiedicare'
    );
    expect((await answered({ factors }, { otherRisks: notApplicableAnswer })).otherRisks).toBe(
      'cădere la același nivel prin alunecare sau împiedicare'
    );
    expect(await suggest({ factors }, { otherRisks: 'alunecări în curte' })).toEqual([]);
    expect(await suggest({ factors }, { otherRisks: 'x'.repeat(290) })).toEqual([]);
  });
});

describe('the exposures', () => {
  it('are never measured, whatever the factor says', async () => {
    const factors = [
      factor('Zgomot peste valorile de expunere, în timpul funcționării mașinilor.', environment),
      factor('Vibraţii transmise mâinilor', environment),
    ];
    expect(await answered({ factors })).toEqual({
      noise: 'not_measured',
      vibration: 'not_measured',
      vibrationZones: ['upper_limbs'],
    });
    expect(await answered({ factors }, { noise: 'none', vibration: 'below_limit' })).toEqual({
      noise: 'not_measured',
    });
    expect(await suggest({ factors }, { noise: 'above_limit', vibration: 'not_measured' })).toEqual(
      []
    );
  });

  it('name where the vibration acts when the factor does', async () => {
    const found = await read('Vibrații transmise întregului corp și mâinilor', environment);
    expect(found).toEqual({
      vibration: 'not_measured',
      vibrationZones: ['upper_limbs', 'whole_body'],
    });
    expect(await read('Vibrații ale utilajului', environment)).toEqual({
      vibration: 'not_measured',
    });
  });

  it.each([
    ['Temperatură ridicată în bucătărie în timpul verii', 'heat'],
    ['Temperaturi scăzute în camera frigorifică', 'cold'],
    ['Lucru în aer liber, la temperaturi ridicate vara și scăzute iarna', 'outdoors'],
    ['Temperaturi extreme în spațiile de lucru.', undefined],
    ['Temperatură ridicată sau scăzută a aerului', undefined],
    ['Temperatură necorespunzătoare în birou, vara sau iarna.', undefined],
    ['Temperatura ridicată a suprafețelor', undefined],
  ])('read the microclimate of %s', async (description, microclimate) => {
    expect((await read(description, environment)).microclimate).toBe(microclimate);
  });

  it('leave a microclimate other than the normal one as answered', async () => {
    const factors = [factor('Temperatură ridicată lângă cuptor', environment)];
    expect((await answered({ factors }, { microclimate: 'normal' })).microclimate).toBe('heat');
    expect(await suggest({ factors }, { microclimate: 'outdoors' })).toEqual([]);
  });

  it('name the dust where the factor does', async () => {
    expect((await read('Pulberi rezultate la șlefuire și la debitare.', chemical)).dusts).toEqual([
      { name: 'praf, pulberi', exposure: 'not_measured' },
    ]);
    expect((await read('Praf fin de lemn la tâmplărie', chemical)).dusts).toEqual([
      { name: 'praf de lemn (esența: …)', exposure: 'not_measured' },
    ]);
    expect((await read('Pulberi de lemn de fag la debitare', chemical)).dusts).toEqual([
      { name: 'praf de lemn de fag', exposure: 'not_measured' },
    ]);
    expect((await read('Rumeguș de brad', chemical)).dusts).toEqual([
      { name: 'praf de lemn de brad', exposure: 'not_measured' },
    ]);
    expect((await read('Lipsa stingătorului cu pulbere')).dusts).toBeUndefined();
    const factors = [factor('Praf în depozit', chemical)];
    const saved = [{ name: 'azbest', exposure: 'above_limit' as const }];
    expect(await suggest({ factors }, { dusts: saved })).toEqual([]);
    expect(
      (await answered({ factors: [factor('Praf de ciment', chemical)] }, { dusts: saved })).dusts
    ).toEqual([...saved, { name: 'praf de ciment', exposure: 'not_measured' }]);
  });

  it('name chemical agents only where the factor is about exposure to them', async () => {
    expect(
      (await read('Contactul pielii cu substanțele de curățenie iritante')).chemicalAgents?.map(
        ({ name, exposure }) => [name, exposure]
      )
    ).toEqual([['detergenți și dezinfectanți', 'not_measured']]);
    expect((await read('Alunecare pe pardoseala cu detergent')).chemicalAgents).toBeUndefined();
    expect(
      (await read('Contact cu substanțe periculoase', chemical)).chemicalAgents
    ).toBeUndefined();
  });

  it('name a biological agent only when the factor does, with its legal group', async () => {
    expect(
      (await read('Infectare cu virusul hepatitei B sau C', { group: 'Factori de risc biologic' }))
        .biologicalAgents
    ).toEqual([
      { name: 'virusul hepatitei B', group: 3 },
      { name: 'virusul hepatitei C', group: 3 },
    ]);
    expect(
      (await read('Contact cu persoane bolnave', { group: 'Factori de risc biologic' }))
        .biologicalAgents
    ).toEqual([{ name: 'agenți biologici neidentificați', group: null }]);
  });

  it('tell petrol from diesel, and take diesel once from the factors and the substances', async () => {
    const factors = [factor('Inhalarea vaporilor de motorină', chemical)];
    const substances = [{ name: 'Motorină', classification: 'Carc. 2, H351' }];
    expect(
      (await answered({ factors, substances })).chemicalAgents?.map(({ name, carcinogenic }) => [
        name,
        carcinogenic,
      ])
    ).toEqual([['motorină', false]]);
  });

  it('name the radiation where the factor does', async () => {
    expect(await read('Radiații ultraviolete și infraroșii la sudură', environment)).toEqual({
      nonIonizingRadiation: true,
      nonIonizingRadiationKind: 'ultraviolete, infraroșii',
    });
    expect(await read('Radiații ionizante', environment)).toEqual({ ionizingRadiation: true });
    expect(await read('Radiații neionizante', environment)).toEqual({ nonIonizingRadiation: true });
  });
});

describe('the other sources', () => {
  it('reads collective protection from the technical measures, without the personal equipment', async () => {
    const factors = [
      factor('Altele', {
        measures: [
          { kind: 'technical', description: 'Montarea apărătorilor la mașini.' },
          { kind: 'technical', description: 'Ochelari de protecție.' },
          { kind: 'technical', description: 'Căști antifonice și dopuri de urechi.' },
          { kind: 'technical', description: 'Îmbrăcăminte de protecție, genunchiere.' },
          { kind: 'technical', description: 'Mănuși termorezistente la fiecare cuptor.' },
          { kind: 'technical', description: 'Antifoane pentru lucrul lângă mașini.' },
          { kind: 'organizational', description: 'Instruirea lucrătorilor.' },
          { kind: 'technical', description: 'Cărucioare pentru piese.' },
        ],
      }),
    ];
    expect(await suggest({ factors })).toEqual([
      {
        id: expect.any(String) as string,
        question: 'collectiveProtection',
        basis: 'technical_measures',
        answers: {
          collectiveProtection: 'Montarea apărătorilor la mașini; Cărucioare pentru piese',
        },
        evidence: ['Montarea apărătorilor la mașini.', 'Cărucioare pentru piese.'],
      },
    ]);
    expect(await suggest({ factors }, { collectiveProtection: 'hotă' })).toEqual([]);
  });

  it('offers the activities as the operations until they are answered', async () => {
    expect((await answered({ activities: ' Sudură electrică ' })).operations).toBe(
      'Sudură electrică'
    );
    expect(await suggest({ activities: 'Sudură' }, { operations: 'sudură' })).toEqual([]);
    expect(await suggest({ activities: '  ' })).toEqual([]);
  });

  it('adds the dangerous substances to the saved agents, reading their hazard statements', async () => {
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
      { name: 'Acid cianhidric', classification: 'Acute Tox. 2, H330' },
    ];
    expect((await answered({ substances }, { chemicalAgents: [saved] })).chemicalAgents).toEqual([
      saved,
      { ...saved, name: 'Benzină', exposure: 'not_measured', carcinogenic: true },
      { ...saved, name: 'Fenol', exposure: 'not_measured', absorbedThroughSkin: true },
      { ...saved, name: 'Acid cianhidric', exposure: 'not_measured' },
    ]);
    expect(await suggest({ substances: [substances[0]!] }, { chemicalAgents: [saved] })).toEqual(
      []
    );
  });
});

describe('any suggestion', () => {
  const idOf = async (description: string, saved: Partial<RiskSheetAnswers> = {}) =>
    (await suggest({ factors: [factor(description)] }, saved)).map(({ id }) => id);

  it('keeps its id over other answers, and changes it with the wording it was read from', async () => {
    const [id] = await idOf('Tăiere cu cuțitul');
    expect(id).toMatch(/^[0-9a-f]{16}$/);
    expect(await idOf('taiere cu cutitul', { risks: ['burn'], noise: 'none' })).toEqual([id]);
    expect(await idOf('Tăiere cu cuțitul de pâine')).not.toEqual([id]);
  });

  it('is left out where its answer is full', async () => {
    const dusts = Array.from({ length: 20 }, (_, i) => ({
      name: `fibre ${i}`,
      exposure: 'below_limit' as const,
    }));
    expect(await suggest({ factors: [factor('Praf de ciment')] }, { dusts })).toEqual([]);
  });

  const evaluated = sources({
    factors: [...officeEvaluation.factors, ...workshopEvaluation.factors],
    activities: 'a'.repeat(2000),
    substances: [{ name: 'D'.repeat(160), classification: null }],
  });

  it.each([undefined, ...riskSheetPresetKeys])(
    'over the preset %s is a valid update of one question that keeps the saved entries and is then no longer offered',
    async (preset) => {
      let saved = settledRiskSheetAnswers(
        answersOf(preset ? riskSheetPresets[preset].answers : {})
      );
      const offered = await riskSheetSuggestions(saved, evaluated);
      expect(new Set(offered.map(({ id }) => id)).size).toBe(offered.length);
      for (const { id } of offered) {
        const next = (await riskSheetSuggestions(saved, evaluated)).find((each) => each.id === id)!;
        const update = updateRiskSheetRequestSchema.parse(next.answers);
        expect(Object.keys(update)[0]).toBe(next.question);
        for (const [question, answer] of Object.entries(update)) {
          const before: unknown = saved[question as keyof RiskSheetAnswers];
          if (Array.isArray(before)) expect(answer).toEqual(expect.arrayContaining(before));
          if (question === 'otherRisks' && before && before !== notApplicableAnswer) {
            expect(answer).toContain(before);
          }
        }
        saved = settledRiskSheetAnswers({ ...saved, ...update });
      }
      expect(await riskSheetSuggestions(saved, evaluated)).toEqual([]);
    }
  );
});
