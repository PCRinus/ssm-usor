import { type FireInstallationKind, riskLevel, type StaffCategory } from '@ssm-usor/contracts';
import { describe, expect, it } from 'vitest';

import {
  buildDocumentContext,
  buildPartialDocumentContext,
  documentApplies,
  documentData,
  type DocumentFacts,
  documentGapConcerns,
  hasRiskEvaluator,
  missingDocumentData,
  quantityLabel,
  undecidedJobPositions,
  workersRepresentativeClash,
} from './context';
import { facts, officeId, workshopId } from './context.fixture';

describe('what is missing', () => {
  it('is nothing for complete facts', () => {
    expect(missingDocumentData(facts)).toEqual([]);
  });

  it('names every gap, in the order of the form', () => {
    expect(
      missingDocumentData({
        ...facts,
        organization: {
          ...facts.organization,
          legalName: '  ',
          representativeName: null,
          fireSafetyTechnicianName: null,
        },
        specialist: null,
        client: { ...facts.client, representativeRole: null, trainingDayTo: null },
        responsiblePersons: [
          {
            employeeId: null,
            fullName: 'A B',
            jobTitle: 'C',
            roles: ['first_aid'],
            currentEmployee: true,
            workplaceId: null,
          },
        ],
      })
    ).toEqual([
      'provider.legalName',
      'provider.representativeName',
      'specialist.name',
      'specialist.professionalTitle',
      'client.representativeRole',
      'client.trainingSchedule',
      'responsible.workplace_manager',
      'responsible.risk_evaluation_team',
      'responsible.imminent_danger',
    ]);
  });

  it('needs a position, and a decision on the equipment and the instructions of every position', () => {
    expect(missingDocumentData({ ...facts, jobPositions: [] })).toEqual(['positions.any']);
    const undecided = {
      ...facts,
      jobPositions: [
        { ...facts.jobPositions[0]!, needsProtectiveEquipment: null },
        { ...facts.jobPositions[1]!, needsInstructions: null },
      ],
    };
    expect(missingDocumentData(undecided)).toEqual([
      'positions.equipment',
      'positions.instructions',
    ]);
    expect(undecidedJobPositions(undecided)).toEqual([
      { id: '5d0f1a9e-2a6b-4c3d-8e7f-1a2b3c4d5e6f', name: 'Contabil', undecided: ['equipment'] },
      { id: '7c9e6679-7425-40de-944b-e07fc1f90ae7', name: 'Sudor', undecided: ['instructions'] },
    ]);
    expect(
      undecidedJobPositions(undecided, ['instructions']).map((position) => position.name)
    ).toEqual(['Sudor']);
    const undecidedEverywhere = {
      jobPositions: [
        {
          ...facts.jobPositions[0]!,
          needsProtectiveEquipment: null,
          needsInstructions: null,
          needsFireInstructions: null,
        },
      ],
    };
    expect(undecidedJobPositions(undecidedEverywhere)[0]!.undecided).toEqual([
      'equipment',
      'instructions',
    ]);
    expect(undecidedJobPositions(undecidedEverywhere, ['fire_instructions'])).toEqual([
      {
        id: '5d0f1a9e-2a6b-4c3d-8e7f-1a2b3c4d5e6f',
        name: 'Contabil',
        undecided: ['fire_instructions'],
      },
    ]);
  });

  it('stops the context from being built', () => {
    expect(() => buildDocumentContext({ ...facts, specialist: null })).toThrow(
      'Missing document data: specialist.name, specialist.professionalTitle'
    );
  });

  it('needs an interval for each category the client has posts in, and no other', () => {
    const withIntervals = (
      administrative: number | null,
      worker: number | null,
      categories: readonly StaffCategory[] = ['technical_administrative', 'execution']
    ) =>
      missingDocumentData({
        ...facts,
        jobPositions: facts.jobPositions.filter((position) =>
          categories.includes(position.staffCategory)
        ),
        client: {
          ...facts.client,
          administrativeTrainingIntervalMonths: administrative,
          workerTrainingIntervalMonths: worker,
        },
      }).includes('client.trainingSchedule');
    expect(withIntervals(12, 6)).toBe(false);
    expect(withIntervals(12, null)).toBe(true);
    expect(withIntervals(null, 6)).toBe(true);
    expect(withIntervals(12, null, ['technical_administrative'])).toBe(false);
    expect(withIntervals(null, 6, ['execution'])).toBe(false);
    expect(withIntervals(null, null, [])).toBe(false);
  });

  describe("workers' representatives", () => {
    const representative = (
      fullName: string,
      currentEmployee = true,
      employeeId: string | null = null
    ) => ({
      employeeId,
      fullName,
      jobTitle: 'Vânzător',
      roles: ['workers_representative' as const],
      currentEmployee,
      workplaceId: null,
    });
    const missing = (currentEmployeeCount: number, ...representatives: string[]) =>
      missingDocumentData({
        ...facts,
        currentEmployeeCount,
        responsiblePersons: [
          ...facts.responsiblePersons,
          ...representatives.map((name) => representative(name)),
        ],
      });

    it('are not asked for under 10 current employees', () => {
      expect(missing(9)).toEqual([]);
      expect(missing(9, 'Florin Cristian TALOȘ')).toEqual([]);
    });

    it('need one from 10 current employees, two from 50 and three from 101', () => {
      expect(missing(10)).toEqual(['responsible.workers_representative']);
      expect(missing(10, 'Ioana PETRE')).toEqual([]);
      expect(missing(50, 'Ioana PETRE')).toEqual(['responsible.workers_representatives_count']);
      expect(missing(50, 'Ioana PETRE', 'Mihai DOBRE')).toEqual([]);
      expect(missing(101, 'Ioana PETRE', 'Mihai DOBRE')).toEqual([
        'responsible.workers_representatives_count',
      ]);
      expect(missing(101, 'Ioana PETRE', 'Mihai DOBRE', 'Elena VASILE')).toEqual([]);
    });

    it('do not count once their employee has left', () => {
      expect(
        missingDocumentData({
          ...facts,
          currentEmployeeCount: 12,
          responsiblePersons: [...facts.responsiblePersons, representative('Ioana PETRE', false)],
        })
      ).toEqual(['responsible.workers_representative']);
    });

    it('cannot include the legal representative, however the name is typed', () => {
      expect(missing(12, 'Talos Florin-Cristian')).toEqual([
        'responsible.workers_representative_is_legal_representative',
      ]);
    });

    it('names the two people who clash', () => {
      const withClash = {
        ...facts,
        responsiblePersons: [...facts.responsiblePersons, representative('Talos Florin-Cristian ')],
      };
      expect(workersRepresentativeClash(withClash)).toEqual({
        representativeName: 'Talos Florin-Cristian',
        legalRepresentativeName: 'Florin Cristian TALOȘ',
      });
      expect(workersRepresentativeClash(facts)).toBeNull();
    });

    it('go by the linked employee once the representative is one, not by the name', () => {
      const owner = 'e1e1e1e1-0000-4000-8000-000000000009';
      const linked = {
        ...facts,
        currentEmployeeCount: 12,
        client: { ...facts.client, representativeEmployeeId: owner },
      };
      const namesake = representative(
        'Florin Cristian TALOȘ',
        true,
        'e1e1e1e1-0000-4000-8000-000000000010'
      );
      expect(
        workersRepresentativeClash({
          ...linked,
          responsiblePersons: [...facts.responsiblePersons, namesake],
        })
      ).toBeNull();
      expect(
        workersRepresentativeClash({
          ...linked,
          responsiblePersons: [
            ...facts.responsiblePersons,
            representative('F. C. Taloș', true, owner),
          ],
        })
      ).toEqual({
        representativeName: 'F. C. Taloș',
        legalRepresentativeName: 'Florin Cristian TALOȘ',
      });
      expect(
        missingDocumentData({
          ...linked,
          responsiblePersons: [...facts.responsiblePersons, namesake],
        })
      ).toEqual([]);
    });

    it('are still needed to generate a 1.5 again under 10 employees', () => {
      const again = (...representatives: string[]) =>
        missingDocumentData(
          {
            ...facts,
            currentEmployeeCount: 6,
            responsiblePersons: [
              ...facts.responsiblePersons,
              ...representatives.map((name) => representative(name)),
            ],
          },
          'decision_workers_representative'
        );
      expect(again()).toEqual(['responsible.workers_representative']);
      expect(again('Talos Florin-Cristian')).toEqual([
        'responsible.workers_representative_is_legal_representative',
      ]);
      expect(again('Ioana PETRE')).toEqual([]);
      expect(
        missingDocumentData({ ...facts, currentEmployeeCount: 6 }, 'decision_training')
      ).toEqual([]);
    });
  });

  it('needs the interval of a category whose posts nobody holds yet', () => {
    expect(
      missingDocumentData({
        ...facts,
        jobPositions: facts.jobPositions.map((position) => ({
          ...position,
          currentEmployeeCount: 0,
          currentEmployees: [],
        })),
        client: { ...facts.client, workerTrainingIntervalMonths: null },
      })
    ).toContain('client.trainingSchedule');
  });

  it('needs every position and the sensitive groups evaluated, with measures and their plan', () => {
    const [groups, sudor, contabil] = facts.riskEvaluations;
    expect(
      missingDocumentData({ ...facts, riskEvaluations: [groups!, { ...sudor!, factors: [] }] })
    ).toEqual(['positions.risk_evaluation']);
    const undecided = { ...facts.client, sensitiveGroupsState: 'undecided' as const };
    expect(
      missingDocumentData({ ...facts, client: undecided, riskEvaluations: [sudor!, contabil!] })
    ).toEqual(['risk_evaluations.sensitive_groups']);
    expect(
      missingDocumentData({
        ...facts,
        riskEvaluations: [{ ...groups!, factors: [] }, sudor!, contabil!],
      })
    ).toEqual(['risk_evaluations.sensitive_groups']);
    const declared = { ...facts.client, sensitiveGroupsState: 'none' as const };
    expect(
      missingDocumentData({ ...facts, client: declared, riskEvaluations: [sudor!, contabil!] })
    ).toEqual([]);
    const unmeasured = {
      ...groups!,
      factors: groups!.factors.map((factor) => ({ ...factor, measures: [] })),
    };
    expect(
      missingDocumentData({ ...facts, riskEvaluations: [unmeasured, sudor!, contabil!] })
    ).toEqual(['risk_evaluations.measures']);
    const unplanned = {
      ...contabil!,
      factors: contabil!.factors.map((factor) => ({ ...factor, deadline: null })),
    };
    expect(
      missingDocumentData({ ...facts, riskEvaluations: [groups!, sudor!, unplanned] })
    ).toEqual(['risk_evaluations.plan']);
  });
});

describe('the merge context', () => {
  const context = buildDocumentContext(facts);

  it('prints dates, years and trimmed names', () => {
    expect(context.issueDate).toBe('19.01.2026');
    expect(context.issueYear).toBe('2026');
    expect(context.followingYear).toBe('2027');
    expect(context.client.legalName).toBe('S.C. PIPETECH S.R.L.');
    expect(context.specialist).toEqual({
      name: 'Dan MARIN',
      professionalTitle: 'Evaluator de risc SSM',
    });
  });

  it('names the specialist as the risk evaluator while the organization has none', () => {
    expect(hasRiskEvaluator(facts)).toBe(false);
    expect(context.riskEvaluator).toEqual({
      name: 'Dan MARIN',
      professionalTitle: 'Evaluator de risc SSM',
      certificate: null,
    });
  });

  it("names the organization's risk evaluator, with the certificate only where there is one", () => {
    const named: DocumentFacts = {
      ...facts,
      organization: {
        ...facts.organization,
        riskEvaluatorName: ' Ing. Maria IONESCU ',
        riskEvaluatorTitle: 'evaluator de riscuri atestat',
        riskEvaluatorCertificate: '  ',
      },
    };
    expect(hasRiskEvaluator(named)).toBe(true);
    expect(missingDocumentData(named)).toEqual([]);
    expect(buildDocumentContext(named).riskEvaluator).toEqual({
      name: 'Ing. Maria IONESCU',
      professionalTitle: 'evaluator de riscuri atestat',
      certificate: null,
    });
    const certified = {
      ...named,
      organization: { ...named.organization, riskEvaluatorCertificate: 'seria A nr. 1842/2024' },
    };
    expect(buildDocumentContext(certified).riskEvaluator.certificate).toBe('seria A nr. 1842/2024');
    expect(buildDocumentContext(certified).specialist).toEqual(context.specialist);
  });

  it('does not count a risk evaluator named without a title', () => {
    const halfNamed: DocumentFacts = {
      ...facts,
      organization: { ...facts.organization, riskEvaluatorName: 'Ing. Maria IONESCU' },
    };
    expect(hasRiskEvaluator(halfNamed)).toBe(false);
    expect(buildDocumentContext(halfNamed).riskEvaluator.name).toBe('Dan MARIN');
  });

  it('puts people under the roles they hold', () => {
    expect(context.workplaceManagers).toEqual([
      { name: 'Florin Cristian TALOȘ', jobTitle: 'Administrator' },
      { name: 'Ioana PETRE', jobTitle: 'Șef de echipă' },
    ]);
    expect(context.evaluationTeam).toHaveLength(1);
    expect(context).not.toHaveProperty('workplaceManager');
  });

  it('names a person once, by the linked employee when the representative is one, else by name', () => {
    const owner = 'e1e1e1e1-0000-4000-8000-000000000009';
    const asEmployee = {
      employeeId: owner,
      fullName: 'Taloș Florin-Cristian',
      jobTitle: 'Tâmplar',
      roles: ['first_aid' as const],
      currentEmployee: true,
      workplaceId: null,
    };
    const byName = buildDocumentContext({
      ...facts,
      responsiblePersons: [...facts.responsiblePersons, asEmployee],
    });
    expect(byName.firstAiders.map((person) => person.name)).toEqual([
      'Florin Cristian TALOȘ',
      'Ioana PETRE',
    ]);
    const linked = buildDocumentContext({
      ...facts,
      client: { ...facts.client, representativeEmployeeId: owner },
      responsiblePersons: [...facts.responsiblePersons, asEmployee],
    });
    expect(linked.firstAiders.map((person) => person.name)).toEqual([
      'Florin Cristian TALOȘ',
      'Ioana PETRE',
    ]);
    const namesake = buildDocumentContext({
      ...facts,
      client: { ...facts.client, representativeEmployeeId: owner },
      responsiblePersons: [
        ...facts.responsiblePersons,
        { ...asEmployee, employeeId: 'e1e1e1e1-0000-4000-8000-000000000010' },
      ],
    });
    expect(namesake.firstAiders.map((person) => person.name)).toEqual([
      'Florin Cristian TALOȘ',
      'Ioana PETRE',
      'Taloș Florin-Cristian',
    ]);
  });

  it('names every holder of a role in a sentence that reads for one person or several', () => {
    expect(context.workplaceManagersText).toBe(
      'Florin Cristian TALOȘ, având funcția de Administrator, și Ioana PETRE, având funcția de Șef de echipă'
    );
    expect(context.workplaceManagersList).toBe(
      'Florin Cristian TALOȘ, Administrator; Ioana PETRE, Șef de echipă'
    );
    expect(context.firstAiderNames).toBe('Florin Cristian TALOȘ și Ioana PETRE');
    expect(context.imminentDangerText).toBe(
      'Florin Cristian TALOȘ, având funcția de Administrator, și Ioana PETRE, având funcția de Șef de echipă'
    );

    const third: DocumentFacts['responsiblePersons'][number] = {
      employeeId: null,
      fullName: 'Dan RUS',
      jobTitle: 'Magaziner',
      roles: ['workplace_manager', 'first_aid', 'imminent_danger'],
      currentEmployee: true,
      workplaceId: null,
    };
    const three = buildDocumentContext({
      ...facts,
      responsiblePersons: [...facts.responsiblePersons, third],
    });
    expect(three.firstAiderNames).toBe('Florin Cristian TALOȘ, Ioana PETRE și Dan RUS');
    expect(three.imminentDangerText).toBe(
      'Florin Cristian TALOȘ, având funcția de Administrator, Ioana PETRE, având funcția de Șef de echipă, și Dan RUS, având funcția de Magaziner'
    );
    expect(three.workplaceManagersList).toBe(
      'Florin Cristian TALOȘ, Administrator; Ioana PETRE, Șef de echipă; Dan RUS, Magaziner'
    );

    const one = buildDocumentContext({
      ...facts,
      responsiblePersons: facts.responsiblePersons.slice(0, 1),
    });
    expect(one.workplaceManagersText).toBe('Florin Cristian TALOȘ, având funcția de Administrator');
    expect(one.workplaceManagersList).toBe('Florin Cristian TALOȘ, Administrator');
    expect(one.firstAiderNames).toBe('Florin Cristian TALOȘ');
  });

  it('chooses how the workplace managers act in imminent danger', () => {
    const wording = (...roles: DocumentFacts['responsiblePersons'][number]['roles'][]) => {
      const built = buildDocumentContext({
        ...facts,
        responsiblePersons: roles.map((personRoles, index) => ({
          employeeId: null,
          fullName: `Persoana ${index + 1}`,
          jobTitle: 'Administrator',
          roles: [...personRoles, 'first_aid', 'risk_evaluation_team'],
          currentEmployee: true,
          workplaceId: null,
        })),
      });
      const chosen = [
        built.workplaceManagersAssumeImminentDanger && 'assume',
        built.workplaceManagersAssumeAndDesignateImminentDanger && 'assume and designate',
        built.workplaceManagersDesignateAlongsideImminentDanger && 'designate alongside',
        built.workplaceManagersAssignImminentDanger && 'assign',
        built.workplaceManagersDesignateImminentDanger && 'designate',
      ].filter(Boolean);
      expect(chosen).toHaveLength(1);
      return [chosen[0], built.imminentDangerOthersText, built.imminentDangerManagerNames];
    };
    const both = ['workplace_manager', 'imminent_danger'] as const;

    expect(context.workplaceManagersAssumeImminentDanger).toBe(true);
    expect(wording([...both])).toEqual(['assume', null, null]);
    expect(wording([...both], [...both])).toEqual(['assume', null, null]);
    expect(wording([...both], ['imminent_danger'])).toEqual([
      'assume and designate',
      'Persoana 2, având funcția de Administrator',
      null,
    ]);
    expect(wording([...both], [...both], ['imminent_danger'], ['imminent_danger'])).toEqual([
      'assume and designate',
      'Persoana 3, având funcția de Administrator, și Persoana 4, având funcția de Administrator',
      null,
    ]);
    expect(wording(['workplace_manager'], ['imminent_danger'])).toEqual(['designate', null, null]);
    expect(wording(['workplace_manager'], ['workplace_manager'], ['imminent_danger'])).toEqual([
      'designate',
      null,
      null,
    ]);
    expect(wording([...both], ['workplace_manager'])).toEqual(['assign', null, 'Persoana 1']);
    expect(wording([...both], [...both], ['workplace_manager'])).toEqual([
      'assign',
      null,
      'Persoana 1 și Persoana 2',
    ]);
    expect(wording([...both], ['workplace_manager'], ['imminent_danger'])).toEqual([
      'designate alongside',
      'Persoana 3, având funcția de Administrator',
      'Persoana 1',
    ]);
    expect(
      wording([...both], [...both], ['workplace_manager'], ['imminent_danger'], ['imminent_danger'])
    ).toEqual([
      'designate alongside',
      'Persoana 4, având funcția de Administrator, și Persoana 5, având funcția de Administrator',
      'Persoana 1 și Persoana 2',
    ]);
  });

  it('words the training schedule', () => {
    expect(context.training).toEqual({
      periodicDuration: '2\u00a0ore',
      intervalPhrase: 'se stabilesc următoarele intervale de timp',
      administrative: true,
      worker: true,
      administrativeFrequency: 'SEMESTRIAL',
      administrativeMonths: 'lunile februarie și august',
      workerFrequency: 'TRIMESTRIAL',
      workerMonths: 'lunile februarie, mai, august și noiembrie',
      exceptions: [
        {
          name: 'Sudor',
          frequency: 'LA 2 LUNI',
          months: 'lunile februarie, aprilie, iunie, august, octombrie și decembrie',
        },
      ],
      dayFrom: 2,
      dayTo: 7,
    });
    const other = buildDocumentContext({
      ...facts,
      client: {
        ...facts.client,
        periodicTrainingMinutes: 60,
        administrativeTrainingIntervalMonths: 12,
        workerTrainingIntervalMonths: 2,
        trainingFirstMonth: 9,
      },
    });
    expect(other.training.periodicDuration).toBe('1\u00a0oră');
    expect(
      buildDocumentContext({ ...facts, client: { ...facts.client, periodicTrainingMinutes: 90 } })
        .training.periodicDuration
    ).toBe('1\u00a0oră și 30\u00a0de\u00a0minute');
    expect(other.training.administrativeFrequency).toBe('ANUAL');
    expect(other.training.administrativeMonths).toBe('luna septembrie');
    expect(other.training.workerFrequency).toBe('LA 2 LUNI');
    expect(other.training.workerMonths).toBe(
      'lunile ianuarie, martie, mai, iulie, septembrie și noiembrie'
    );

    const late = buildDocumentContext({
      ...facts,
      client: { ...facts.client, workerTrainingIntervalMonths: 6, trainingFirstMonth: 11 },
    });
    expect(late.training.workerFrequency).toBe('SEMESTRIAL');
    expect(late.training.workerMonths).toBe('lunile mai și noiembrie');
    expect(late.training.administrativeMonths).toBe('lunile mai și noiembrie');
  });

  it('starts the training days on one every planned month has', () => {
    const dayFrom = (trainingFirstMonth: number) =>
      buildDocumentContext({
        ...facts,
        jobPositions: facts.jobPositions.map((position) => ({
          ...position,
          trainingIntervalMonths: null,
        })),
        client: {
          ...facts.client,
          administrativeTrainingIntervalMonths: 6,
          workerTrainingIntervalMonths: 6,
          trainingFirstMonth,
          trainingDayFrom: 31,
          trainingDayTo: 31,
        },
      }).training.dayFrom;
    expect([dayFrom(1), dayFrom(2), dayFrom(4)]).toEqual([31, 28, 30]);
  });

  it('states the positions trained at an interval of their own', () => {
    const first = facts.jobPositions[0];
    const rest = facts.jobPositions
      .slice(1)
      .map((position) => ({ ...position, trainingIntervalMonths: null }));
    const withInterval = (trainingIntervalMonths: number) =>
      buildDocumentContext({
        ...facts,
        jobPositions: [{ ...first!, trainingIntervalMonths }, ...rest],
      }).training;
    expect(withInterval(1).exceptions).toEqual([
      {
        name: first!.name,
        frequency: 'LUNAR',
        months:
          'lunile ianuarie, februarie, martie, aprilie, mai, iunie, iulie, august, septembrie, octombrie, noiembrie și decembrie',
      },
    ]);
    const ofCategory =
      first!.staffCategory === 'execution'
        ? facts.client.workerTrainingIntervalMonths
        : facts.client.administrativeTrainingIntervalMonths;
    expect(withInterval(ofCategory!).exceptions).toEqual([]);
  });

  it('prints only the categories the client has posts in', () => {
    const only = (category: StaffCategory) =>
      facts.jobPositions.filter((position) => position.staffCategory === category);
    const administrativeOnly = buildDocumentContext({
      ...facts,
      jobPositions: only('technical_administrative'),
    });
    expect(administrativeOnly.training.worker).toBe(false);
    expect(administrativeOnly.training.intervalPhrase).toBe(
      'se stabilește următorul interval de timp'
    );
    expect(administrativeOnly.training).not.toHaveProperty('workerFrequency');

    const workerOnly = buildDocumentContext({
      ...facts,
      jobPositions: only('execution'),
      client: { ...facts.client, administrativeTrainingIntervalMonths: null },
    });
    expect(workerOnly.training.administrative).toBe(false);
    expect(workerOnly.training).not.toHaveProperty('administrativeFrequency');
  });

  it('numbers the decisions from the first number, and only the decisions', () => {
    expect(documentData(context, 'decision_training')).toMatchObject({ decisionNumber: 5 });
    expect(documentData(context, 'decision_imminent_danger')).toMatchObject({ decisionNumber: 8 });
    expect(documentData(context, 'control_regulation')).not.toHaveProperty('decisionNumber');
    expect(documentData(context, 'decision_training')).not.toHaveProperty('decisionNumbers');
  });

  it('gives the hiring test every active question, numbered, lettered and keyed, and no other document', () => {
    const data = documentData(context, 'test_hiring');
    expect(data.test).toEqual({
      code: 'TASSM',
      title: 'Test de verificare a cunoștințelor la angajare (TASSM)',
    });
    const questions = data.questions as { number: number; text: string; key: string }[];
    expect(questions).toHaveLength(10);
    expect(questions[2]).toEqual({
      number: 3,
      text: 'Care dintre următoarele obligații privind securitatea și sănătatea în muncă vă revin?',
      options: [
        { letter: 'a', text: 'răspunsul corect, conform legii;' },
        { letter: 'b', text: 'tot un răspuns corect;' },
        { letter: 'c', text: 'alt răspuns greșit.' },
      ],
      key: 'A, B',
      keyLabels: 'a), b)',
    });
    expect(questions[0]!.key).toBe('A');
    expect(documentData(context, 'decision_training')).not.toHaveProperty('questions');
    expect(documentData(context, 'decision_training')).not.toHaveProperty('knowledgeTests');
  });

  it('lists every position for the table of posts, and the equipped ones with their entries', () => {
    expect(context.positions).toEqual([
      {
        name: 'Contabil',
        activities: '—',
        staffCategory: 'Tehnico-administrativ',
        workZone: 'Birou',
        workZoneLine: true,
        workZoneOrDash: 'Birou',
        intervalLabel: 'la 6 luni',
        trainingDuration: '2\u00a0ore',
      },
      {
        name: 'Sudor',
        activities: 'Sudură electrică și autogenă.',
        staffCategory: 'Execuție',
        workZone: '',
        workZoneLine: false,
        workZoneOrDash: '—',
        intervalLabel: 'la 2 luni',
        trainingDuration: '2\u00a0ore',
      },
    ]);
    expect(context.equippedPositions).toEqual([
      {
        ...context.positions[1],
        equipment: [
          {
            risk: 'Radiații, împroșcare (față, ochi)',
            item: 'Mască de sudură',
            quantityLabel: '1 buc. / 24 de luni',
            allocationLabel: 'Inventar de secție',
          },
          {
            risk: 'Căldură, foc (mâini)',
            item: 'Mănuși de sudor',
            quantityLabel: '2 buc. / 1 lună',
            allocationLabel: 'Inventar personal',
          },
          {
            risk: 'Pulberi',
            item: 'Mască de unică folosință',
            quantityLabel: '50 buc.',
            allocationLabel: 'Consum',
          },
        ],
      },
    ]);
  });

  it('names the positions without equipment, all of them when none is equipped', () => {
    expect(context.unequippedPositionsText).toBe('postul de lucru Contabil');
    expect(context.hasEquippedPositions).toBe(true);
    const [contabil, sudor] = facts.jobPositions;
    const withPositions = (jobPositions: (typeof facts)['jobPositions']) =>
      buildDocumentContext({ ...facts, jobPositions });
    expect(
      withPositions([contabil!, { ...contabil!, name: 'Șofer' }, sudor!]).unequippedPositionsText
    ).toBe('posturile de lucru Contabil și Șofer');
    expect(withPositions([sudor!]).unequippedPositionsText).toBeNull();
    const none = withPositions([contabil!, { ...contabil!, name: 'Șofer' }]);
    expect(none.unequippedPositionsText).toBe('posturile de lucru Contabil și Șofer');
    expect(none.hasEquippedPositions).toBe(false);
    expect(withPositions([contabil!]).unequippedPositionsText).toBe('postul de lucru Contabil');
  });

  it('counts the months of an equipment entry as Romanian counts them', () => {
    expect(
      [1, 2, 19, 20, 21, 101, 120].map((durationMonths) =>
        quantityLabel({ quantity: 2, durationMonths })
      )
    ).toEqual([
      '2 buc. / 1 lună',
      '2 buc. / 2 luni',
      '2 buc. / 19 luni',
      '2 buc. / 20 de luni',
      '2 buc. / 21 de luni',
      '2 buc. / 101 luni',
      '2 buc. / 120 de luni',
    ]);
    expect(quantityLabel({ quantity: 20, durationMonths: null })).toBe('20 buc.');
  });

  it('annexes the modules the positions apply, each once, by group and title, with their versions', () => {
    expect(context.annexes).toEqual([
      {
        number: 1,
        title: 'Activități de birou',
        versionId: 'b0b0b0b0-0000-4000-8000-000000000002',
        versionDate: '26.09.2026',
      },
      {
        number: 2,
        title: 'Sudură oxiacetilenică',
        versionId: 'b0b0b0b0-0000-4000-8000-000000000001',
        versionDate: '25.09.2026',
      },
    ]);
    expect(context.noAnnexes).toBe(false);
    const none = buildDocumentContext({
      ...facts,
      jobPositions: facts.jobPositions.map((position) => ({
        ...position,
        needsInstructions: true,
        instructions: [],
      })),
    });
    expect([none.annexes, none.noAnnexes]).toEqual([[], true]);
  });

  it('has nobody train themself in the themes: the representative steps in, then the provider', () => {
    const owner = 'e1e1e1e1-0000-4000-8000-000000000009';
    const onePerson = {
      ...facts,
      jobPositions: facts.jobPositions.map((position) =>
        position.staffCategory === 'execution'
          ? { ...position, currentEmployees: [{ employeeId: owner, fullName: 'Ioana PETRE' }] }
          : position
      ),
    };
    const trainerOf = (built: ReturnType<typeof buildDocumentContext>) =>
      built.themes!.positions.find((position) => position.name === 'Sudor')!.trainer;
    expect(
      trainerOf(
        buildDocumentContext({
          ...onePerson,
          responsiblePersons: facts.responsiblePersons.filter(
            (person) => person.fullName !== 'Ioana PETRE'
          ),
        })
      )
    ).toBe('Florin Cristian TALOȘ – conducătorul locului\u00a0de\u00a0muncă');
    const headAlone = {
      ...onePerson,
      responsiblePersons: facts.responsiblePersons.map((person) =>
        person.fullName === 'Ioana PETRE' ? { ...person, employeeId: owner } : person
      ),
    };
    expect(
      trainerOf(
        buildDocumentContext({
          ...headAlone,
          responsiblePersons: headAlone.responsiblePersons.map((person) =>
            person.fullName === 'Florin Cristian TALOȘ'
              ? { ...person, roles: person.roles.filter((role) => role !== 'workplace_manager') }
              : person
          ),
        })
      )
    ).toBe('Florin Cristian TALOȘ – Administrator');
    expect(
      trainerOf(
        buildDocumentContext({
          ...headAlone,
          client: {
            ...facts.client,
            representativeName: 'Ioana Petre',
            representativeEmployeeId: owner,
          },
          responsiblePersons: headAlone.responsiblePersons.map((person) =>
            person.fullName === 'Florin Cristian TALOȘ'
              ? { ...person, roles: person.roles.filter((role) => role !== 'workplace_manager') }
              : person
          ),
        })
      )
    ).toBe('S.C. SERVICIU EXTERN DEMO S.R.L. – Dan MARIN');
    const unrepresented = buildPartialDocumentContext(
      {
        ...headAlone,
        client: { ...facts.client, representativeName: null, representativeRole: null },
        responsiblePersons: headAlone.responsiblePersons.map((person) =>
          person.fullName === 'Florin Cristian TALOȘ'
            ? { ...person, roles: person.roles.filter((role) => role !== 'workplace_manager') }
            : person
        ),
      },
      'training_themes'
    );
    expect(
      unrepresented.themes?.positions.find((position) => position.name === 'Sudor')?.trainer
    ).toBe('S.C. SERVICIU EXTERN DEMO S.R.L. – Dan MARIN');
  });

  it('dates a module version by the Romanian calendar day, past midnight there while it is still the day before in UTC', () => {
    const late = buildDocumentContext({
      ...facts,
      jobPositions: facts.jobPositions.map((position) => ({
        ...position,
        instructions: position.instructions.map((module) => ({
          ...module,
          version: { ...module.version, createdAt: '2026-09-25T21:06:00+00:00' },
        })),
      })),
    });
    expect(late.annexes.map((annex) => annex.versionDate)).toEqual(['26.09.2026', '26.09.2026']);
  });

  it('switches the branding line', () => {
    expect(context.branding).toBe(true);
    expect(buildDocumentContext({ ...facts, branding: false }).branding).toBe(false);
  });

  it("gives the training material the evaluations' unacceptable factors as the unit's risks", () => {
    expect(context.unitRisks).toHaveLength(8);
    expect(context.unitRisks[0]).toEqual({
      risk: 'Electrocutare prin atingere indirectă, la defectarea împământării unui echipament.',
      measure:
        '– Măsurarea anuală a rezistenței prizei de pământ (buletin PRAM).\n– Anunțarea imediată a conducătorului locului de muncă la orice defect electric.',
    });
    expect([context.hasUnitRisks, context.noUnitRisks]).toEqual([true, false]);
    const acceptable = buildDocumentContext({
      ...facts,
      riskEvaluations: facts.riskEvaluations.map((evaluation) => ({
        ...evaluation,
        factors: evaluation.factors.filter(
          (factor) => riskLevel(factor.gravityClass, factor.probabilityClass) <= 3
        ),
      })),
    });
    expect([acceptable.unitRisks, acceptable.hasUnitRisks, acceptable.noUnitRisks]).toEqual([
      [],
      false,
      true,
    ]);
  });

  it('presents the unit and its evaluations for the risk assessment and the prevention plan', () => {
    expect(context.riskAssessment.unit).toEqual({
      activity: '2562 – Fabricarea articolelor de feronerie',
      employeeCount: 6,
      workplaces: [
        { label: 'Sediu social', address: 'București, Sector 1, Calea Victoriei 122A' },
        {
          label: 'Punct de lucru „Atelier Ghiroda”',
          address: 'Ghiroda, județul Timiș, Str. Industriilor 4',
        },
      ],
      noWorkplaces: false,
    });
    expect(
      context.riskAssessment.evaluations.map((evaluation) => [evaluation.roman, evaluation.heading])
    ).toEqual([
      ['I', 'LOCUL DE MUNCĂ: BIROU, POSTUL DE LUCRU: CONTABIL'],
      ['II', 'POSTUL DE LUCRU: SUDOR'],
      [
        'III',
        'GRUPURI SENSIBILE LA RISCURI SPECIFICE (FEMEI GRAVIDE, LĂUZE SAU FEMEI CARE ALĂPTEAZĂ, TINERI, PERSOANE CU DIZABILITĂȚI)',
      ],
    ]);
    expect(context.riskAssessment.globalLevel).toBe('3,15');
  });
});

describe('the training themes', () => {
  const { themes } = buildDocumentContext(facts);

  it('cite the own instructions revision and the titles it annexes', () => {
    expect(themes!.ownInstructionsRevision).toEqual({
      id: 'd0d0d0d0-0000-4000-8000-000000000001',
      number: 2,
      versionIds: ['b0b0b0b0-0000-4000-8000-000000000002', 'b0b0b0b0-0000-4000-8000-000000000001'],
    });
    expect(themes!.annexTitles).toBe(
      'I.P.S.S.M. Activități de birou; I.P.S.S.M. Sudură oxiacetilenică'
    );
  });

  it('give every position its work zone, or the client without one, its trainer, its modules, its interval and its sessions', () => {
    expect(
      themes!.positions.map(({ sessions, ...position }) => ({
        ...position,
        months: sessions.map((session) => session.month),
      }))
    ).toEqual([
      {
        name: 'Contabil',
        workZone: 'Birou',
        trainer: 'S.C. SERVICIU EXTERN DEMO S.R.L. – Dan MARIN',
        modules: [{ citation: 'I.P.S.S.M. Activități de birou, Art.\u00a01\u00a0–\u00a012' }],
        intervalLabel: '6 luni',
        months: ['FEBRUARIE', 'AUGUST'],
      },
      {
        name: 'Sudor',
        workZone: 'S.C. PIPETECH S.R.L.',
        trainer: 'Florin Cristian TALOȘ și Ioana PETRE – conducătorii locurilor\u00a0de\u00a0muncă',
        modules: [
          { citation: 'I.P.S.S.M. Activități de birou, Art.\u00a01\u00a0–\u00a012' },
          { citation: 'I.P.S.S.M. Sudură oxiacetilenică, Art.\u00a01\u00a0–\u00a031' },
        ],
        intervalLabel: '2 luni',
        months: ['FEBRUARIE', 'APRILIE', 'IUNIE', 'AUGUST', 'OCTOMBRIE', 'DECEMBRIE'],
      },
    ]);
    expect(themes!.positions[0]!.sessions).toEqual([
      {
        month: 'FEBRUARIE',
        content:
          'I.P.S.S.M. Art.\u00a01\u00a0–\u00a0159; I.P.S.S.M. Activități de birou, Art.\u00a01\u00a0–\u00a012',
        duration: '120 min',
      },
      {
        month: 'AUGUST',
        content:
          'I.P.S.S.M. Art.\u00a0160\u00a0–\u00a0290; I.P.S.S.M. Activități de birou, Art.\u00a01\u00a0–\u00a012',
        duration: '120 min',
      },
    ]);
  });

  it('leave out a module the own instructions revision does not annex', () => {
    const behind = buildDocumentContext({
      ...facts,
      ownInstructions: {
        ...facts.ownInstructions!,
        annexes: facts.ownInstructions!.annexes.slice(0, 1),
      },
    }).themes!;
    expect(behind.annexTitles).toBe('I.P.S.S.M. Activități de birou');
    expect(behind.positions[1]!.modules).toEqual([
      { citation: 'I.P.S.S.M. Activități de birou, Art.\u00a01\u00a0–\u00a012' },
    ]);
  });

  it('are absent without an own instructions revision, and the themes alone then refuse', () => {
    const without = { ...facts, ownInstructions: null };
    expect(missingDocumentData(without)).toEqual([]);
    expect(missingDocumentData(without, 'own_instructions')).toEqual([]);
    expect(missingDocumentData(without, 'training_themes')).toEqual(['documents.own_instructions']);
    expect(missingDocumentData(facts, 'training_themes')).toEqual([]);
    const context = buildDocumentContext(without);
    expect(context).not.toHaveProperty('themes');
    expect(documentData(context, 'own_instructions')).not.toHaveProperty('themes');
    expect(buildPartialDocumentContext(without, 'training_themes')).not.toHaveProperty('themes');
  });
});

describe('decision 1.5', () => {
  const withRepresentatives = {
    ...facts,
    currentEmployeeCount: 12,
    responsiblePersons: [
      ...facts.responsiblePersons,
      {
        employeeId: null,
        fullName: 'Mihai DOBRE ',
        jobTitle: 'Vânzător',
        roles: ['workers_representative' as const],
        currentEmployee: true,
        workplaceId: null,
      },
      {
        employeeId: null,
        fullName: 'Radu ENE',
        jobTitle: 'Vânzător',
        roles: ['workers_representative' as const],
        currentEmployee: false,
        workplaceId: null,
      },
    ],
  };

  it('belongs in the set from 10 current employees', () => {
    const at = (currentEmployeeCount: number) => ({
      currentEmployeeCount,
      hasParticipants: false,
      workplaces: [],
    });
    expect(documentApplies(at(9), 'decision_workers_representative')).toBe(false);
    expect(documentApplies(at(10), 'decision_workers_representative')).toBe(true);
    expect(documentApplies(at(0), 'decision_training')).toBe(true);
  });

  it('names the representatives who are still employees, and the cover lists it', () => {
    const context = buildDocumentContext(withRepresentatives);
    expect(context.workersRepresentatives).toEqual([{ name: 'Mihai DOBRE', jobTitle: 'Vânzător' }]);
    expect(context.workersRepresentativesLead).toBe('următorul angajat');
    expect(context.workersRepresentativeDecision).toBe(true);
    expect(documentData(context, 'decision_workers_representative')).toMatchObject({
      decisionNumber: 9,
    });
  });

  it('is left off the cover under 10 current employees, unless it was generated', () => {
    expect(buildDocumentContext(facts).workersRepresentativeDecision).toBe(false);
    expect(
      buildDocumentContext({ ...facts, workersRepresentativeDecisionGenerated: true })
        .workersRepresentativeDecision
    ).toBe(true);
  });
});

describe('a person named for two workplaces', () => {
  type ResponsiblePerson = DocumentFacts['responsiblePersons'][number];
  const [administrator, teamLeader] = facts.responsiblePersons as [
    ResponsiblePerson,
    ResponsiblePerson,
  ];
  const twice = (second: Partial<ResponsiblePerson>) =>
    buildDocumentContext({
      ...facts,
      responsiblePersons: [
        { ...administrator, workplaceId: workshopId },
        teamLeader,
        { ...administrator, workplaceId: officeId, ...second },
      ],
    });
  const once = buildDocumentContext(facts);
  const sameName = twice({});
  const otherSpelling = twice({ fullName: '  florin  cristian   TALOS ', jobTitle: 'Director' });

  it.each([
    ['under the same name', sameName],
    ['under a spelling that differs only in case, spaces and diacritics', otherSpelling],
  ])('is printed once among the workplace managers %s, with the first job title', (_, context) => {
    expect(context.workplaceManagers).toEqual(once.workplaceManagers);
    expect(context.workplaceManagersText).toBe(once.workplaceManagersText);
    expect(context.workplaceManagersList).toBe(
      'Florin Cristian TALOȘ, Administrator; Ioana PETRE, Șef de echipă'
    );
    expect(context.evaluationTeam).toEqual(once.evaluationTeam);
    expect(context.imminentDangerText).toBe(once.imminentDangerText);
  });

  it('is a first aider once', () => {
    expect(otherSpelling.firstAiders).toEqual([
      { name: 'Florin Cristian TALOȘ', jobTitle: 'Administrator' },
      { name: 'Ioana PETRE', jobTitle: 'Șef de echipă' },
    ]);
    expect(otherSpelling.firstAiderNames).toBe('Florin Cristian TALOȘ și Ioana PETRE');
  });

  it('trains the workers once', () => {
    expect(otherSpelling.themes!.positions.map((position) => position.trainer)).toEqual(
      once.themes!.positions.map((position) => position.trainer)
    );
  });

  it('words imminent danger as one row of that person does', () => {
    const wordingOf = (context: ReturnType<typeof buildDocumentContext>) => ({
      assume: context.workplaceManagersAssumeImminentDanger,
      assumeAndDesignate: context.workplaceManagersAssumeAndDesignateImminentDanger,
      designateAlongside: context.workplaceManagersDesignateAlongsideImminentDanger,
      assign: context.workplaceManagersAssignImminentDanger,
      designate: context.workplaceManagersDesignateImminentDanger,
      others: context.imminentDangerOthersText,
      managerNames: context.imminentDangerManagerNames,
    });
    const managerOnly = { ...teamLeader, roles: ['workplace_manager' as const] };
    const notManager = { roles: ['imminent_danger' as const, 'first_aid' as const] };
    const people = (...rows: ResponsiblePerson[]) =>
      wordingOf(buildDocumentContext({ ...facts, responsiblePersons: rows }));

    expect(wordingOf(sameName)).toEqual(wordingOf(once));
    expect(people(administrator, administrator, managerOnly)).toEqual(
      people(administrator, managerOnly)
    );
    expect(people(administrator, managerOnly)).toMatchObject({
      assign: true,
      managerNames: 'Florin Cristian TALOȘ',
    });
    expect(
      people(administrator, { ...teamLeader, ...notManager }, { ...teamLeader, ...notManager })
    ).toEqual(people(administrator, { ...teamLeader, ...notManager }));
    expect(people(administrator, { ...teamLeader, ...notManager })).toMatchObject({
      assumeAndDesignate: true,
      others: 'Ioana PETRE, având funcția de Șef de echipă',
    });
  });
});

describe('a document generated again', () => {
  const gapsOutsideTheCover: DocumentFacts = {
    ...facts,
    client: { ...facts.client, trainingDayTo: null },
    responsiblePersons: [],
    jobPositions: facts.jobPositions.map((position) => ({
      ...position,
      needsProtectiveEquipment: null,
      needsInstructions: null,
    })),
    riskEvaluations: [],
  };

  it('is built without what each gap covers, and with everything else', () => {
    expect(missingDocumentData(gapsOutsideTheCover, 'cover_decisions')).toEqual([
      'client.trainingSchedule',
      'responsible.workplace_manager',
      'responsible.first_aid',
      'responsible.risk_evaluation_team',
      'responsible.imminent_danger',
      'positions.equipment',
      'positions.instructions',
      'positions.risk_evaluation',
      'risk_evaluations.sensitive_groups',
    ]);
    const context = buildPartialDocumentContext(gapsOutsideTheCover, 'cover_decisions');
    expect(Object.keys(context).sort()).toEqual([
      'branding',
      'client',
      'decisionNumbers',
      'followingYear',
      'issueDate',
      'issueYear',
      'knowledgeTests',
      'positions',
      'provider',
      'riskEvaluator',
      'specialist',
      'training',
      'workersRepresentativeDecision',
      'workersRepresentatives',
      'workersRepresentativesLead',
    ]);
    expect(context.client).toEqual(buildDocumentContext(facts).client);
    expect(context.training).not.toHaveProperty('dayTo');
    expect(context.training).toMatchObject({ periodicDuration: '2\u00a0ore', dayFrom: 2 });
    expect(context.positions?.[0]).toHaveProperty('intervalLabel');
    expect(context.positions?.[0]).toHaveProperty('trainingDuration', '2\u00a0ore');
  });

  it('keeps the cover listing decision 1.5 whoever represents the workers', () => {
    const unrepresented = { ...facts, currentEmployeeCount: 12 };
    expect(missingDocumentData(unrepresented)).toEqual(['responsible.workers_representative']);
    const context = buildPartialDocumentContext(unrepresented, 'cover_decisions');
    expect(context.workersRepresentativeDecision).toBe(true);
    expect(context).not.toHaveProperty('workersRepresentatives');
  });

  it('is equal to the whole context when nothing is missing', () => {
    expect(buildPartialDocumentContext(facts, 'training_themes')).toEqual(
      buildDocumentContext(facts)
    );
  });

  it('is concerned by a gap only in a name it prints', () => {
    const cover = ['branding', 'client', 'provider', 'workersRepresentativeDecision'];
    expect(documentGapConcerns('client.trainingSchedule', cover)).toBe(false);
    expect(documentGapConcerns('responsible.workers_representative', cover)).toBe(false);
    expect(documentGapConcerns('positions.equipment', cover)).toBe(false);
    expect(documentGapConcerns('provider.legalName', cover)).toBe(true);
    expect(documentGapConcerns('client.trainingSchedule', ['client', 'positions'])).toBe(true);
    expect(documentGapConcerns('risk_evaluations.plan', ['riskAssessment'])).toBe(true);
    expect(documentGapConcerns('documents.own_instructions', ['client', 'positions'])).toBe(false);
  });
});

describe('the annex on the electronic signature', () => {
  it('belongs in the set once the client has someone who signs in the portal', () => {
    const typeKey = 'signing_regulation_annex';
    expect(
      documentApplies({ currentEmployeeCount: 40, hasParticipants: false, workplaces: [] }, typeKey)
    ).toBe(false);
    expect(
      documentApplies({ currentEmployeeCount: 1, hasParticipants: true, workplaces: [] }, typeKey)
    ).toBe(true);
  });
});

describe('the fire-safety documents asked by headcount', () => {
  const shop = { id: 'shop', officeHasActivity: true };
  const office = { id: 'office', officeHasActivity: false };
  const at = (
    currentEmployeeCount: number,
    installations: { workplaceId: string; kind: FireInstallationKind }[] = []
  ) => ({
    currentEmployeeCount,
    hasParticipants: false,
    workplaces: [shop, office],
    fireSafety: {
      installations: installations.map((installation) => ({
        ...installation,
        description: null,
        maintainer: null,
        lastCheckOn: null,
        nextCheckOn: null,
      })),
    },
  });

  it('give every client the maintenance and check schedules', () => {
    expect(documentApplies(at(1), 'fire_maintenance_schedules')).toBe(true);
    expect(documentApplies(at(10), 'fire_maintenance_schedules')).toBe(true);
  });

  it('give the installation register from ten employees, or below with an installation it keeps', () => {
    const register = 'fire_installation_register';
    expect(documentApplies(at(10), register)).toBe(true);
    expect(documentApplies(at(9), register)).toBe(false);
    expect(
      documentApplies(at(9, [{ workplaceId: 'shop', kind: 'interior_hydrants' }]), register)
    ).toBe(true);
    expect(documentApplies(at(9, [{ workplaceId: 'shop', kind: 'gas_detection' }]), register)).toBe(
      true
    );
    expect(
      documentApplies(
        at(9, [
          { workplaceId: 'shop', kind: 'emergency_lighting' },
          { workplaceId: 'shop', kind: 'lightning_protection' },
          { workplaceId: 'shop', kind: 'other' },
        ]),
        register
      )
    ).toBe(false);
  });

  it('leave out an installation on an office the set does not list, or on an archived workplace', () => {
    const register = 'fire_installation_register';
    expect(documentApplies(at(9, [{ workplaceId: 'office', kind: 'sprinklers' }]), register)).toBe(
      false
    );
    expect(
      documentApplies(at(9, [{ workplaceId: 'archived', kind: 'sprinklers' }]), register)
    ).toBe(false);
  });

  it('keep the other three from ten employees, whatever the installations', () => {
    const hydrants = [{ workplaceId: 'shop', kind: 'interior_hydrants' as const }];
    for (const typeKey of ['fire_decision_seasons', 'fire_decision_control', 'fire_site_sheet']) {
      expect(documentApplies(at(9, hydrants), typeKey)).toBe(false);
      expect(documentApplies(at(10), typeKey)).toBe(true);
    }
  });

  it('give the half-yearly evaluation report to every client (Legea 307/2006 art. 27 alin. (1) lit. j))', () => {
    expect(documentApplies(at(1), 'fire_annual_report')).toBe(true);
    expect(documentApplies(at(10), 'fire_annual_report')).toBe(true);
  });
});
