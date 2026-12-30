import { readFileSync } from 'node:fs';

import type { FireInstallationKind } from '@ssm-usor/contracts';
import { paragraphsOf } from '@ssm-usor/document-engine';
import PizZip from 'pizzip';
import { describe, expect, it } from 'vitest';

import { printedNames } from '../../lib/printed-names';
import { merge } from '../../lib/templates';
import { buildDocumentContext, type DocumentFacts, missingDocumentData } from './context';
import { facts, officeId, workshopId } from './context.fixture';
import {
  buildFireSafetyContext,
  buildPartialFireSafetyContext,
  fireSafetyDocumentData,
  fireSafetyGapConcerns,
  fireSubstances,
  incompleteFireSubstances,
  missingFireSafetyData,
  workplacesWithoutExtinguisher,
} from './fire-safety';
import { setOfGroup, setRules } from './sets';
import { dealChapters, fireOwnInstructionsChapters } from './themes';

const card = facts.fireSafety.card!;
const withSubstances = (
  substances: Partial<(typeof facts)['fireSafety']['substances']>
): DocumentFacts => ({
  ...facts,
  fireSafety: {
    ...facts.fireSafety,
    substances: { ...facts.fireSafety.substances, ...substances },
  },
});
const [propane, thinner] = facts.fireSafety.substances.entries as [
  DocumentFacts['fireSafety']['substances']['entries'][number],
  DocumentFacts['fireSafety']['substances']['entries'][number],
];
const unread = { ...thinner, classification: null, quantity: '  ' };
const withCard = (changes: Partial<typeof card> | null): DocumentFacts => ({
  ...facts,
  fireSafety: { ...facts.fireSafety, card: changes && { ...card, ...changes } },
});

describe('what the fire-safety set is missing', () => {
  it('is nothing for complete facts', () => {
    expect(missingFireSafetyData(facts)).toEqual([]);
  });

  it('is only what its documents print, in the order of the form', () => {
    const lacking: DocumentFacts = {
      ...facts,
      organization: {
        legalName: ' ',
        representativeName: null,
        representativeRole: null,
        fireSafetyTechnicianName: null,
        fireSafetyTechnicianCertificate: ' ',
        fireSafetyAuthorization: null,
        riskEvaluatorName: null,
        riskEvaluatorTitle: null,
        riskEvaluatorCertificate: null,
        phone: null,
      },
      specialist: null,
      client: { ...facts.client, representativeName: null, representativeRole: '', caenCode: null },
      responsiblePersons: [],
      jobPositions: [],
      riskEvaluations: [],
      workplaces: [],
      fireSafety: {
        card: null,
        equipment: [],
        installations: [],
        maintenanceItems: [],
        buildings: [],
        generatedFromTenEmployees: [],
        documents: [],
        periodRecords: {},
        substances: { state: 'undecided', entries: [] },
      },
    };
    expect(missingFireSafetyData(lacking)).toEqual([
      'provider.legalName',
      'provider.fireSafetyTechnician',
      'provider.fireSafetyTechnicianCertificate',
      'client.representativeName',
      'client.representativeRole',
      'fire.trainingSchedule',
      'fire.smokingPolicy',
      'fire.waste',
      'responsible.workplace_manager',
      'responsible.fire_safety_coordinator',
      'responsible.fire_intervention_leader',
      'positions.any',
      'fire.workplaces',
      'fire.substances',
    ]);
  });

  it('asks for the whole training schedule and at least one kind of waste', () => {
    for (const gap of [
      'periodicTrainingHours',
      'administrativeTrainingIntervalMonths',
      'workerTrainingIntervalMonths',
      'trainingFirstMonth',
      'trainingDayFrom',
      'trainingDayTo',
    ] as const) {
      expect(missingFireSafetyData(withCard({ [gap]: null }))).toEqual(['fire.trainingSchedule']);
    }
    expect(missingFireSafetyData(withCard({ wasteKinds: [] }))).toEqual(['fire.waste']);
    expect(missingFireSafetyData(withCard({ wasteKinds: ['  '] }))).toEqual(['fire.waste']);
    expect(missingFireSafetyData(withCard({ wasteContractor: null }))).toEqual([]);
    expect(missingFireSafetyData(withCard({ wasteCollectors: null }))).toEqual([]);
    expect(missingFireSafetyData(withCard(null))).toEqual([
      'fire.trainingSchedule',
      'fire.smokingPolicy',
      'fire.waste',
    ]);
  });

  it('asks the interval of a category only while the client has posts in it', () => {
    const executionOnly = (changes: Partial<typeof card>): DocumentFacts => ({
      ...withCard(changes),
      jobPositions: facts.jobPositions.filter((position) => position.staffCategory === 'execution'),
    });
    expect(
      missingFireSafetyData(executionOnly({ administrativeTrainingIntervalMonths: null }))
    ).toEqual([]);
    expect(missingFireSafetyData(executionOnly({ workerTrainingIntervalMonths: null }))).toEqual([
      'fire.trainingSchedule',
    ]);
  });

  it('asks for the smoking rule, not where smoking is allowed', () => {
    expect(missingFireSafetyData(withCard({ smokingPolicy: null, smokingPlace: null }))).toEqual([
      'fire.smokingPolicy',
    ]);
    expect(missingFireSafetyData(withCard({ smokingPlace: null }))).toEqual([]);
    expect(
      missingFireSafetyData(withCard({ smokingPolicy: 'forbidden_everywhere', smokingPlace: null }))
    ).toEqual([]);
  });

  it("asks for the technician's certificate, not the provider's authorization", () => {
    const organization = (changes: Partial<DocumentFacts['organization']>) =>
      missingFireSafetyData({ ...facts, organization: { ...facts.organization, ...changes } });
    expect(organization({ fireSafetyTechnicianCertificate: '  ' })).toEqual([
      'provider.fireSafetyTechnicianCertificate',
    ]);
    expect(organization({ fireSafetyAuthorization: null })).toEqual([]);
    expect(
      organization({ fireSafetyTechnicianName: null, fireSafetyTechnicianCertificate: null })
    ).toEqual(['provider.fireSafetyTechnician', 'provider.fireSafetyTechnicianCertificate']);
  });

  it('asks every active workplace for its seven facts, the specific measures not among them', () => {
    const lacking = (changes: Partial<DocumentFacts['workplaces'][number]>) =>
      missingFireSafetyData({
        ...facts,
        workplaces: [facts.workplaces[0]!, { ...facts.workplaces[1]!, ...changes }],
      });
    expect(lacking({ specificMeasures: null })).toEqual([]);
    for (const gap of [
      { activity: ' ' },
      { floorAreaM2: null },
      { extinguisherNorm: null },
      { assemblyPoint: null },
      { combustibleMaterials: null },
      { ignitionSources: '' },
      { fireRiskEquipment: null },
    ]) {
      expect(lacking(gap)).toEqual(['fire.workplaces']);
    }
  });

  it('has the drills, the control report, the extinguisher register, the schedule 3.2 and the outside staff record wait only for a listed workplace, not for its other facts', () => {
    const incomplete = {
      ...facts,
      workplaces: [facts.workplaces[0]!, { ...facts.workplaces[1]!, assemblyPoint: null }],
    };
    expect(missingFireSafetyData(incomplete, 'fire_drills')).toEqual([]);
    expect(missingFireSafetyData(incomplete, 'fire_control_report')).toEqual([]);
    expect(missingFireSafetyData(incomplete, 'fire_extinguisher_register')).toEqual([]);
    expect(missingFireSafetyData(incomplete, 'fire_training_schedule')).toEqual([]);
    expect(missingFireSafetyData(incomplete, 'fire_outside_staff_training')).toEqual([]);
    expect(missingFireSafetyData(incomplete, 'fire_means_list')).toEqual(['fire.workplaces']);
    expect(
      buildPartialFireSafetyContext(incomplete, 'fire_drills').fire?.workplaces?.[0]
    ).not.toHaveProperty('assemblyPoint');
    expect(missingFireSafetyData(incomplete)).toEqual(['fire.workplaces']);
    const none = {
      ...facts,
      workplaces: facts.workplaces.map((workplace) => ({ ...workplace, officeHasActivity: false })),
    };
    expect(missingFireSafetyData(none, 'fire_drills')).toContain('fire.workplaces');
    expect(missingFireSafetyData(none, 'fire_control_report')).toContain('fire.workplaces');
    expect(missingFireSafetyData(none, 'fire_outside_staff_training')).toContain('fire.workplaces');
  });

  it('asks a mobile site for neither an area nor a norm, and a fixed space for a norm that may be none', () => {
    const lacking = (changes: Partial<DocumentFacts['workplaces'][number]>) =>
      missingFireSafetyData({
        ...facts,
        workplaces: [facts.workplaces[0]!, { ...facts.workplaces[1]!, ...changes }],
      });
    expect(lacking({ kind: 'mobile_site', floorAreaM2: null, extinguisherNorm: null })).toEqual([]);
    expect(lacking({ kind: 'mobile_site', extinguisherNorm: 'none' })).toEqual([]);
    expect(lacking({ kind: 'mobile_site', assemblyPoint: null })).toEqual(['fire.workplaces']);
    expect(lacking({ extinguisherNorm: 'none' })).toEqual([]);
    expect(lacking({ extinguisherNorm: 'none', floorAreaM2: null })).toEqual(['fire.workplaces']);
  });

  it('asks every active workplace for an extinguisher, which no other unit stands for', () => {
    const equipment = facts.fireSafety.equipment.filter(
      (unit) => unit.workplaceId !== officeId || unit.kind !== 'extinguisher'
    );
    expect(
      missingFireSafetyData({ ...facts, fireSafety: { ...facts.fireSafety, equipment } })
    ).toEqual(['fire.equipment']);
    expect(
      missingFireSafetyData({
        ...facts,
        workplaces: [facts.workplaces[0]!],
        fireSafety: { ...facts.fireSafety, equipment },
      })
    ).toEqual([]);
  });

  it('asks whether the client uses dangerous substances, and one entry when it lists them', () => {
    expect(missingFireSafetyData(withSubstances({ state: 'undecided' }))).toEqual([
      'fire.substances',
    ]);
    expect(missingFireSafetyData(withSubstances({ state: 'listed', entries: [] }))).toEqual([
      'fire.substances',
    ]);
    expect(missingFireSafetyData(withSubstances({ state: 'none', entries: [] }))).toEqual([]);
  });

  it('asks for the classification and the quantity of a listed substance, by its name', () => {
    const incomplete = withSubstances({
      entries: [propane, { ...unread, name: ' Diluant ' }, { ...propane, id: 'x', quantity: null }],
    });
    expect(missingFireSafetyData(incomplete)).toEqual(['fire.substances']);
    expect(incompleteFireSubstances(incomplete.fireSafety.substances)).toEqual([
      { id: unread.id, name: 'Diluant', missing: ['classification', 'quantity'] },
      { id: 'x', name: 'Propan', missing: ['quantity'] },
    ]);
    expect(missingFireSafetyData(facts)).toEqual([]);
    expect(incompleteFireSubstances(facts.fireSafety.substances)).toEqual([]);
  });

  it('forgets the entries of a client that no longer lists them', () => {
    expect(incompleteFireSubstances({ state: 'undecided', entries: [{ ...unread }] })).toEqual([]);
  });

  it('never holds back the occupational safety set, nor is held back by it', () => {
    const withoutTechnician = {
      ...facts,
      organization: {
        ...facts.organization,
        fireSafetyTechnicianName: '  ',
        fireSafetyTechnicianCertificate: null,
      },
    };
    expect(missingDocumentData(withoutTechnician)).toEqual([]);
    const occupationalGaps: DocumentFacts = {
      ...facts,
      client: { ...facts.client, periodicTrainingMinutes: null },
      jobPositions: facts.jobPositions.map((position) => ({
        ...position,
        needsProtectiveEquipment: null,
      })),
      riskEvaluations: [],
    };
    expect(missingDocumentData(occupationalGaps)).not.toEqual([]);
    expect(missingFireSafetyData(occupationalGaps)).toEqual([]);
  });
});

describe('the fire-safety context', () => {
  it('holds the client, the provider, the technician, the date and the branding switch', () => {
    expect(buildFireSafetyContext(facts)).toMatchObject({
      branding: true,
      issueDate: '19.01.2026',
      client: {
        legalName: 'S.C. PIPETECH S.R.L.',
        representativeName: 'Florin Cristian TALOȘ',
        representativeRole: 'Administrator',
      },
      provider: {
        legalName: 'S.C. SERVICIU EXTERN DEMO S.R.L.',
        representativeName: 'Ana IONESCU',
        representativeRole: 'Administrator',
      },
      fireSafetyTechnician: {
        name: 'Radu STAN',
        certificate: 'CT 1234/2024',
        authorization: 'nr. 12 din 15.09.2026, ISU Timiș',
      },
    });
  });

  it("prints the provider's authorization only where it is set", () => {
    const technician = (fireSafetyAuthorization: string | null) =>
      buildFireSafetyContext({
        ...facts,
        organization: { ...facts.organization, fireSafetyAuthorization },
      }).fireSafetyTechnician.authorization;
    expect(technician(' nr. 12 din 15.09.2026, ISU Cluj ')).toBe('nr. 12 din 15.09.2026, ISU Cluj');
    expect(technician('  ')).toBeNull();
    expect(technician(null)).toBeNull();
  });

  it('keeps the shape of the provider without its representative, which no document prints', () => {
    const context = buildFireSafetyContext({
      ...facts,
      branding: false,
      organization: {
        ...facts.organization,
        representativeName: null,
        representativeRole: null,
        fireSafetyTechnicianName: '  Radu STAN ',
        fireSafetyTechnicianCertificate: ' Certificat nr. 7 ',
        fireSafetyAuthorization: null,
      },
    });
    expect(context.provider).toEqual({
      legalName: 'S.C. SERVICIU EXTERN DEMO S.R.L.',
      representativeName: '',
      representativeRole: '',
    });
    expect(context.fireSafetyTechnician).toEqual({
      name: 'Radu STAN',
      certificate: 'Certificat nr. 7',
      authorization: null,
    });
    expect(context.branding).toBe(false);
  });

  it('holds the documents required from ten employees only from ten, or once they exist', () => {
    const held = (
      currentEmployeeCount: number,
      generatedFromTenEmployees: string[] = [],
      installations: typeof facts.fireSafety.installations = []
    ) => {
      const context = buildFireSafetyContext({
        ...facts,
        currentEmployeeCount,
        fireSafety: {
          ...facts.fireSafety,
          installations,
          generatedFromTenEmployees: generatedFromTenEmployees as never[],
        },
      });
      return {
        seasons: context.seasonsDecision,
        control: context.controlDecision,
        register: context.installationRegister,
        siteSheet: context.siteSheetInSet,
      };
    };
    expect(held(9)).toEqual({ seasons: false, control: false, register: false, siteSheet: false });
    expect(held(10)).toEqual({ seasons: true, control: true, register: true, siteSheet: true });
    expect(held(4, ['fire_decision_control'])).toEqual({
      seasons: false,
      control: true,
      register: false,
      siteSheet: false,
    });
    expect(held(4, ['fire_installation_register'])).toMatchObject({ register: true });
    expect(held(4, ['fire_site_sheet'])).toMatchObject({ siteSheet: true });
  });

  it('holds the installation register under ten while the client has an installation it keeps', () => {
    expect(facts.currentEmployeeCount).toBeLessThan(10);
    expect(buildFireSafetyContext(facts).installationRegister).toBe(true);
    const onlyLighting = facts.fireSafety.installations.map((installation) => ({
      ...installation,
      kind: 'emergency_lighting' as const,
    }));
    expect(
      buildFireSafetyContext({
        ...facts,
        fireSafety: { ...facts.fireSafety, installations: onlyLighting },
      }).installationRegister
    ).toBe(false);
  });

  it('words the training schedule as the decisions print it', () => {
    expect(buildFireSafetyContext(facts).fire.schedule).toEqual({
      periodicHours: 2,
      periodicLabel: '2 ore',
      administrativeIntervalMonths: 6,
      administrativeIntervalLabel: '6 luni',
      administrativeMonths: 'lunile februarie și august',
      workerIntervalMonths: 3,
      workerIntervalLabel: '3 luni',
      workerMonths: 'lunile februarie, mai, august și noiembrie',
      firstMonth: 2,
      firstMonthLabel: 'februarie',
      dayFrom: 2,
      dayTo: 7,
    });
    const monthly = buildFireSafetyContext(
      withCard({
        periodicTrainingHours: 1,
        workerTrainingIntervalMonths: 1,
        trainingFirstMonth: 12,
      })
    ).fire.schedule;
    expect(monthly.periodicLabel).toBe('1 oră');
    expect(monthly.workerIntervalLabel).toBe('1 lună');
    expect(monthly.administrativeMonths).toBe('lunile iunie și decembrie');
  });

  it('leaves out the schedule of a category without posts', () => {
    const schedule = buildFireSafetyContext({
      ...withCard({ administrativeTrainingIntervalMonths: null }),
      jobPositions: facts.jobPositions.filter((position) => position.staffCategory === 'execution'),
    }).fire.schedule;
    expect(schedule).not.toHaveProperty('administrativeIntervalLabel');
    expect(schedule.workerIntervalLabel).toBe('3 luni');
  });

  it('names the posts by staff category, and nothing else of them', () => {
    expect(buildFireSafetyContext(facts).fire.staff).toEqual({
      administrative: ['Contabil'],
      execution: ['Sudor'],
      administrativeText: 'Contabil',
      executionText: 'Sudor',
    });
    const staff = buildFireSafetyContext({
      ...facts,
      jobPositions: facts.jobPositions.map((position) => ({
        ...position,
        staffCategory: 'execution' as const,
      })),
    }).fire.staff;
    expect(staff.administrativeText).toBeNull();
    expect(staff.executionText).toBe('Contabil, Sudor');
  });

  it("words the representative's role and the job titles as they read inside a sentence", () => {
    const fire = buildFireSafetyContext(facts).fire;
    expect(fire.representativeRoleRunOn).toBe('administrator');
    expect(fire.coordinator.jobTitleRunOn).toBe('administrator');
    expect(fire.designated).toEqual([
      { name: 'Florin Cristian TALOȘ', jobTitle: 'Administrator' },
      { name: 'Ioana PETRE', jobTitle: 'Șef de echipă' },
    ]);
  });

  it('names the coordinator, the leader and the workplace managers, each once', () => {
    const fire = buildFireSafetyContext(facts).fire;
    expect(fire.coordinator).toEqual({
      name: 'Florin Cristian TALOȘ',
      jobTitle: 'Administrator',
      jobTitleRunOn: 'administrator',
    });
    expect(fire.interventionLeader).toEqual({
      name: 'Ioana PETRE',
      jobTitle: 'Șef de echipă',
      jobTitleRunOn: 'șef de echipă',
    });
    expect(fire.workplaceManagers).toEqual([
      {
        name: 'Florin Cristian TALOȘ',
        jobTitle: 'Administrator',
        jobTitleRunOn: 'administrator',
        workplaceName: null,
      },
      {
        name: 'Ioana PETRE',
        jobTitle: 'Șef de echipă',
        jobTitleRunOn: 'șef de echipă',
        workplaceName: 'Atelier Ghiroda',
      },
    ]);
    expect(fire.designated).toEqual([
      { name: 'Florin Cristian TALOȘ', jobTitle: 'Administrator' },
      { name: 'Ioana PETRE', jobTitle: 'Șef de echipă' },
    ]);
  });

  it('counts the extinguishers of a workplace by agent, capacity and wheels', () => {
    const [office, workshop] = buildFireSafetyContext(facts).fire.workplaces;
    expect(workshop!.extinguishers).toEqual([
      { code: 'P6', agentLabel: 'Pulbere', capacityLabel: '6 kg', wheeled: false, count: 2 },
      { code: 'P50', agentLabel: 'Pulbere', capacityLabel: '50 kg', wheeled: true, count: 1 },
      {
        code: 'G5',
        agentLabel: 'Dioxid de carbon (CO₂)',
        capacityLabel: '5 kg',
        wheeled: false,
        count: 1,
      },
    ]);
    expect(workshop!.extinguisherCount).toBe(4);
    expect(workshop!.otherEquipment).toEqual([{ kindLabel: 'Ladă cu nisip', count: 1 }]);
    expect(office!.extinguishers).toEqual([
      {
        code: 'SM9',
        agentLabel: 'Spumă mecanică',
        capacityLabel: '9 l',
        wheeled: false,
        count: 1,
      },
    ]);
    expect(office!.otherEquipment).toEqual([{ kindLabel: 'Pătură antifoc', count: 1 }]);
  });

  it('counts the means of a workplace per location and type once some unit has a location', () => {
    const [office, workshop] = buildFireSafetyContext(facts).fire.workplaces;
    expect(workshop!.meansByPlace).toEqual([
      { place: 'Curte', means: 'Ladă cu nisip', count: 1 },
      { place: 'Hala de producție', means: 'Stingător P6 – Pulbere, 6 kg', count: 2 },
      { place: 'Magazie', means: 'Stingător G5 – Dioxid de carbon (CO₂), 5 kg', count: 1 },
      { place: '—', means: 'Stingător P50 – Pulbere, 50 kg, carosabil', count: 1 },
    ]);
    expect(workshop!.hasPlaces).toBe(true);
    expect(office).toMatchObject({ meansByPlace: [], hasPlaces: false });
  });

  it('orders the locations and the workplaces by the numbers in their names', () => {
    const [workshop] = facts.workplaces;
    const extinguisher = facts.fireSafety.equipment.find(
      (unit) => unit.workplaceId === workshop!.id && unit.kind === 'extinguisher'
    )!;
    const context = buildFireSafetyContext({
      ...facts,
      workplaces: [
        ...facts.workplaces,
        { ...workshop!, id: 'f1f1f1f1-0000-4000-8000-000000000010', name: 'Atelier 10' },
        { ...workshop!, id: 'f1f1f1f1-0000-4000-8000-000000000011', name: 'Atelier 2' },
      ].filter((workplace) => workplace.id !== workshop!.id),
      fireSafety: {
        ...facts.fireSafety,
        equipment: [
          ...['Culoarul 10', 'Culoarul 2', 'Culoarul 1'].map((location) => ({
            ...extinguisher,
            workplaceId: 'f1f1f1f1-0000-4000-8000-000000000010',
            location,
          })),
          { ...extinguisher, workplaceId: 'f1f1f1f1-0000-4000-8000-000000000011' },
          ...facts.fireSafety.equipment.filter((unit) => unit.workplaceId !== workshop!.id),
        ],
      },
    });
    expect(context.fire.workplaces.map((workplace) => workplace.name)).toEqual([
      'Sediul social',
      'Atelier 2',
      'Atelier 10',
    ]);
    expect(context.fire.workplaces[2]!.meansByPlace.map((row) => row.place)).toEqual([
      'Culoarul 1',
      'Culoarul 2',
      'Culoarul 10',
    ]);
    expect(
      context.extinguisherRegister.rows
        .map((row) => row.place)
        .filter((place) => place.startsWith('Atelier 10'))
    ).toEqual(['Atelier 10 – Culoarul 1', 'Atelier 10 – Culoarul 2', 'Atelier 10 – Culoarul 10']);
  });

  it('lists every extinguisher in the register by workplace and location, with blank rows after them', () => {
    const { extinguisherRegister } = buildFireSafetyContext(facts);
    expect(extinguisherRegister.rows).toEqual([
      { type: 'SM9 – Spumă mecanică, 9 l', place: 'Sediul social' },
      {
        type: 'P6 – Pulbere, 6 kg, nr. inventar 0012',
        place: 'Atelier Ghiroda – Hala de producție',
      },
      {
        type: 'P6 – Pulbere, 6 kg, nr. inventar 0013',
        place: 'Atelier Ghiroda – Hala de producție',
      },
      { type: 'G5 – Dioxid de carbon (CO₂), 5 kg', place: 'Atelier Ghiroda – Magazie' },
      { type: 'P50 – Pulbere, 50 kg, carosabil', place: 'Atelier Ghiroda' },
    ]);
    expect(extinguisherRegister.blankRows).toHaveLength(4);

    const [workshop] = facts.workplaces;
    const unit = facts.fireSafety.equipment[0]!;
    const alone = buildFireSafetyContext({
      ...facts,
      workplaces: [workshop!],
      fireSafety: {
        ...facts.fireSafety,
        equipment: [
          ...Array.from({ length: 10 }, (_, index) => ({ ...unit, label: String(10 - index) })),
          { ...unit, label: null, location: null },
        ],
      },
    }).extinguisherRegister;
    expect(alone.rows.slice(0, 2)).toEqual([
      { type: 'P6 – Pulbere, 6 kg, nr. inventar 1', place: 'Hala de producție' },
      { type: 'P6 – Pulbere, 6 kg, nr. inventar 2', place: 'Hala de producție' },
    ]);
    expect(alone.rows.at(-1)).toEqual({ type: 'P6 – Pulbere, 6 kg', place: '' });
    expect(alone.blankRows).toHaveLength(3);
  });

  it('keeps a place written in two cases together in the register, as the list of means counts it', () => {
    const [workshop] = facts.workplaces;
    const unit = { ...facts.fireSafety.equipment[0]!, label: null };
    const { rows } = buildFireSafetyContext({
      ...facts,
      workplaces: [workshop!],
      fireSafety: {
        ...facts.fireSafety,
        equipment: [
          { ...unit, location: 'hala', agent: 'co2', capacity: 5 },
          { ...unit, location: 'Hala', agent: 'powder', capacity: 6 },
          { ...unit, location: 'Birou', agent: 'powder', capacity: 6 },
          { ...unit, location: 'hala', agent: 'powder', capacity: 6 },
        ],
      },
    }).extinguisherRegister;
    expect(rows.map((row) => row.place)).toEqual(['Birou', 'Hala', 'hala', 'hala']);
    expect(rows.map((row) => row.type.slice(0, 2))).toEqual(['P6', 'P6', 'P6', 'G5']);
  });

  it('gives each installation a numbered sheet of the register, its workplace and its maintainer', () => {
    expect(buildFireSafetyContext(facts).installationSheets).toEqual([
      {
        first: true,
        blank: false,
        number: '1',
        name: 'Instalație de detectare, semnalizare și avertizare la incendiu',
        place: 'Sediul social',
        maintainer: 'S.C. ALARM SERVICE S.R.L.',
      },
      {
        first: false,
        blank: false,
        number: '2',
        name: 'Hidranți interiori – Câte unul pe nivel',
        place: 'Sediul social',
        maintainer: '',
      },
      {
        first: false,
        blank: false,
        number: '3',
        name: 'Hidranți exteriori – Doi hidranți în curte',
        place: 'Atelier Ghiroda',
        maintainer: '',
      },
    ]);
  });

  it('gives a sheet only to an installation the register keeps, else one blank sheet', () => {
    const only = (kinds: readonly FireInstallationKind[]) =>
      buildFireSafetyContext({
        ...facts,
        fireSafety: {
          ...facts.fireSafety,
          installations: kinds.map((kind) => ({
            workplaceId: officeId,
            kind,
            description: null,
            maintainer: null,
            lastCheckOn: null,
            nextCheckOn: null,
          })),
        },
      }).installationSheets;
    expect(only(['emergency_lighting', 'lightning_protection', 'other'])).toEqual([
      { first: true, blank: true, number: '', name: '', place: '', maintainer: '' },
    ]);
    expect(only(['emergency_lighting', 'sprinklers']).map((sheet) => sheet.name)).toEqual([
      'Instalație de stingere cu sprinklere',
    ]);
  });

  it('names the listed workplaces that have no extinguisher yet', () => {
    expect(workplacesWithoutExtinguisher(facts)).toEqual([]);
    expect(
      workplacesWithoutExtinguisher({
        ...facts,
        fireSafety: {
          ...facts.fireSafety,
          equipment: facts.fireSafety.equipment.filter((unit) => unit.workplaceId !== officeId),
        },
      })
    ).toEqual([{ id: officeId, name: 'Sediul social' }]);
  });

  it('prints each workplace with its facts, its installations and its people', () => {
    const fire = buildFireSafetyContext(facts).fire;
    const [office, workshop] = fire.workplaces;
    expect(workshop).toMatchObject({
      name: 'Atelier Ghiroda',
      activity: 'Atelier de sudură',
      activityRunOn: 'atelier de sudură',
      address: 'Ghiroda, județul Timiș, Str. Industriilor 4',
      areaLabel: '420\u00a0m²',
      normLabel: 'Alte amenajări (1 buc./150 m²)',
      assemblyPoint: 'Parcarea din fața atelierului',
      specificMeasures: 'Sudura numai cu permis de lucru cu foc.',
      specificMeasuresRunOn: 'sudura numai cu permis de lucru cu foc.',
      installations: [{ kindLabel: 'Hidranți exteriori', description: 'Doi hidranți în curte' }],
      hasInstallations: true,
      hasExteriorHydrants: true,
      hasInteriorHydrants: false,
      manager: { name: 'Florin Cristian TALOȘ', jobTitle: 'Administrator' },
      firstIntervention: [
        {
          name: 'Ioana PETRE',
          jobTitle: 'Șef de echipă',
          roleLabel: 'șef echipă de primă intervenție',
        },
        {
          name: 'Florin Cristian TALOȘ',
          jobTitle: 'Administrator',
          roleLabel: 'coordonator privind apărarea împotriva incendiilor',
        },
      ],
      firstInterventionNames: 'Ioana PETRE și Florin Cristian TALOȘ',
      interventionLeaderName: 'Ioana PETRE',
    });
    expect(office).toMatchObject({
      specificMeasures: '',
      hasExteriorHydrants: false,
      hasInteriorHydrants: true,
      manager: { name: 'Florin Cristian TALOȘ', jobTitle: 'Administrator' },
      firstInterventionNames: 'Florin Cristian TALOȘ',
      interventionLeaderName: 'Florin Cristian TALOȘ',
    });
    expect(office!.installations[0]).toEqual({
      kindLabel: 'Instalație de detectare, semnalizare și avertizare la incendiu',
      description: '',
    });
    expect(fire.hasExteriorHydrants).toBe(true);
    expect(fire.waste).toEqual({
      kinds: ['deșeuri de carton, hârtie, plastic', 'deșeuri menajere'],
      contractor: 'S.C. ECO COLECT S.R.L.',
      collectors: 'muncitorii necalificați și șeful de șantier',
    });
  });

  it('prints a dash for the area and the norm of a mobile site, whatever it kept, and counts its means', () => {
    const fire = buildFireSafetyContext({
      ...facts,
      workplaces: [
        {
          ...facts.workplaces[0]!,
          kind: 'mobile_site',
          activity: 'Lucrări de construcții',
          floorAreaM2: 420,
          extinguisherNorm: 'other_150',
        },
        { ...facts.workplaces[1]!, extinguisherNorm: 'none' },
      ],
    }).fire;
    const [office, site] = fire.workplaces;
    expect(site).toMatchObject({
      activity: 'Lucrări de construcții',
      activityRunOn: 'lucrări de construcții',
      areaLabel: '—',
      normLabel: '—',
    });
    expect(site!.extinguisherCount).toBeGreaterThan(0);
    expect(office).toMatchObject({ areaLabel: '180\u00a0m²', normLabel: 'fără normă din anexa 6' });
  });

  it("names on a mobile site only the people tied to it and none of the premises' smoking place", () => {
    const [manager, leader] = facts.responsiblePersons;
    const { fire } = buildFireSafetyContext({
      ...facts,
      workplaces: facts.workplaces.map((workplace) =>
        workplace.id === workshopId
          ? { ...workplace, kind: 'mobile_site', floorAreaM2: null, extinguisherNorm: null }
          : workplace
      ),
      responsiblePersons: [
        manager!,
        { ...leader!, workplaceId: null },
        { ...leader!, fullName: 'Dan ROTARU', roles: ['workplace_manager'] },
      ],
    });
    const [office, site] = fire.workplaces;
    expect(office).toMatchObject({
      interventionLeaderName: 'Ioana PETRE',
      smokingPlace: 'în curtea interioară, lângă poarta de acces auto',
    });
    expect(site).toMatchObject({
      manager: { name: 'Dan ROTARU' },
      firstIntervention: [],
      interventionLeaderName: 'Dan ROTARU',
      smokingPlace: null,
    });
  });

  it("has the intervention leader act where he is tied or tied to none, and the workplace's manager where he is tied elsewhere", () => {
    const [manager, leader] = facts.responsiblePersons;
    const sheetsWith = (persons: DocumentFacts['responsiblePersons']) =>
      buildFireSafetyContext({ ...facts, responsiblePersons: persons }).fire.workplaces.map(
        (workplace) => workplace.interventionLeaderName
      );
    expect(sheetsWith([manager!, leader!])).toEqual(['Florin Cristian TALOȘ', 'Ioana PETRE']);
    expect(sheetsWith([manager!, { ...leader!, workplaceId: null }])).toEqual([
      'Ioana PETRE',
      'Ioana PETRE',
    ]);
    expect(
      sheetsWith([
        { ...manager!, roles: manager!.roles.filter((role) => role !== 'workplace_manager') },
        leader!,
        { ...leader!, fullName: 'Dan ROTARU', roles: ['workplace_manager'] },
      ])
    ).toEqual(['Ioana PETRE', 'Ioana PETRE']);
  });

  it('sorts the installations of a workplace into those of alarm and those of extinguishing, the safety lighting and the lightning protection apart', () => {
    const [office, workshop] = buildFireSafetyContext({
      ...facts,
      fireSafety: {
        ...facts.fireSafety,
        installations: [
          ...facts.fireSafety.installations,
          ...(
            ['emergency_lighting', 'gas_detection', 'sprinklers', 'lightning_protection'] as const
          ).map((kind) => ({
            workplaceId: officeId,
            kind,
            description: null,
            maintainer: null,
            lastCheckOn: null,
            nextCheckOn: null,
          })),
        ],
      },
    }).fire.workplaces;
    expect(workshop).toMatchObject({
      alarmInstallations: [],
      extinguishingInstallations: [
        { kindLabel: 'Hidranți exteriori', description: 'Doi hidranți în curte' },
      ],
      hasEmergencyLighting: false,
    });
    expect(office!.alarmInstallations.map((each) => each.kindLabel)).toEqual([
      'Instalație de detectare, semnalizare și avertizare la incendiu',
      'Instalație de detectare a gazelor',
    ]);
    expect(office!.extinguishingInstallations.map((each) => each.kindLabel)).toEqual([
      'Hidranți interiori',
      'Instalație de stingere cu sprinklere',
    ]);
    expect(office!.hasEmergencyLighting).toBe(true);
    expect(office!.installations).toHaveLength(6);
  });

  it('prints an installation whose description names its kind by the description alone', () => {
    const [office] = buildFireSafetyContext({
      ...facts,
      fireSafety: {
        ...facts.fireSafety,
        installations: [
          ...facts.fireSafety.installations,
          {
            workplaceId: officeId,
            kind: 'interior_hydrants',
            description: '2 hidranti interiori Dn 50',
            maintainer: null,
            lastCheckOn: null,
            nextCheckOn: null,
          },
          {
            workplaceId: officeId,
            kind: 'other',
            description: 'ușă rezistentă la foc',
            maintainer: null,
            lastCheckOn: null,
            nextCheckOn: null,
          },
        ],
      },
    }).fire.workplaces;
    expect(office!.installations.slice(-2)).toEqual([
      { kindLabel: '2 hidranti interiori Dn 50', description: '' },
      { kindLabel: 'Ușă rezistentă la foc', description: '' },
    ]);
  });

  it('prints each listed substance with its texts trimmed and the empty ones as the mark to fill in', () => {
    const { substances } = buildFireSafetyContext(facts).fire;
    expect(substances).toMatchObject({ state: 'listed', listed: true, none: false });
    expect(substances.entries).toHaveLength(2);
    expect(substances.entries[0]).toEqual({
      name: 'Propan',
      classification: 'Flam. Gas 1, H220; Press. Gas, H280',
      quantity: '2 butelii de 11 kg',
      physicalChemicalProperties: 'DE COMPLETAT',
      identificationCodes: 'CAS 74-98-6, UN 1978',
      healthEnvironmentRisks: 'DE COMPLETAT',
      protectionMeans: 'DE COMPLETAT',
      interventionMeasures: 'DE COMPLETAT',
      extinguishingAgents: 'Pulbere, CO₂; răcirea buteliilor cu apă pulverizată',
      storagePlace: 'Cușca metalică ventilată din curte',
      handling: 'DE COMPLETAT',
    });
    expect(substances.entries[1]!.name).toBe('Diluant pentru vopsele');
  });

  it('prints the mark to fill in, never an empty cell, for a classification or a quantity not known yet', () => {
    const { entries } = fireSubstances({ state: 'listed', entries: [unread] });
    expect(entries[0]).toMatchObject({
      name: 'Diluant pentru vopsele',
      classification: 'DE COMPLETAT',
      quantity: 'DE COMPLETAT',
    });
  });

  it('prints the declaration alone for a client that uses no dangerous substances', () => {
    expect(buildFireSafetyContext(withSubstances({ state: 'none' })).fire.substances).toEqual({
      state: 'none',
      none: true,
      listed: false,
      entries: [],
    });
  });

  it('says whether other firms work on the premises, for decision 9 to control them', () => {
    expect(buildFireSafetyContext(facts).fire.hasThirdParties).toBe(true);
    expect(buildFireSafetyContext(withCard({ hasThirdParties: false })).fire.hasThirdParties).toBe(
      false
    );
  });

  it('says from ten current employees, for the decisions and the IPSU to cite OMAI 163/2007 art. 17 or art. 20', () => {
    const atCount = (currentEmployeeCount: number) =>
      buildFireSafetyContext({ ...facts, currentEmployeeCount }).fromTenEmployees;
    expect(atCount(9)).toBe(false);
    expect(atCount(10)).toBe(true);
    expect(atCount(48)).toBe(true);
  });

  it('says whether an active workplace has a detection or a sprinkler installation, whose failure decision 1 reports', () => {
    const withInstallations = (
      installations: DocumentFacts['fireSafety']['installations']
    ): DocumentFacts => ({ ...facts, fireSafety: { ...facts.fireSafety, installations } });
    const [hydrants, detection] = facts.fireSafety.installations as [
      DocumentFacts['fireSafety']['installations'][number],
      DocumentFacts['fireSafety']['installations'][number],
    ];
    const reported = (installations: DocumentFacts['fireSafety']['installations']) =>
      buildFireSafetyContext(withInstallations(installations)).hasDetectionOrSprinklers;
    expect(reported(facts.fireSafety.installations)).toBe(true);
    expect(reported([hydrants])).toBe(false);
    expect(reported([hydrants, { ...detection, kind: 'sprinklers' }])).toBe(true);
    expect(reported([hydrants, { ...detection, kind: 'gas_detection' }])).toBe(false);
    expect(reported([{ ...detection, workplaceId: 'archived-workplace' }])).toBe(false);
    const atOffice = (officeHasActivity: boolean) =>
      buildFireSafetyContext({
        ...withInstallations([{ ...detection, workplaceId: officeId }]),
        workplaces: facts.workplaces.map((workplace) =>
          workplace.id === officeId ? { ...workplace, officeHasActivity } : workplace
        ),
      }).hasDetectionOrSprinklers;
    expect(atOffice(true)).toBe(true);
    expect(atOffice(false)).toBe(false);
  });

  it('counts every installation but the lightning rod among those whose stop is analysed', () => {
    const [installation] = facts.fireSafety.installations;
    const analysed = (kind: FireInstallationKind) =>
      buildFireSafetyContext({
        ...facts,
        fireSafety: { ...facts.fireSafety, installations: [{ ...installation!, kind }] },
      }).hasFireSafetyInstallations;
    expect(analysed('emergency_lighting')).toBe(true);
    expect(analysed('interior_hydrants')).toBe(true);
    expect(analysed('lightning_protection')).toBe(false);
  });

  it('has someone start and stop only the installations of the workplace that can be', () => {
    const [installation] = facts.fireSafety.installations;
    const operated = (kind: FireInstallationKind) =>
      buildFireSafetyContext({
        ...facts,
        fireSafety: { ...facts.fireSafety, installations: [{ ...installation!, kind }] },
      }).fire.workplaces.map((workplace) => workplace.hasOperatedInstallations);
    expect(operated('emergency_lighting')).toEqual([false, false]);
    expect(operated('detection_alarm').filter(Boolean)).toHaveLength(1);
  });

  it('schedules training only on days the month has', () => {
    const { fireTrainingSchedule, fire } = buildFireSafetyContext({
      ...facts,
      fireSafety: {
        ...facts.fireSafety,
        card: {
          ...facts.fireSafety.card!,
          administrativeTrainingIntervalMonths: 6,
          workerTrainingIntervalMonths: 1,
          trainingFirstMonth: 1,
          trainingDayFrom: 30,
          trainingDayTo: 31,
        },
      },
    });
    const execution = fireTrainingSchedule.categories.at(-1)!;
    expect([execution.jan, execution.feb, execution.apr]).toEqual(['28–31', '28', '28–30']);
    expect(fire.schedule).toMatchObject({ dayFrom: 28, dayTo: 31 });
  });

  it('says whether an active workplace has a water reserve of its own, which decision 8 has checked', () => {
    const withReserve = (waterReserveM3: number | null, workplaceId = workshopId) =>
      buildFireSafetyContext({
        ...facts,
        fireSafety: {
          ...facts.fireSafety,
          buildings: facts.fireSafety.buildings.map((building) => ({
            ...building,
            workplaceId,
            waterReserveM3,
          })),
        },
      }).hasWaterReserve;
    expect(buildFireSafetyContext(facts).hasWaterReserve).toBe(false);
    expect(withReserve(12)).toBe(true);
    expect(withReserve(null)).toBe(false);
    expect(withReserve(12, 'archived-workplace')).toBe(false);
  });

  it('says whether the legal representative is also the coordinator, for decision 9 to name them once', () => {
    expect(buildFireSafetyContext(facts).representativeIsCoordinator).toBe(true);
    expect(
      buildFireSafetyContext({
        ...facts,
        client: { ...facts.client, representativeName: 'Ana IONESCU' },
      }).representativeIsCoordinator
    ).toBe(false);
  });

  it('leaves who collects the waste null when it is blank, for decision 7 to name the workers on duty', () => {
    expect(buildFireSafetyContext(withCard({ wasteCollectors: '  ' })).fire.waste.collectors).toBe(
      null
    );
    expect(buildFireSafetyContext(withCard({ wasteCollectors: null })).fire.waste.collectors).toBe(
      null
    );
  });

  it('words the smoking rule with a flag for each policy, and the place only where smoking is allowed', () => {
    expect(buildFireSafetyContext(facts).fire.smoking).toEqual({
      policy: 'designated_places',
      forbiddenEverywhere: false,
      designatedPlaces: true,
      place: 'în curtea interioară, lângă poarta de acces auto',
    });
    expect(buildFireSafetyContext(withCard({ smokingPlace: '  ' })).fire.smoking.place).toBeNull();
    expect(
      buildFireSafetyContext(
        withCard({ smokingPolicy: 'forbidden_everywhere', smokingPlace: 'în curte' })
      ).fire.smoking
    ).toEqual({
      policy: 'forbidden_everywhere',
      forbiddenEverywhere: true,
      designatedPlaces: false,
      place: null,
    });
  });

  it('says whether an active workplace has an extinguisher that is weighed', () => {
    const withEquipment = (equipment: DocumentFacts['fireSafety']['equipment']) =>
      buildFireSafetyContext({ ...facts, fireSafety: { ...facts.fireSafety, equipment } }).fire
        .hasGasExtinguishers;
    const unit = {
      workplaceId: officeId,
      capacity: 6,
      wheeled: false,
      label: null,
      location: null,
      manufacturedYear: null,
      lastServiceOn: null,
      nextServiceOn: null,
      maintainer: null,
    };
    expect(buildFireSafetyContext(facts).fire.hasGasExtinguishers).toBe(true);
    expect(
      withEquipment([
        { ...unit, kind: 'extinguisher', agent: 'powder' },
        { ...unit, workplaceId: workshopId, kind: 'extinguisher', agent: 'foam' },
      ])
    ).toBe(false);
    expect(
      withEquipment([
        { ...unit, kind: 'extinguisher', agent: 'powder' },
        { ...unit, workplaceId: workshopId, kind: 'extinguisher', agent: 'clean_agent' },
      ])
    ).toBe(true);
    expect(
      withEquipment([
        { ...unit, kind: 'extinguisher', agent: 'powder' },
        { ...unit, workplaceId: workshopId, kind: 'extinguisher', agent: 'water' },
        { ...unit, workplaceId: 'archived-workplace', kind: 'extinguisher', agent: 'co2' },
      ])
    ).toBe(false);
  });

  it('schedules the checks of each workplace: its extinguishers, its installations, then its free rows', () => {
    const [office, workshop] = buildFireSafetyContext(facts).fire.schedules;
    const coordinator =
      'Florin Cristian TALOȘ, coordonatorul privind apărarea împotriva incendiilor, cu cadrul tehnic, după caz';
    expect(workshop).toEqual({
      name: 'Atelier Ghiroda',
      activity: 'Atelier de sudură',
      activityRunOn: 'atelier de sudură',
      hasRows: true,
      empty: false,
      rows: [
        {
          what: 'Controlul fiecărui stingător de incendiu (P6 – 2\u00a0buc., P50 carosabil – 1\u00a0buc., G5 – 1\u00a0buc.)',
          interval: 'lunar',
          who: coordinator,
          basis:
            'OMAI 135/2023 – art. 8; rezultatele se înscriu în registrul de evidență a controlului stingătoarelor',
        },
        {
          what: 'Verificarea prin cântărire a stingătoarelor cu CO₂ sau agent curat (G5 – 1\u00a0buc.)',
          interval: 'la cel mult 6 luni, în iunie și decembrie',
          who: coordinator,
          basis: 'OMAI 135/2023 – art. 8 alin. (3)',
        },
        {
          what: 'Verificarea stingătoarelor de către o firmă atestată (P6 – 2\u00a0buc.)',
          interval:
            'la 12 luni, după expirarea termenului de garanție, ori de câte ori controlul lunar constată deficiențe și la testarea hidraulică',
          who: 'S.C. FOC STOP S.R.L.',
          basis:
            'OMAI 135/2023 – art. 9 lit. a)–c); ultimul service: 15.01.2026 și 12.03.2026; următorul service: 15.01.2027 și 12.03.2027',
        },
        {
          what: 'Verificarea stingătoarelor de către o firmă atestată (P50 carosabil – 1\u00a0buc.)',
          interval:
            'la 12 luni, după expirarea termenului de garanție, ori de câte ori controlul lunar constată deficiențe și la testarea hidraulică',
          who: 'S.C. Foc Stop S.R.L.',
          basis: 'OMAI 135/2023 – art. 9 lit. a)–c); conform instrucțiunilor producătorului',
        },
        {
          what: 'Verificarea stingătoarelor de către o firmă atestată (G5 – 1\u00a0buc.)',
          interval:
            'la 12 luni, după expirarea termenului de garanție, ori de câte ori controlul lunar constată deficiențe și la testarea hidraulică',
          who: 'firmă atestată',
          basis: 'OMAI 135/2023 – art. 9 lit. a)–c); conform instrucțiunilor producătorului',
        },
        {
          what: 'Reîncărcarea stingătoarelor (P6 – 2\u00a0buc., P50 carosabil – 1\u00a0buc., G5 – 1\u00a0buc.)',
          interval:
            'după fiecare utilizare; la cel mult 3 ani de la ultima reîncărcare sau la expirarea valabilității date de producător, dacă este mai devreme; iar cele cu CO₂ sau agent curat, și ori de câte ori masa încărcăturii scade sub toleranța de umplere',
          who: 'S.C. FOC STOP S.R.L.',
          basis: 'OMAI 135/2023 – art. 12 lit. a)–d)',
        },
        {
          what: 'Scoaterea din uz a stingătoarelor la sfârșitul duratei de viață (P6 – 2\u00a0buc., P50 carosabil – 1\u00a0buc., G5 – 1\u00a0buc.)',
          interval:
            'la 20 de ani de la data fabricării, marcată pe corpul stingătorului, dacă producătorul nu dispune o perioadă mai scurtă',
          who: 'S.C. FOC STOP S.R.L.',
          basis:
            'OMAI 135/2023 – art. 19; fabricat în 2021 (P6 – 1\u00a0buc.): cel târziu în 2041; fabricat în 2022 (P6 – 1\u00a0buc.): cel târziu în 2042',
        },
        {
          what: 'Hidranți exteriori – Doi hidranți în curte',
          interval: 'conform instrucțiunilor producătorului',
          who: 'firmă atestată',
          basis: '—',
        },
      ],
    });
    expect(office!.rows.slice(-3)).toEqual([
      {
        what: 'Instalație de detectare, semnalizare și avertizare la incendiu',
        interval: 'la 6 luni',
        who: 'S.C. ALARM SERVICE S.R.L.',
        basis: 'următoarea verificare: 12.09.2026',
      },
      {
        what: 'Hidranți interiori – Câte unul pe nivel',
        interval: 'conform instrucțiunilor producătorului',
        who: 'firmă atestată',
        basis: 'următoarea verificare: 12.03.2027',
      },
      {
        what: 'Instalația de utilizare a gazelor naturale',
        interval: 'anual',
        who: 'Operatorul de distribuție',
        basis: '—',
      },
    ]);
    expect(office!.rows.map((row) => row.what)).not.toContainEqual(
      expect.stringContaining('cântărire')
    );
  });

  it('counts the extinguishers of one year of manufacture together', () => {
    const { schedules } = buildFireSafetyContext({
      ...facts,
      fireSafety: {
        ...facts.fireSafety,
        equipment: facts.fireSafety.equipment.map((unit) =>
          unit.manufacturedYear === 2022 ? { ...unit, manufacturedYear: 2021 } : unit
        ),
      },
    }).fire;
    expect(schedules.flatMap(({ rows }) => rows.map((row) => row.basis))).toContain(
      'OMAI 135/2023 – art. 19; fabricate în 2021 (P6 – 2\u00a0buc.): cel târziu în 2041'
    );
  });

  it('derives an installation interval from its last and next check, and invents none', () => {
    const intervalOf = (lastCheckOn: string | null, nextCheckOn: string | null) =>
      buildFireSafetyContext({
        ...facts,
        fireSafety: {
          ...facts.fireSafety,
          installations: [
            {
              workplaceId: officeId,
              kind: 'other',
              description: 'Instalație de stingere cu gaz inert',
              maintainer: null,
              lastCheckOn,
              nextCheckOn,
            },
          ],
        },
      }).fire.schedules[0]!.rows.find((row) => row.what === 'Instalație de stingere cu gaz inert')!
        .interval;
    expect(intervalOf('2026-03-12', '2027-03-10')).toBe('anual');
    expect(intervalOf('2026-01-01', '2026-02-01')).toBe('lunar');
    expect(intervalOf('2026-01-01', '2026-04-01')).toBe('la 3 luni');
    expect(intervalOf('2026-01-01', '2028-01-01')).toBe('la 2 ani');
    expect(intervalOf('2026-01-01', '2026-01-05')).toBe('conform instrucțiunilor producătorului');
    expect(intervalOf(null, '2027-01-01')).toBe('conform instrucțiunilor producătorului');
  });

  it('gives the training themes a block per staff category with posts, and a session per month of its schedule', () => {
    const ipsu = (sessions: number) =>
      dealChapters(fireOwnInstructionsChapters, sessions).map(
        ({ from, to }) => `IPSU art.\u00a0${from}–${to}`
      );
    const posted =
      'instrucțiunile de apărare împotriva incendiilor afișate la locul de muncă; organizarea apărării împotriva incendiilor la locul de muncă';
    const managers =
      'Florin Cristian TALOȘ și Ioana PETRE (Atelier Ghiroda) – conducătorii locurilor de muncă';
    const administrative = ipsu(2);
    const execution = ipsu(4);
    const hotWork = 'I.P.S.U. Lucrul cu foc deschis, art.\u00a01–7';
    expect(buildFireSafetyContext(facts).fireThemes!.categories).toEqual([
      {
        staffCategory: 'technical_administrative',
        label: 'Personal administrativ',
        posts: ['Contabil'],
        postsText: 'Contabil',
        modules: [],
        workplaceTrainers: { workplaceManagers: managers, technician: false },
        periodicTrainers: { workplaceManagers: null, technician: true },
        intervalLabel: '6 luni',
        sessions: [
          { month: 'FEBRUARIE', content: `${administrative[0]}; ${posted}`, duration: '120 min' },
          {
            month: 'AUGUST',
            content: `${administrative[1]}; ${posted}; testare.`,
            duration: '120 min',
          },
        ],
      },
      {
        staffCategory: 'execution',
        label: 'Personal de execuție',
        posts: ['Sudor'],
        postsText: 'Sudor',
        modules: [{ citation: hotWork }],
        workplaceTrainers: { workplaceManagers: managers, technician: true },
        periodicTrainers: { workplaceManagers: managers, technician: true },
        intervalLabel: '3 luni',
        sessions: ['FEBRUARIE', 'MAI', 'AUGUST', 'NOIEMBRIE'].map((month, index) => ({
          month,
          content: `${execution[index]}; ${hotWork}; ${posted}${index === 3 ? '; testare.' : ''}`,
          duration: '120 min',
        })),
      },
    ]);
  });

  it('has nobody train themself: the technician gives a head the workplace training, the representative steps in for the periodic one, then the technician alone', () => {
    const owner = 'e1e1e1e1-0000-4000-8000-000000000009';
    const onePerson = {
      ...facts,
      jobPositions: facts.jobPositions.map((position) =>
        position.staffCategory === 'execution'
          ? { ...position, currentEmployees: [{ employeeId: owner, fullName: 'Ioana PETRE' }] }
          : position
      ),
      responsiblePersons: facts.responsiblePersons.flatMap((person) =>
        person.fullName === 'Florin Cristian TALOȘ'
          ? []
          : [
              {
                ...person,
                employeeId: owner,
                roles: [...person.roles, 'fire_safety_coordinator' as const],
              },
            ]
      ),
    };
    const execution = (built: ReturnType<typeof buildFireSafetyContext>) =>
      built.fireThemes!.categories.find((block) => block.staffCategory === 'execution')!;
    expect(execution(buildFireSafetyContext(onePerson))).toMatchObject({
      workplaceTrainers: { workplaceManagers: null, technician: true },
      periodicTrainers: {
        workplaceManagers: 'Florin Cristian TALOȘ – Administrator',
        technician: true,
      },
    });
    expect(
      execution(
        buildFireSafetyContext({
          ...onePerson,
          client: {
            ...facts.client,
            representativeName: 'Ioana Petre',
            representativeEmployeeId: owner,
          },
        })
      )
    ).toMatchObject({
      workplaceTrainers: { workplaceManagers: null, technician: true },
      periodicTrainers: { workplaceManagers: null, technician: true },
    });
  });

  it('has the heads of the workplaces give the administrative staff their workplace training, and the technician the heads', () => {
    const [accountant] = facts.jobPositions;
    const administrative = (currentEmployees: { employeeId: string | null; fullName: string }[]) =>
      buildFireSafetyContext({
        ...facts,
        jobPositions: facts.jobPositions.map((position) =>
          position === accountant ? { ...position, currentEmployees } : position
        ),
      }).fireThemes!.categories.find((block) => block.staffCategory === 'technical_administrative')!
        .workplaceTrainers;
    const head = { employeeId: null, fullName: 'Ioana PETRE' };
    const clerk = { employeeId: null, fullName: 'Radu MIHAI' };
    const managers =
      'Florin Cristian TALOȘ și Ioana PETRE (Atelier Ghiroda) – conducătorii locurilor de muncă';
    expect(administrative([clerk])).toEqual({ workplaceManagers: managers, technician: false });
    expect(administrative([head, clerk])).toEqual({
      workplaceManagers: managers,
      technician: true,
    });
    expect(administrative([head])).toEqual({ workplaceManagers: null, technician: true });
    expect(administrative([])).toEqual({ workplaceManagers: null, technician: true });
  });

  it('has the heads of the workplaces give the execution staff their workplace training, and the technician the heads among them', () => {
    const [, welder] = facts.jobPositions;
    const execution = (currentEmployees: { employeeId: string | null; fullName: string }[]) =>
      buildFireSafetyContext({
        ...facts,
        jobPositions: facts.jobPositions.map((position) =>
          position === welder ? { ...position, currentEmployees } : position
        ),
      }).fireThemes!.categories.find((block) => block.staffCategory === 'execution')!;
    const head = { employeeId: 'e1e1e1e1-0000-4000-8000-000000000002', fullName: 'Ioana PETRE' };
    const welderOnly = { employeeId: null, fullName: 'Radu MIHAI' };
    const managers =
      'Florin Cristian TALOȘ și Ioana PETRE (Atelier Ghiroda) – conducătorii locurilor de muncă';
    expect(execution([welderOnly]).workplaceTrainers).toEqual({
      workplaceManagers: managers,
      technician: false,
    });
    expect(execution([head, welderOnly]).workplaceTrainers).toEqual({
      workplaceManagers: managers,
      technician: true,
    });
    expect(execution([head]).workplaceTrainers).toEqual({
      workplaceManagers: null,
      technician: true,
    });
    expect(execution([head, welderOnly]).periodicTrainers).toEqual({
      workplaceManagers: managers,
      technician: true,
    });
  });

  it('leaves a staff category without posts out of the themes, and names a manager once', () => {
    const themes = buildFireSafetyContext({
      ...withCard({ periodicTrainingHours: 3, workerTrainingIntervalMonths: 1 }),
      jobPositions: facts.jobPositions.map((position) => ({
        ...position,
        staffCategory: 'execution' as const,
      })),
      responsiblePersons: [
        ...facts.responsiblePersons,
        {
          employeeId: null,
          fullName: 'florin cristian talos',
          jobTitle: 'Administrator',
          roles: ['workplace_manager'],
          currentEmployee: true,
          workplaceId: null,
        },
      ],
    }).fireThemes!.categories;
    expect(themes.map((block) => block.staffCategory)).toEqual(['execution']);
    expect(themes[0]).toMatchObject({
      posts: ['Contabil', 'Sudor'],
      postsText: 'Contabil, Sudor',
      workplaceTrainers: {
        workplaceManagers:
          'Florin Cristian TALOȘ și Ioana PETRE (Atelier Ghiroda) – conducătorii locurilor de muncă',
        technician: true,
      },
      intervalLabel: '1 lună',
    });
    expect(themes[0]!.sessions).toHaveLength(12);
    expect(themes[0]!.sessions.every((session) => session.duration === '180 min')).toBe(true);
    expect(themes[0]!.sessions.filter((session) => session.content.endsWith('testare.'))).toEqual([
      themes[0]!.sessions[11],
    ]);
  });

  it('cites the fire-safety modules a category applies as the newest IPSU annexes them, each once', () => {
    const [accountant, welder] = facts.jobPositions;
    const storage = {
      moduleId: 'a0a0a0a0-0000-4000-8000-000000000004',
      domain: 'su' as const,
      title: 'Depozitare',
      group: 'premises_activity' as const,
      version: {
        id: 'b0b0b0b0-0000-4000-8000-000000000004',
        number: 1,
        createdAt: '2026-10-12T08:00:00+00:00',
      },
    };
    const context = buildFireSafetyContext({
      ...facts,
      jobPositions: [
        {
          ...accountant!,
          staffCategory: 'execution',
          instructions: [...welder!.instructions, storage],
        },
        welder!,
      ],
      fireOwnInstructions: {
        ...facts.fireOwnInstructions!,
        annexes: [
          ...facts.fireOwnInstructions!.annexes,
          {
            moduleId: 'a0a0a0a0-0000-4000-8000-000000000005',
            versionId: 'b0b0b0b0-0000-4000-8000-000000000005',
            title: 'Butelii de gaz',
            articleCount: 4,
          },
        ],
      },
    }).fireThemes!;
    expect(context.ownInstructionsRevision).toEqual({
      id: 'd0d0d0d0-0000-4000-8000-000000000002',
      number: 1,
      versionIds: ['b0b0b0b0-0000-4000-8000-000000000003', 'b0b0b0b0-0000-4000-8000-000000000005'],
    });
    const [execution] = context.categories;
    expect(execution!.posts).toEqual(['Contabil', 'Sudor']);
    expect(execution!.sessions[0]!.content.split('; ').slice(1, 3)).toEqual([
      'I.P.S.U. Lucrul cu foc deschis, art.\u00a01–7',
      'instrucțiunile de apărare împotriva incendiilor afișate la locul de muncă',
    ]);
  });

  it('names the posts that apply a module when others in their category do not', () => {
    const [accountant, welder] = facts.jobPositions;
    const [execution] = buildFireSafetyContext({
      ...facts,
      jobPositions: [{ ...accountant!, staffCategory: 'execution' }, welder!],
    }).fireThemes!.categories;
    expect(execution!.sessions[0]!.content.split('; ')[1]).toBe(
      'I.P.S.U. Lucrul cu foc deschis, art.\u00a01–7 (Sudor)'
    );
  });

  it('cites a fire-safety module of one article by that article alone', () => {
    const [execution] = buildFireSafetyContext({
      ...facts,
      fireOwnInstructions: {
        ...facts.fireOwnInstructions!,
        annexes: facts.fireOwnInstructions!.annexes.map((annex) => ({ ...annex, articleCount: 1 })),
      },
    }).fireThemes!.categories.filter((category) => category.staffCategory === 'execution');
    expect(execution!.sessions[0]!.content.split('; ')[1]).toBe(
      'I.P.S.U. Lucrul cu foc deschis, art.\u00a01'
    );
  });

  it('names the workplaces of the themes, the registered office first', () => {
    expect(buildFireSafetyContext(facts).fireThemes!.workplaceNames).toBe(
      'Sediul social, Atelier Ghiroda'
    );
  });

  it('schedules the periodic training of each category in the months of decision 2, on its days, its trainers those of the themes', () => {
    const context = buildFireSafetyContext(facts);
    const schedule = context.fireTrainingSchedule;
    expect(schedule).toMatchObject({
      periodicLabel: '2 ore',
      workplaceNames: 'Sediul social, Atelier Ghiroda',
    });
    const trainedIn = (category: (typeof schedule.categories)[number]) =>
      (
        [
          'jan',
          'feb',
          'mar',
          'apr',
          'may',
          'jun',
          'jul',
          'aug',
          'sep',
          'oct',
          'nov',
          'dec',
        ] as const
      )
        .filter((month) => category[month] !== '')
        .map((month) => `${month} ${category[month]}`);
    expect(schedule.categories.map(trainedIn)).toEqual([
      ['feb 2–7', 'aug 2–7'],
      ['feb 2–7', 'may 2–7', 'aug 2–7', 'nov 2–7'],
    ]);
    expect(schedule.categories.map(({ label, periodicity }) => [label, periodicity])).toEqual([
      ['Personal administrativ', 'la 6 luni'],
      ['Personal de execuție', 'la 3 luni'],
    ]);
    expect(schedule.categories.map(({ trainingManagers }) => trainingManagers)).toEqual(
      context.fireThemes!.categories.map(
        ({ periodicTrainers }) => periodicTrainers.workplaceManagers
      )
    );
    expect(
      context.fireThemes!.categories.every(({ periodicTrainers }) => periodicTrainers.technician)
    ).toBe(true);
  });

  const scheduleMonths = [
    'jan',
    'feb',
    'mar',
    'apr',
    'may',
    'jun',
    'jul',
    'aug',
    'sep',
    'oct',
    'nov',
    'dec',
  ] as const;

  it.each([
    [1, 11, ['nov', 'dec', 'jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct']],
    [2, 11, ['jan', 'mar', 'may', 'jul', 'sep', 'nov']],
    [3, 11, ['feb', 'may', 'aug', 'nov']],
    [6, 11, ['may', 'nov']],
    [12, 11, ['nov']],
    [6, 1, ['jan', 'jul']],
    [12, 12, ['dec']],
  ] as const)(
    'fills the months of a category trained every %i months from month %i',
    (interval, firstMonth, months) => {
      const [, welder] = facts.jobPositions;
      const categories = buildFireSafetyContext({
        ...facts,
        jobPositions: [welder!],
        fireSafety: {
          ...facts.fireSafety,
          card: { ...card, workerTrainingIntervalMonths: interval, trainingFirstMonth: firstMonth },
        },
      }).fireTrainingSchedule.categories;
      expect(categories.map(({ label }) => label)).toEqual(['Personal de execuție']);
      const trained = scheduleMonths.filter((month) => categories[0]![month] !== '');
      expect([...trained].sort()).toEqual([...months].sort());
      expect(trained.every((month) => categories[0]![month] === '2–7')).toBe(true);
    }
  );

  it('leaves a staff category without posts out of the schedule', () => {
    const [, welder] = facts.jobPositions;
    const categories = (jobPositions: DocumentFacts['jobPositions']) =>
      buildFireSafetyContext({ ...facts, jobPositions }).fireTrainingSchedule.categories.map(
        ({ label }) => label
      );
    expect(categories([welder!])).toEqual(['Personal de execuție']);
    expect(categories(facts.jobPositions)).toEqual([
      'Personal administrativ',
      'Personal de execuție',
    ]);
  });

  it('prints a training window of one day as that day', () => {
    const oneDay = {
      ...facts,
      fireSafety: { ...facts.fireSafety, card: { ...card, trainingDayFrom: 3, trainingDayTo: 3 } },
    };
    expect(buildFireSafetyContext(oneDay).fireTrainingSchedule.categories[0]!.feb).toBe('3');
  });

  it('plans a drill each half-year at every active workplace, the registered office first', () => {
    expect(buildFireSafetyContext(facts).fireDrills.rows).toEqual([
      { workplace: 'Sediul social', period: 'Semestrul I' },
      { workplace: 'Atelier Ghiroda', period: 'Semestrul I' },
      { workplace: 'Sediul social', period: 'Semestrul II' },
      { workplace: 'Atelier Ghiroda', period: 'Semestrul II' },
    ]);
  });

  it('fills the own control report with each workplace, its address and its installations', () => {
    expect(buildFireSafetyContext(facts).fireControlReport.workplaces).toEqual([
      {
        name: 'Sediul social',
        address: 'București, Sector 1, Calea Victoriei 122A',
        installations:
          'Instalație de detectare, semnalizare și avertizare la incendiu; Hidranți interiori – Câte unul pe nivel',
      },
      {
        name: 'Atelier Ghiroda',
        address: 'Ghiroda, județul Timiș, Str. Industriilor 4',
        installations: 'Hidranți exteriori – Doi hidranți în curte',
      },
    ]);
    const bare = buildFireSafetyContext({
      ...facts,
      fireSafety: { ...facts.fireSafety, installations: [] },
    });
    expect(bare.fireControlReport.workplaces.map(({ installations }) => installations)).toEqual([
      '—',
      '—',
    ]);
  });

  it('fills the outside staff record with the places and the heads of workplaces decision 2 names, each once', () => {
    const [administrator, leader] = facts.responsiblePersons;
    expect(
      buildFireSafetyContext({
        ...facts,
        responsiblePersons: [
          administrator!,
          leader!,
          { ...administrator!, roles: ['workplace_manager'], workplaceId: workshopId },
        ],
      }).fireOutsideStaffTraining
    ).toEqual({
      places: [{ name: 'Sediul social' }, { name: 'Atelier Ghiroda' }],
      managers: [
        {
          name: 'Florin Cristian TALOȘ',
          jobTitle: 'Administrator',
          jobTitleRunOn: 'administrator',
        },
        { name: 'Ioana PETRE', jobTitle: 'Șef de echipă', jobTitleRunOn: 'șef de echipă' },
      ],
    });
  });

  it('keeps the four forms every client keeps apart from `fire`', () => {
    const context = buildFireSafetyContext(facts);
    for (const part of [
      'fireTrainingSchedule',
      'fireDrills',
      'fireControlReport',
      'fireOutsideStaffTraining',
    ] as const) {
      expect(context.fire).not.toHaveProperty(part);
    }
  });

  it('cites a module without numbered articles by its title alone', () => {
    const sessions = buildFireSafetyContext({
      ...facts,
      fireOwnInstructions: {
        ...facts.fireOwnInstructions!,
        annexes: [
          {
            ...facts.fireOwnInstructions!.annexes[0]!,
            title: ' Lucrul cu foc deschis ',
            articleCount: 0,
          },
        ],
      },
    }).fireThemes!.categories[1]!.sessions;
    expect(sessions[0]!.content).toContain('; I.P.S.U. Lucrul cu foc deschis; ');
  });

  it('leaves the themes out without a generated IPSU, which only generating them again asks for', () => {
    const withoutIpsu = { ...facts, fireOwnInstructions: null };
    expect(buildFireSafetyContext(withoutIpsu)).not.toHaveProperty('fireThemes');
    expect(missingFireSafetyData(withoutIpsu)).toEqual([]);
    expect(missingFireSafetyData(withoutIpsu, 'fire_decision_training')).toEqual([]);
    expect(missingFireSafetyData(withoutIpsu, 'fire_training_themes')).toEqual([
      'documents.fire_own_instructions',
    ]);
    expect(setRules.fire_safety.missing(withoutIpsu, 'fire_training_themes')).toEqual([
      'documents.fire_own_instructions',
    ]);
    expect(fireSafetyGapConcerns('documents.fire_own_instructions', ['fire', 'fireThemes'])).toBe(
      true
    );
    expect(fireSafetyGapConcerns('documents.fire_own_instructions', ['fire', 'annexes'])).toBe(
      false
    );
  });

  it('keeps the themes apart from `fire`, so a new IPSU dates no other document', () => {
    const context = buildFireSafetyContext(facts);
    const regenerated = buildFireSafetyContext({
      ...facts,
      fireOwnInstructions: { ...facts.fireOwnInstructions!, revisionNumber: 2 },
    });
    expect(regenerated.fire).toEqual(context.fire);
    expect(regenerated.fireThemes).not.toEqual(context.fireThemes);
  });

  it('leaves a workplace without a manager of its own to the template', () => {
    const fire = buildFireSafetyContext({
      ...facts,
      responsiblePersons: facts.responsiblePersons.map((person) => ({
        ...person,
        workplaceId: person.roles.includes('workplace_manager') ? workshopId : person.workplaceId,
      })),
    }).fire;
    expect(fire.workplaces[0]!.manager).toBeNull();
    expect(fire.workplaces[1]!.manager?.name).toBe('Florin Cristian TALOȘ');
  });

  it('refuses to be built with something missing', () => {
    expect(() =>
      buildFireSafetyContext({
        ...facts,
        organization: { ...facts.organization, fireSafetyTechnicianName: null },
      })
    ).toThrow(/provider\.fireSafetyTechnician/);
    expect(() => buildFireSafetyContext(withCard({ wasteKinds: [] }))).toThrow(/fire\.waste/);
  });

  it('is what every fire-safety template is merged with, a decision also with its number', () => {
    const context: Partial<ReturnType<typeof buildFireSafetyContext>> = {
      ...buildFireSafetyContext(facts),
    };
    delete context.knowledgeTests;
    expect(setRules.fire_safety.data(facts, 'fire_registers', null)).toEqual(context);
    expect(setRules.fire_safety.data(facts, 'fire_decision_smoking', 4)).toEqual({
      ...context,
      decisionNumber: 4,
    });
  });

  it("gives each test its own questions, as the bank orders them, and no other document's", () => {
    const hiring = setRules.fire_safety.data(facts, 'fire_test_hiring', null);
    const annual = setRules.fire_safety.data(facts, 'fire_test_annual', null);
    expect(hiring.test).toEqual({
      code: 'TASU',
      title: 'Test de verificare a cunoștințelor la angajare (TASU)',
    });
    expect(hiring.questions).toHaveLength(12);
    expect(annual.test).toMatchObject({ code: 'TPSU' });
    expect(annual.questions).toHaveLength(10);
    for (const test of [hiring, annual]) {
      expect(test.questions).toEqual(
        expect.arrayContaining([expect.objectContaining({ number: 3, keyLabels: 'a), b)' })])
      );
    }
    expect(setRules.fire_safety.data(facts, 'fire_registers', null)).not.toHaveProperty(
      'questions'
    );
  });
});

describe('legal forms in printed fire-safety documents', () => {
  const clientName = 'S.C.\u00a0PIPETECH\u00a0S.R.L.';
  const providerName = 'S.C.\u00a0SERVICIU EXTERN DEMO\u00a0S.R.L.';
  const context = buildFireSafetyContext({
    ...facts,
    currentEmployeeCount: 12,
    period: 20261,
    responsiblePersons: facts.responsiblePersons.map((person) =>
      person.fullName === 'Florin Cristian TALOȘ'
        ? { ...person, fullName: `${person.fullName} (${facts.client.legalName.trim()})` }
        : person
    ),
  });
  const mergeFire = (number: string, typeKey: string) => {
    const url = new URL(
      `../../../../../packages/document-engine/templates/fire/${number}_${typeKey}.docx`,
      import.meta.url
    );
    return merge(readFileSync(url), fireSafetyDocumentData(context, typeKey, 1), typeKey, {
      printing: printedNames,
    });
  };

  it('keeps both names together in the header of 2.1 and keeps the snapshot as stored', () => {
    const { bytes, snapshot } = mergeFire('2.1', 'fire_own_instructions');
    const header = new PizZip(bytes).file(/^word\/header\d+\.xml$/)[0]!;
    const text = paragraphsOf(header.asText()).map((paragraph) => paragraph.text);
    expect(text).toContain(clientName);
    expect(text).toContain(providerName);
    expect(snapshot.client).toEqual(context.client);
    expect(snapshot.provider).toEqual(context.provider);
    expect(context.client.legalName).toBe(facts.client.legalName.trim());
    expect(context.provider.legalName).toBe(facts.organization.legalName);
  });

  it.each([
    [
      '1.1',
      'fire_decision_organization',
      [`în cadrul ${clientName}`, `reprezentant al ${providerName}`],
    ],
    [
      '1.6',
      'fire_decision_instructions',
      [`Florin Cristian TALOȘ (${clientName})`, `Cadru tehnic PSI al ${providerName}`],
    ],
    [
      '7.1',
      'fire_site_sheet',
      [
        `Denumirea operatorului economic/instituției\n${clientName}`,
        `Radu STAN, reprezentant al ${providerName}`,
      ],
    ],
    [
      '7.2',
      'fire_annual_report',
      [
        `Raport întocmit pentru ${clientName}`,
        `certificat CT 1234/2024, reprezentant al ${providerName}`,
      ],
    ],
  ] as const)('keeps the legal forms together in the body of %s', (number, typeKey, names) => {
    const { bytes } = mergeFire(number, typeKey);
    const body = new PizZip(bytes).file('word/document.xml')!.asText();
    const text = paragraphsOf(body)
      .map((paragraph) => paragraph.text)
      .join('\n');
    for (const name of names) expect(text).toContain(name);
  });
});

describe('a fire-safety document generated again', () => {
  const stageTwoGaps: DocumentFacts = {
    ...facts,
    responsiblePersons: [],
    jobPositions: [],
    workplaces: facts.workplaces.map((workplace) => ({ ...workplace, assemblyPoint: null })),
    fireSafety: {
      card: null,
      equipment: [],
      installations: [],
      maintenanceItems: [],
      buildings: [],
      generatedFromTenEmployees: [],
      documents: [],
      periodRecords: {},
      substances: { state: 'undecided', entries: [] },
    },
  };

  const wholeKeysWithout = (...gaps: string[]) =>
    Object.keys(buildFireSafetyContext(facts))
      .filter((key) => !gaps.includes(key))
      .sort();

  it('omits each missing fire sub-part while keeping independent fire fields and the rest of the context', () => {
    expect(missingFireSafetyData(stageTwoGaps)).toEqual([
      'fire.trainingSchedule',
      'fire.smokingPolicy',
      'fire.waste',
      'responsible.workplace_manager',
      'responsible.fire_safety_coordinator',
      'responsible.fire_intervention_leader',
      'positions.any',
      'fire.workplaces',
      'fire.equipment',
      'fire.substances',
    ]);
    const context = buildPartialFireSafetyContext(stageTwoGaps);
    expect(Object.keys(context).sort()).toEqual(
      wholeKeysWithout(
        'fireThemes',
        'representativeIsCoordinator',
        'fireTrainingSchedule',
        'extinguisherRegister',
        'fireOutsideStaffTraining'
      )
    );
    expect(Object.keys(context.fire ?? {}).sort()).toEqual([
      'hasExteriorHydrants',
      'representativeRoleRunOn',
      'workplaces',
    ]);
    expect(context.fire?.workplaces?.[0]).toMatchObject({ name: 'Sediul social' });
    expect(context.fire?.workplaces?.[0]).not.toHaveProperty('assemblyPoint');
    expect(context.fire?.workplaces?.[0]).not.toHaveProperty('smokingPlace');
    expect(context.fire?.workplaces?.[0]).not.toHaveProperty('extinguishers');
    expect(context.fire?.workplaces?.[0]).not.toHaveProperty('manager');
    expect(context.fire?.workplaces?.[0]).not.toHaveProperty('firstIntervention');
    expect(context).toMatchObject({ annexes: [], noAnnexes: true });
    expect(context.installationSheets).toEqual([
      { first: true, blank: true, number: '', name: '', place: '', maintainer: '' },
    ]);
    const nonFire = Object.fromEntries(
      Object.entries(context).filter(([key]) => key !== 'fire' && key !== 'fireControlReport')
    );
    expect(buildFireSafetyContext(facts)).toMatchObject({
      ...nonFire,
      annexes: expect.any(Array),
      noAnnexes: false,
      extinguisherRegister: expect.any(Object),
      installationRegister: true,
      installationSheets: expect.any(Array),
      hasDetectionOrSprinklers: true,
      hasFireSafetyInstallations: true,
    });
  });

  it('leaves out only the missing fields of the provider, technician or client, keeping sibling fields intact', () => {
    const context = buildPartialFireSafetyContext({
      ...facts,
      organization: { ...facts.organization, fireSafetyTechnicianCertificate: ' ' },
      client: { ...facts.client, representativeRole: null },
    });
    expect(context.fireSafetyTechnician).toEqual({
      name: 'Radu STAN',
      authorization: 'nr. 12 din 15.09.2026, ISU Timiș',
    });
    expect(context.client).toEqual({
      legalName: 'S.C. PIPETECH S.R.L.',
      representativeName: 'Florin Cristian TALOȘ',
    });
    expect(context.fire).not.toHaveProperty('representativeRoleRunOn');
    expect(context.fire).not.toHaveProperty('siteSheet');
    expect(context.fire).not.toHaveProperty('annualReport');
    expect(context.fire).toHaveProperty('waste');
  });

  it('keeps the rest of the fire object without the provider or technician name, omitting only siteSheet', () => {
    const context = buildPartialFireSafetyContext({
      ...facts,
      organization: { ...facts.organization, legalName: null, fireSafetyTechnicianName: ' ' },
    });
    expect(context.provider).not.toHaveProperty('legalName');
    expect(context.fireSafetyTechnician).not.toHaveProperty('name');
    expect(context.fireSafetyTechnician).toHaveProperty('certificate', 'CT 1234/2024');
    expect(context.fire).not.toHaveProperty('siteSheet');
    expect(context.fire).toHaveProperty('waste');
    expect(context.fire).toHaveProperty('workplaces');
  });

  it('leaves out the annexes while a position has not decided about the fire-safety modules', () => {
    const undecided = {
      ...facts,
      jobPositions: facts.jobPositions.map((position) => ({
        ...position,
        needsFireInstructions: position.instructions.some((module) => module.domain === 'su')
          ? true
          : null,
      })),
    };
    expect(missingFireSafetyData(undecided)).toEqual(['fire.instructions']);
    const context = buildPartialFireSafetyContext(undecided);
    expect(context).not.toHaveProperty('annexes');
    expect(context).not.toHaveProperty('noAnnexes');
    expect(context).not.toHaveProperty('fireThemes');
    expect(context).toHaveProperty('fire');
    expect(fireSafetyGapConcerns('fire.instructions', ['annexes'])).toBe(true);
    expect(fireSafetyGapConcerns('fire.instructions', ['fire', 'client'])).toBe(false);
  });

  it('omits only fire.substances and fire.siteSheet while a listed substance is incomplete, so only 5.3 and 7.1 wait for it', () => {
    const incomplete = withSubstances({ entries: [propane, unread] });
    expect(missingFireSafetyData(incomplete, 'fire_substances_list')).toEqual(['fire.substances']);
    for (const typeKey of ['fire_substances_list', 'fire_site_sheet']) {
      const context = buildPartialFireSafetyContext(incomplete, typeKey);
      expect(context.fire?.substances).toEqual({ state: 'listed', none: false, listed: true });
      expect(context.fire).not.toHaveProperty('siteSheet');
      expect(context.fire).toHaveProperty('waste');
      expect(context).toHaveProperty('client');
    }
    expect(fireSafetyGapConcerns('fire.substances', ['fire.substances'])).toBe(true);
    expect(fireSafetyGapConcerns('fire.substances', ['fire.siteSheet'])).toBe(true);
    expect(fireSafetyGapConcerns('fire.substances', ['fire.waste'])).toBe(false);
  });

  it('is equal to the whole context when nothing is missing', () => {
    expect(buildPartialFireSafetyContext(facts)).toEqual(buildFireSafetyContext(facts));
  });
});

describe('a gap in the fire-safety data', () => {
  it('concerns a document that printed the name it is in', () => {
    expect(fireSafetyGapConcerns('provider.fireSafetyTechnician', ['fireSafetyTechnician'])).toBe(
      true
    );
    expect(fireSafetyGapConcerns('provider.fireSafetyTechnician', ['client', 'branding'])).toBe(
      false
    );
    expect(fireSafetyGapConcerns('client.representativeRole', ['client'])).toBe(true);
    expect(fireSafetyGapConcerns('provider.legalName', ['branding'])).toBe(false);
  });

  it("in the technician's certificate concerns what prints the certificate or site sheet, not technician name alone", () => {
    expect(
      fireSafetyGapConcerns('provider.fireSafetyTechnicianCertificate', [
        'fireSafetyTechnician.certificate',
      ])
    ).toBe(true);
    expect(
      fireSafetyGapConcerns('provider.fireSafetyTechnicianCertificate', ['fire.siteSheet'])
    ).toBe(true);
    expect(
      fireSafetyGapConcerns('provider.fireSafetyTechnicianCertificate', [
        'fireSafetyTechnician.name',
        'fire.waste',
      ])
    ).toBe(false);
  });

  it('in the client data of the second stage concerns only what prints `fire`', () => {
    for (const code of [
      'fire.trainingSchedule',
      'fire.smokingPolicy',
      'fire.waste',
      'fire.workplaces',
      'fire.equipment',
      'responsible.workplace_manager',
      'responsible.fire_safety_coordinator',
      'responsible.fire_intervention_leader',
      'positions.any',
    ]) {
      expect(fireSafetyGapConcerns(code, ['client', 'fire'])).toBe(true);
      expect(fireSafetyGapConcerns(code, ['client', 'provider', 'branding'])).toBe(false);
    }
  });

  it('concerns the forms every client keeps only for the facts they print', () => {
    for (const code of [
      'fire.trainingSchedule',
      'responsible.workplace_manager',
      'positions.any',
    ]) {
      expect(fireSafetyGapConcerns(code, ['fireTrainingSchedule'])).toBe(true);
      expect(fireSafetyGapConcerns(code, ['fireDrills', 'fireControlReport'])).toBe(false);
    }
    expect(fireSafetyGapConcerns('fire.workplaces', ['fireDrills'])).toBe(true);
    expect(fireSafetyGapConcerns('fire.workplaces', ['fireControlReport'])).toBe(true);
    expect(fireSafetyGapConcerns('fire.workplaces', ['fireOutsideStaffTraining'])).toBe(true);
    expect(
      fireSafetyGapConcerns('responsible.workplace_manager', ['fireOutsideStaffTraining'])
    ).toBe(true);
    for (const code of [
      'fire.smokingPolicy',
      'fire.waste',
      'fire.equipment',
      'fire.substances',
      'responsible.fire_safety_coordinator',
      'responsible.fire_intervention_leader',
    ]) {
      expect(
        fireSafetyGapConcerns(code, [
          'fireTrainingSchedule',
          'fireDrills',
          'fireControlReport',
          'fireOutsideStaffTraining',
        ])
      ).toBe(false);
    }
  });
});

describe('setOfGroup', () => {
  it('names the set of a group, and none for other documents', () => {
    expect(setOfGroup('documentation_set')).toBe('occupational_safety');
    expect(setOfGroup('fire_safety_set')).toBe('fire_safety');
    expect(setOfGroup('other')).toBeNull();
  });
});

describe('the annexes of the fire-safety own instructions', () => {
  const su = (
    moduleId: string,
    title: string,
    group: 'premises_activity' | 'installation_equipment'
  ) => ({
    moduleId,
    domain: 'su' as const,
    title,
    group,
    version: { id: `${moduleId.slice(0, -1)}9`, number: 1, createdAt: '2026-10-01T08:00:00+00:00' },
  });
  const cylinders = su(
    'a0a0a0a0-0000-4000-8000-000000000005',
    'Butelii de gaz',
    'installation_equipment'
  );
  const storage = su('a0a0a0a0-0000-4000-8000-000000000004', 'Depozitare', 'premises_activity');

  it('are the fire-safety modules the positions apply, each once, by group and title', () => {
    const [accountant, welder] = facts.jobPositions;
    const context = buildFireSafetyContext({
      ...facts,
      jobPositions: [
        { ...accountant!, instructions: [...accountant!.instructions, cylinders, storage] },
        { ...welder!, instructions: [cylinders, ...welder!.instructions] },
      ],
    });
    expect(context.annexes.map((annex) => [annex.number, annex.title, annex.versionDate])).toEqual([
      [1, 'Depozitare', '01.10.2026'],
      [2, 'Butelii de gaz', '01.10.2026'],
      [3, 'Lucrul cu foc deschis', '11.10.2026'],
    ]);
    expect(context.noAnnexes).toBe(false);
  });

  it('leave the occupational safety modules to the other set, which leaves these to this one', () => {
    expect(buildFireSafetyContext(facts).annexes).toEqual([
      {
        number: 1,
        title: 'Lucrul cu foc deschis',
        versionId: 'b0b0b0b0-0000-4000-8000-000000000003',
        versionDate: '11.10.2026',
      },
    ]);
    expect(buildDocumentContext(facts).annexes.map((annex) => annex.title)).toEqual([
      'Activități de birou',
      'Sudură oxiacetilenică',
    ]);
  });

  it('say there are none when no position applies a fire-safety module', () => {
    const context = buildFireSafetyContext({
      ...facts,
      jobPositions: facts.jobPositions.map((position) => ({
        ...position,
        needsFireInstructions: true,
        instructions: position.instructions.filter((module) => module.domain === 'ssm'),
      })),
    });
    expect(context.annexes).toEqual([]);
    expect(context.noAnnexes).toBe(true);
  });
});

describe('a registered office with no activity (ADR 041)', () => {
  const officeAs = (
    office: Partial<DocumentFacts['workplaces'][number]>,
    variant: Partial<DocumentFacts> = {}
  ): DocumentFacts => ({
    ...facts,
    currentEmployeeCount: 12,
    ...variant,
    workplaces: facts.workplaces.map((workplace) =>
      workplace.id === officeId ? { ...workplace, ...office } : workplace
    ),
  });
  const withoutActivity = (
    office: Partial<DocumentFacts['workplaces'][number]> = {},
    variant: Partial<DocumentFacts> = {}
  ) => officeAs({ officeHasActivity: false, ...office }, variant);
  const noSuData = {
    activity: null,
    floorAreaM2: null,
    extinguisherNorm: null,
    assemblyPoint: null,
    combustibleMaterials: null,
    ignitionSources: null,
    fireRiskEquipment: null,
  };
  const withoutOfficeMeans = (base: DocumentFacts): DocumentFacts => ({
    ...base,
    fireSafety: {
      ...base.fireSafety,
      equipment: base.fireSafety.equipment.filter((unit) => unit.workplaceId !== officeId),
      installations: base.fireSafety.installations.filter(
        (installation) => installation.workplaceId !== officeId
      ),
      maintenanceItems: [],
    },
  });

  it('asks nothing of the office, whether or not it keeps SU data', () => {
    expect(missingFireSafetyData(withoutActivity())).toEqual([]);
    expect(missingFireSafetyData(withoutOfficeMeans(withoutActivity(noSuData)))).toEqual([]);
    expect(missingFireSafetyData(withoutOfficeMeans(officeAs(noSuData)))).toEqual([
      'fire.workplaces',
      'fire.equipment',
    ]);
  });

  it('still asks every workplace where activity takes place', () => {
    const base = withoutActivity();
    expect(
      missingFireSafetyData({
        ...base,
        workplaces: base.workplaces.map((workplace) =>
          workplace.id === workshopId ? { ...workplace, assemblyPoint: null } : workplace
        ),
        fireSafety: {
          ...base.fireSafety,
          equipment: base.fireSafety.equipment.filter((unit) => unit.workplaceId !== workshopId),
        },
      })
    ).toEqual(['fire.workplaces', 'fire.equipment']);
  });

  it('leaves the office out of every list of workplaces, with what it keeps', () => {
    const context = buildFireSafetyContext(withoutActivity({}, { period: 20262 }));
    const { fire } = context;
    expect(fire.workplaces.map((workplace) => workplace.name)).toEqual(['Atelier Ghiroda']);
    expect(fire.schedules.map((schedule) => schedule.name)).toEqual(['Atelier Ghiroda']);
    expect(fire.annualReport!.workplaces.map((workplace) => workplace.name)).toEqual([
      'Atelier Ghiroda',
    ]);
    expect(fire.siteSheet.buildings.map((building) => building.name)).toEqual(['Atelier Ghiroda']);
    expect(context.fireThemes!.workplaceNames).toBe('Atelier Ghiroda');
    expect(context.installationSheets.map((sheet) => sheet.place)).toEqual(['Atelier Ghiroda']);
    expect(context.extinguisherRegister.rows.map((row) => row.place)).toEqual([
      'Hala de producție',
      'Hala de producție',
      'Magazie',
      '',
    ]);
  });

  it('names the office and its address in one line of the list of means', () => {
    expect(buildFireSafetyContext(facts).officeWithoutActivity).toBeNull();
    expect(buildFireSafetyContext(withoutActivity()).officeWithoutActivity).toEqual({
      address: 'București, Sector 1, Calea Victoriei 122A',
    });
    expect(
      buildFireSafetyContext(
        withoutActivity({ countyCode: null, locality: null, addressLine: null })
      ).officeWithoutActivity
    ).toEqual({ address: 'Timișoara, județul Timiș, Str. Gheorghe Lazăr 24' });
  });

  describe('a person tied to the office', () => {
    const [florin, ioana] = facts.responsiblePersons as [
      DocumentFacts['responsiblePersons'][number],
      DocumentFacts['responsiblePersons'][number],
    ];
    const ioanaAtOffice = { ...ioana, workplaceId: officeId };

    it('heads every listed workplace when no other manager does', () => {
      const { fire } = buildFireSafetyContext(
        withoutActivity(
          {},
          {
            responsiblePersons: [
              { ...florin, roles: florin.roles.filter((role) => role !== 'workplace_manager') },
              ioanaAtOffice,
            ],
          }
        )
      );
      expect(
        fire.workplaceManagers.map(({ name, workplaceName }) => ({ name, workplaceName }))
      ).toEqual([{ name: 'Ioana PETRE', workplaceName: null }]);
      const [workshop] = fire.workplaces;
      expect(workshop!.manager?.name).toBe('Ioana PETRE');
      expect(workshop!.interventionLeaderName).toBe('Ioana PETRE');
      expect(workshop!.firstIntervention.map((person) => person.name)).toEqual([
        'Ioana PETRE',
        'Florin Cristian TALOȘ',
      ]);
    });

    it('heads every listed workplace beside a manager tied to one', () => {
      const { fire } = buildFireSafetyContext(
        withoutActivity(
          {},
          { responsiblePersons: [{ ...florin, workplaceId: workshopId }, ioanaAtOffice] }
        )
      );
      expect(
        fire.workplaceManagers.map(({ name, workplaceName }) => ({ name, workplaceName }))
      ).toEqual([
        { name: 'Florin Cristian TALOȘ', workplaceName: 'Atelier Ghiroda' },
        { name: 'Ioana PETRE', workplaceName: null },
      ]);
      expect(fire.workplaces[0]!.manager?.name).toBe('Florin Cristian TALOȘ');
    });

    it('is named for the office while activity takes place there', () => {
      const { fire } = buildFireSafetyContext(
        officeAs({}, { responsiblePersons: [florin, ioanaAtOffice] })
      );
      expect(fire.workplaceManagers[1]!.workplaceName).toBe('Sediul social');
    });
  });

  it("keeps the office's address as the operator's on the site sheet", () => {
    const { identity } = buildFireSafetyContext(
      withoutActivity(
        {},
        { client: { ...facts.client, countyCode: null, locality: null, addressLine: null } }
      )
    ).fire.siteSheet;
    expect(
      identity.find(
        (row) => row.title === 'Coordonatele operatorului economic/instituției – adresa'
      )?.value
    ).toBe('București, Sector 1, Calea Victoriei 122A');
  });
});
