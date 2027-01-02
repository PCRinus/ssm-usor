import type { SupplementaryTrainingReason } from '@ssm-usor/contracts';
import { describe, expect, it } from 'vitest';

import { buildDocumentContext } from '../documents/context';
import { facts } from '../documents/context.fixture';
import { buildFireSafetyContext } from '../documents/fire-safety';
import {
  fireSafetyTechnicianJobTitle,
  hiringPlans,
  type ProposalFacts,
  sessionHeldIn,
  trainingProposal,
} from './proposal';

const ssmThemes = {
  id: 'd1d1d1d1-0000-4000-8000-000000000001',
  snapshot: buildDocumentContext(facts),
};
const fireThemes = {
  id: 'd2d2d2d2-0000-4000-8000-000000000002',
  snapshot: buildFireSafetyContext({
    ...facts,
    issueDate: '2026-01-19',
    period: 20262,
    branding: true,
  }),
};

const specialist = { name: 'Dan MARIN', jobTitle: 'Inspector SSM' };
const manager = { name: 'Ion POP', jobTitle: 'Șef atelier' };
const representative = { name: 'Maria IONESCU', jobTitle: 'Administrator' };
const technician = { name: 'Radu STAN', jobTitle: fireSafetyTechnicianJobTitle };

const welder = { name: 'Sudor', staffCategory: 'execution' as const };
const accountant = { name: 'Contabil', staffCategory: 'technical_administrative' as const };

const base: ProposalFacts = {
  domain: 'ssm',
  phase: 'periodic',
  heldOn: '2026-04-14',
  position: welder,
  themes: ssmThemes,
  people: {
    specialist,
    workplaceManager: manager,
    legalRepresentative: representative,
    fireSafetyTechnician: technician,
  },
  periodicMinutes: 90,
};

describe('trainingProposal', () => {
  it("proposes the position's session of the month from the occupational safety themes", () => {
    expect(trainingProposal(base)).toEqual({
      durationMinutes: 120,
      material:
        'I.P.S.S.M. Art. 45 – 95; I.P.S.S.M. Activități de birou, Art. 1 – 12; I.P.S.S.M. Sudură oxiacetilenică, Art. 1 – 31',
      trainer: manager,
      verifier: specialist,
      admittedBy: null,
      themesRevisionId: ssmThemes.id,
    });
  });

  it('finds the post in themes generated when they printed its name in capitals', () => {
    const context = buildDocumentContext(facts);
    const capitals = {
      ...ssmThemes,
      snapshot: {
        ...context,
        themes: {
          ...context.themes!,
          positions: context.themes!.positions.map((position) => ({
            ...position,
            name: position.name.toLocaleUpperCase('ro'),
          })),
        },
      },
    };
    expect(trainingProposal({ ...base, themes: capitals }).material).toBe(
      trainingProposal(base).material
    );
  });

  it('takes the last session before the month when none falls in it', () => {
    expect(trainingProposal({ ...base, heldOn: '2026-05-30' }).material).toMatch(
      /^I\.P\.S\.S\.M\. Art\. 45 – 95;/
    );
    expect(trainingProposal({ ...base, heldOn: '2026-01-05' }).material).toMatch(
      /^I\.P\.S\.S\.M\. Art\. 236 – 290;/
    );
  });

  it('has the specialist train the technical-administrative staff', () => {
    expect(trainingProposal({ ...base, position: accountant, heldOn: '2026-08-01' })).toMatchObject(
      {
        durationMinutes: 120,
        material: expect.stringMatching(/^I\.P\.S\.S\.M\. Art\. 160 – 290;/),
        trainer: specialist,
        verifier: specialist,
      }
    );
  });

  it('proposes no material without a themes revision, and the schedule duration', () => {
    expect(trainingProposal({ ...base, themes: null })).toEqual({
      durationMinutes: 90,
      material: null,
      trainer: manager,
      verifier: specialist,
      admittedBy: null,
      themesRevisionId: null,
    });
  });

  it('proposes no material for a position the themes do not hold', () => {
    expect(
      trainingProposal({ ...base, position: { name: 'Stivuitorist', staffCategory: 'execution' } })
    ).toMatchObject({ material: null, themesRevisionId: null });
  });

  it("proposes the category's session from the fire-safety themes, with no verifier", () => {
    expect(
      trainingProposal({ ...base, domain: 'su', themes: fireThemes, heldOn: '2026-05-02' })
    ).toEqual({
      durationMinutes: 120,
      material:
        'IPSU art. 74–146; I.P.S.U. Lucrul cu foc deschis, art. 1–7; instrucțiunile de apărare împotriva incendiilor afișate la locul de muncă; organizarea apărării împotriva incendiilor la locul de muncă',
      trainer: manager,
      verifier: null,
      admittedBy: null,
      themesRevisionId: fireThemes.id,
    });
  });

  it('has the fire-safety technician train the technical-administrative staff', () => {
    expect(
      trainingProposal({ ...base, domain: 'su', themes: fireThemes, position: accountant }).trainer
    ).toEqual(technician);
  });

  it('proposes the introductory general plans with the specialist or the technician', () => {
    expect(trainingProposal({ ...base, phase: 'introductory_general' })).toEqual({
      durationMinutes: 240,
      material: hiringPlans.ssm.introductoryGeneral,
      trainer: specialist,
      verifier: specialist,
      admittedBy: null,
      themesRevisionId: null,
    });
    expect(trainingProposal({ ...base, domain: 'su', phase: 'introductory_general' })).toEqual({
      durationMinutes: 480,
      material: hiringPlans.su.introductoryGeneral,
      trainer: technician,
      verifier: null,
      admittedBy: null,
      themesRevisionId: null,
    });
  });

  it("cites the position's modules in the occupational safety workplace plan, and admits to work", () => {
    expect(trainingProposal({ ...base, phase: 'workplace' })).toEqual({
      durationMinutes: 240,
      material:
        'Riscurile de accidentare și îmbolnăvire profesională specifice locului de muncă și/sau postului de lucru; H.G. 1051/2006, H.G. 1028/2006, H.G. 1146/2006, H.G. 493/2006; I.P.S.S.M. Art. 1 – 290; I.P.S.S.M. Activități de birou, Art. 1 – 12; I.P.S.S.M. Sudură oxiacetilenică, Art. 1 – 31; măsuri în cazul pericolului grav și iminent; Demonstrații practice privind activitățile desfășurate și echipamentele de muncă utilizate; exerciții practice privind utilizarea echipamentului individual de protecție, a mijloacelor de alarmare, intervenție, evacuare și de prim ajutor.',
      trainer: manager,
      verifier: specialist,
      admittedBy: manager,
      themesRevisionId: ssmThemes.id,
    });
  });

  it('leaves the modules out of the workplace plan without a themes revision', () => {
    expect(trainingProposal({ ...base, phase: 'workplace', themes: null })).toMatchObject({
      material: `${hiringPlans.ssm.workplaceOpening}${hiringPlans.ssm.workplaceClosing}`,
      themesRevisionId: null,
    });
  });

  it('names the posted instructions in the fire-safety workplace plan', () => {
    expect(
      trainingProposal({ ...base, domain: 'su', phase: 'workplace', themes: fireThemes })
    ).toMatchObject({
      durationMinutes: 480,
      material: expect.stringContaining(
        'instrucțiunile de apărare împotriva incendiilor afișate la locul de muncă; organizarea'
      ),
      trainer: manager,
      verifier: null,
      admittedBy: manager,
      themesRevisionId: fireThemes.id,
    });
  });

  it("cites the category's fire-safety modules in the workplace plan", () => {
    expect(
      trainingProposal({ ...base, domain: 'su', phase: 'workplace', themes: fireThemes }).material
    ).toBe(
      `${hiringPlans.su.workplaceOpening}I.P.S.U. Lucrul cu foc deschis, art. 1–7; ${hiringPlans.su.workplaceClosing}`
    );
    const { fireThemes: themes, ...withoutModules } = fireThemes.snapshot;
    const before = {
      ...fireThemes,
      snapshot: {
        ...withoutModules,
        fireThemes: {
          ...themes!,
          categories: themes!.categories.map((category) => ({ ...category, modules: undefined })),
        },
      },
    };
    expect(
      trainingProposal({ ...base, domain: 'su', phase: 'workplace', themes: before }).material
    ).toBe(`${hiringPlans.su.workplaceOpening}${hiringPlans.su.workplaceClosing}`);
  });

  it('has the workplace manager give the administrative staff their fire-safety workplace training, and the technician the heads', () => {
    const workplace = {
      ...base,
      domain: 'su' as const,
      phase: 'workplace' as const,
      themes: fireThemes,
      position: accountant,
    };
    const clerk = { employeeId: 'e-clerk', fullName: 'Dan RUS' };
    const head = { employeeId: null, fullName: 'Ion POP' };
    expect(trainingProposal({ ...workplace, trainees: [clerk] })).toMatchObject({
      trainer: manager,
      admittedBy: manager,
    });
    expect(trainingProposal({ ...workplace, trainees: [clerk, head] }).trainer).toEqual(technician);
    expect(trainingProposal({ ...workplace, trainees: [] }).trainer).toEqual(technician);
    expect(
      trainingProposal({ ...workplace, phase: 'periodic', trainees: [clerk] }).trainer
    ).toEqual(technician);
    expect(
      trainingProposal({ ...workplace, domain: 'ssm', themes: ssmThemes, trainees: [clerk] })
        .trainer
    ).toEqual(specialist);
  });

  it('has the workplace manager give the execution staff their fire-safety workplace training, and the technician a head among them, as the themes do', () => {
    const workplace = {
      ...base,
      domain: 'su' as const,
      phase: 'workplace' as const,
      themes: fireThemes,
      position: welder,
    };
    const worker = { employeeId: 'e-worker', fullName: 'Dan RUS' };
    const head = { employeeId: null, fullName: 'Ion POP' };
    expect(trainingProposal({ ...workplace, trainees: [worker] })).toMatchObject({
      trainer: manager,
      admittedBy: manager,
    });
    expect(trainingProposal({ ...workplace, trainees: [worker, head] }).trainer).toEqual(
      technician
    );
    expect(trainingProposal({ ...workplace, trainees: [head] }).trainer).toEqual(technician);
    expect(trainingProposal({ ...workplace, trainees: [] }).trainer).toEqual(manager);
    expect(
      trainingProposal({ ...workplace, phase: 'periodic', trainees: [worker, head] }).trainer
    ).toEqual(manager);
  });

  it('has the legal representative admit to work where the client names no manager', () => {
    expect(
      trainingProposal({
        ...base,
        phase: 'workplace',
        people: { ...base.people, workplaceManager: null },
      })
    ).toMatchObject({ trainer: representative, admittedBy: representative });
  });

  it('never has the trainee train themself: the representative steps in, then the specialist or the technician', () => {
    const head = { ...manager, employeeId: 'e-head' };
    const trainees = [{ employeeId: 'e-head', fullName: 'Ion POP' }];
    const selfTaught = { ...base, people: { ...base.people, workplaceManager: head }, trainees };
    expect(trainingProposal(selfTaught)).toMatchObject({
      trainer: representative,
      verifier: specialist,
    });
    expect(
      trainingProposal({
        ...selfTaught,
        people: {
          ...selfTaught.people,
          legalRepresentative: { ...representative, employeeId: 'e-head' },
        },
      })
    ).toMatchObject({ trainer: specialist, verifier: specialist });
    expect(
      trainingProposal({
        ...selfTaught,
        domain: 'su',
        themes: fireThemes,
        people: {
          ...selfTaught.people,
          legalRepresentative: { ...representative, employeeId: 'e-head' },
        },
      })
    ).toMatchObject({ trainer: technician, verifier: null });
    expect(
      trainingProposal({
        ...selfTaught,
        phase: 'workplace',
        trainees: [...trainees, { employeeId: 'e-other', fullName: 'Dan RUS' }],
      })
    ).toMatchObject({ trainer: manager, admittedBy: manager });
  });

  it('proposes an hour and no material for a supplementary training', () => {
    expect(trainingProposal({ ...base, phase: 'supplementary' })).toEqual({
      durationMinutes: 60,
      material: null,
      trainer: manager,
      verifier: specialist,
      admittedBy: null,
      themesRevisionId: null,
    });
  });

  it('proposes the eight hours of the workplace training only for the cases the fire-safety order repeats it', () => {
    const minutes = (supplementaryReason?: SupplementaryTrainingReason) =>
      trainingProposal({ ...base, domain: 'su', phase: 'supplementary', supplementaryReason })
        .durationMinutes;
    expect(minutes('absence_over_thirty_days')).toBe(480);
    expect(minutes('after_emergency')).toBe(480);
    expect(minutes('rules_changed')).toBeNull();
    expect(minutes()).toBeNull();
  });
});

describe('sessionHeldIn', () => {
  const sessions = [
    { month: 'MAI', content: 'b', duration: '120 min' },
    { month: 'FEBRUARIE', content: 'a', duration: '120 min' },
  ];

  it('finds none in an empty schedule', () => {
    expect(sessionHeldIn([], '2026-03-01')).toBeNull();
  });

  it('takes the session of the month, else the one before, else the last of the year', () => {
    expect(sessionHeldIn(sessions, '2026-05-01')?.content).toBe('b');
    expect(sessionHeldIn(sessions, '2026-03-31')?.content).toBe('a');
    expect(sessionHeldIn(sessions, '2026-01-31')?.content).toBe('b');
  });
});
