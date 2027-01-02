import {
  type ProposedTrainingPerson,
  repeatsFireWorkplaceTraining,
  type StaffCategory,
  type SupplementaryTrainingReason,
  type TrainingDomain,
  type TrainingPhase,
  type TrainingProposal,
} from '@ssm-usor/contracts';

import { type Identified, samePerson } from '../documents/people';
import { monthNames } from '../documents/themes';
import { resolveSsmTrainer, resolveTrainer } from '../documents/trainer';

// The content lines of the hiring plans, as the 4.1 and SU 3.1 templates print them in chapters I
// and II: static text there, so a plan edited in a Word file is never read back (ADR 021).
// scripts/lib/training-plans.test.ts holds them to the templates.
export const hiringPlans = {
  ssm: {
    introductoryGeneral:
      'Conform MISSMIG Art. 1 – 328; Legislația de securitate și sănătate în muncă; Consecințele posibile ale necunoașterii și nerespectării legislației de securitate și sănătate în muncă; Măsuri de acordare a primului ajutor, de prevenire și stingere a incendiilor și evacuarea lucrătorilor; Riscurile de accidentare și îmbolnăvire profesională specifice unității.',
    workplaceOpening:
      'Riscurile de accidentare și îmbolnăvire profesională specifice locului de muncă și/sau postului de lucru; H.G. 1051/2006, H.G. 1028/2006, H.G. 1146/2006, H.G. 493/2006; I.P.S.S.M. Art. 1 – 290; ',
    workplaceClosing:
      'măsuri în cazul pericolului grav și iminent; Demonstrații practice privind activitățile desfășurate și echipamentele de muncă utilizate; exerciții practice privind utilizarea echipamentului individual de protecție, a mijloacelor de alarmare, intervenție, evacuare și de prim ajutor.',
  },
  su: {
    introductoryGeneral:
      'IPSU art. 1–104, 131–139, 150–214, 236–257; Legea 307/2006; Legea 481/2004; OMAI 712/2005; modul de acțiune în cazul unei situații de urgență; testare.',
    workplaceOpening: 'IPSU art. 105–130, 140–149, 215–235; ',
    workplaceClosing:
      'instrucțiunile de apărare împotriva incendiilor afișate la locul de muncă; organizarea apărării împotriva incendiilor la locul de muncă; OMAI 1184/2006; OMAI 163/2007; prezentarea riscurilor de incendiu ale locului de muncă și a planului de evacuare; utilizarea stingătorului (demonstrații practice); deciziile interne în domeniul situațiilor de urgență.',
  },
} as const;

export const hiringMinutes: Record<TrainingDomain, number> = { ssm: 240, su: 480 };

/**
 * The floors of H.G. 1425/2006 art. 80^1 and OMAI 712/2005 art. 18. No act sets one for changed
 * fire-safety instructions.
 */
const supplementaryMinutes = (domain: TrainingDomain, reason?: SupplementaryTrainingReason) => {
  if (domain === 'ssm') return 60;
  return repeatsFireWorkplaceTraining(reason) ? hiringMinutes.su : null;
};

export const fireSafetyTechnicianJobTitle = 'Cadru tehnic PSI';

export const themesTypeKeys: Record<TrainingDomain, string> = {
  ssm: 'training_themes',
  su: 'fire_training_themes',
};

type Session = { month: string; content: string; duration: string };

export type ThemesRevision = { id: string; snapshot: unknown };

/** With the employee behind the person where the data knows one, which the answer leaves out. */
export type ProposalPerson = ProposedTrainingPerson & { employeeId?: string | null };

export const proposalPerson = (
  name: string | null | undefined,
  jobTitle: string | null | undefined,
  employeeId: string | null = null
): ProposalPerson | null =>
  name?.trim() ? { name: name.trim(), jobTitle: jobTitle?.trim() || null, employeeId } : null;

export type ProposalPeople = {
  specialist: ProposalPerson | null;
  /** The first workplace manager in the order they were designated. */
  workplaceManager: ProposalPerson | null;
  legalRepresentative: ProposalPerson | null;
  fireSafetyTechnician: ProposalPerson | null;
};

export type ProposalFacts = {
  domain: TrainingDomain;
  phase: TrainingPhase;
  supplementaryReason?: SupplementaryTrainingReason;
  /** ISO date. */
  heldOn: string;
  position: { name: string; staffCategory: StaffCategory } | null;
  themes: ThemesRevision | null;
  people: ProposalPeople;
  /** The attendees chosen so far; empty before any is. */
  trainees?: readonly Identified[];
  /** The schedules' periodic duration, for a periodic training the themes have no session for. */
  periodicMinutes: number | null;
};

const record = (value: unknown): Record<string, unknown> | null =>
  typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : null;

const sessionsOf = (value: unknown): Session[] =>
  Array.isArray(value)
    ? value.filter(
        (session): session is Session =>
          typeof record(session)?.month === 'string' &&
          typeof record(session)?.content === 'string' &&
          typeof record(session)?.duration === 'string'
      )
    : [];

const positionKey = (name: string) => name.trim().toLocaleUpperCase('ro');

// Snapshots of themes generated before 2026-11 hold the post's name in capitals.
function ssmThemesPosition(snapshot: unknown, positionName: string) {
  const positions = record(record(snapshot)?.themes)?.positions;
  if (!Array.isArray(positions)) return null;
  return (
    positions
      .map(record)
      .find(
        (position) =>
          typeof position?.name === 'string' &&
          positionKey(position.name) === positionKey(positionName)
      ) ?? null
  );
}

function fireThemesCategory(snapshot: unknown, staffCategory: StaffCategory) {
  const categories = record(record(snapshot)?.fireThemes)?.categories;
  if (!Array.isArray(categories)) return null;
  return (
    categories.map(record).find((category) => category?.staffCategory === staffCategory) ?? null
  );
}

/**
 * The session of the month the training was held in, else the last one before it, a session
 * held late being the one it catches up; before the first of the year, the year's last.
 */
export function sessionHeldIn(sessions: readonly Session[], heldOn: string) {
  const heldMonth = Number(heldOn.slice(5, 7));
  const monthOf = (session: Session) =>
    monthNames.findIndex((name) => name.toLocaleUpperCase('ro') === session.month) + 1;
  const dated = sessions
    .map((session) => ({ session, month: monthOf(session) }))
    .filter(({ month }) => month > 0)
    .sort((a, b) => a.month - b.month);
  const before = dated.filter(({ month }) => month <= heldMonth);
  return (before.at(-1) ?? dated.at(-1))?.session ?? null;
}

const minutesOf = (duration: string) => {
  const minutes = /^(\d+)\s*min$/.exec(duration.trim())?.[1];
  return minutes ? Number(minutes) : null;
};

// The themes keep ranges together with no-break spaces, which a text field would carry along.
const plain = (text: string) => text.replace(/\u00a0/g, ' ');

function periodicMaterial(facts: ProposalFacts) {
  const { themes, position, domain } = facts;
  if (!themes || !position) return null;
  const sessions = sessionsOf(
    domain === 'ssm'
      ? ssmThemesPosition(themes.snapshot, position.name)?.sessions
      : fireThemesCategory(themes.snapshot, position.staffCategory)?.sessions
  );
  const session = sessionHeldIn(sessions, facts.heldOn);
  if (!session) return null;
  return { material: plain(session.content), minutes: minutesOf(session.duration) };
}

const citationsOf = (modules: unknown) =>
  Array.isArray(modules)
    ? modules.flatMap((module) => {
        const citation = record(module)?.citation;
        return typeof citation === 'string' ? [plain(citation)] : [];
      })
    : null;

function ssmWorkplaceMaterial(facts: ProposalFacts) {
  const { themes, position } = facts;
  const citations = citationsOf(
    themes && position ? ssmThemesPosition(themes.snapshot, position.name)?.modules : undefined
  );
  const plan = hiringPlans.ssm;
  return {
    material: `${plan.workplaceOpening}${(citations ?? []).map((citation) => `${citation}; `).join('')}${plan.workplaceClosing}`,
    fromThemes: citations !== null,
  };
}

function fireWorkplaceMaterial(facts: ProposalFacts) {
  const { themes, position } = facts;
  const citations = citationsOf(
    themes && position
      ? fireThemesCategory(themes.snapshot, position.staffCategory)?.modules
      : undefined
  );
  const plan = hiringPlans.su;
  return {
    material: `${plan.workplaceOpening}${(citations ?? []).map((citation) => `${citation}; `).join('')}${plan.workplaceClosing}`,
    fromThemes: citations !== null,
  };
}

const identified = (person: ProposalPerson): Identified => ({
  employeeId: person.employeeId ?? null,
  fullName: person.name,
});

const printed = (person: ProposalPerson | null): ProposedTrainingPerson | null =>
  person && { name: person.name, jobTitle: person.jobTitle };

/**
 * The trainer the themes name for a post: the specialist, or in fire safety the technician,
 * trains the technical-administrative staff, a workplace manager the others, and the legal
 * representative where the client names no manager, or where the manager would train only
 * themself; the specialist or the technician where that is the same person again (ADR 014,
 * ADR 019, amendments of 2026-10-22). In the fire-safety workplace training the technician
 * trains only the heads of the workplaces and the legal representative, whom the workplace
 * manager does not (ADR 019, amendment of 2026-12-06). Without a post, a workplace manager.
 */
function positionTrainer(facts: ProposalFacts) {
  const { people } = facts;
  const external = facts.domain === 'ssm' ? people.specialist : people.fireSafetyTechnician;
  const trainees = facts.trainees ?? [];
  const legalRepresentative = {
    employeeId: people.legalRepresentative?.employeeId ?? null,
    fullName: people.legalRepresentative?.name ?? null,
  };
  const heads = [people.workplaceManager, people.legalRepresentative].flatMap((person) =>
    person ? [identified(person)] : []
  );
  const staffCategory = facts.position?.staffCategory ?? null;
  const chain = {
    managers: people.workplaceManager ? [identified(people.workplaceManager)] : [],
    legalRepresentative: people.legalRepresentative && identified(people.legalRepresentative),
    specialist: external && identified(external),
  };
  const administrative = staffCategory === 'technical_administrative';
  const leads = trainees.some((trainee) =>
    heads.some((head) => samePerson(head, trainee, legalRepresentative))
  );
  const technicianTrains =
    facts.phase === 'workplace'
      ? leads || (administrative && trainees.length === 0)
      : administrative;
  if (facts.domain === 'su' && technicianTrains) return external;
  const resolved =
    facts.domain === 'ssm'
      ? resolveSsmTrainer(staffCategory, trainees, chain, legalRepresentative)
      : resolveTrainer(trainees, chain, legalRepresentative);
  switch (resolved?.kind) {
    case 'managers':
      return people.workplaceManager;
    case 'legal_representative':
      return people.legalRepresentative;
    case 'specialist':
      return external;
    default:
      return null;
  }
}

/** ADR 021, "Who signs what": the fire-safety sheet has no verifier's signature. */
export function trainingProposal(facts: ProposalFacts): TrainingProposal {
  const { domain, phase, people, themes } = facts;
  const verifier = domain === 'ssm' ? printed(people.specialist) : null;
  const proposal = (
    values: Pick<TrainingProposal, 'durationMinutes' | 'material'> & {
      trainer: ProposalPerson | null;
      fromThemes: boolean;
    }
  ): TrainingProposal => ({
    durationMinutes: values.durationMinutes,
    material: values.material,
    trainer: printed(values.trainer),
    verifier,
    admittedBy: phase === 'workplace' ? printed(positionTrainer(facts)) : null,
    themesRevisionId: values.fromThemes ? (themes?.id ?? null) : null,
  });
  switch (phase) {
    case 'introductory_general':
      return proposal({
        durationMinutes: hiringMinutes[domain],
        material: hiringPlans[domain].introductoryGeneral,
        trainer: domain === 'ssm' ? people.specialist : people.fireSafetyTechnician,
        fromThemes: false,
      });
    case 'workplace': {
      const { material, fromThemes } =
        domain === 'ssm' ? ssmWorkplaceMaterial(facts) : fireWorkplaceMaterial(facts);
      return proposal({
        durationMinutes: hiringMinutes[domain],
        material,
        trainer: positionTrainer(facts),
        fromThemes,
      });
    }
    case 'periodic': {
      const session = periodicMaterial(facts);
      return proposal({
        durationMinutes: session?.minutes ?? facts.periodicMinutes,
        material: session?.material ?? null,
        trainer: positionTrainer(facts),
        fromThemes: session !== null,
      });
    }
    case 'supplementary':
      return proposal({
        durationMinutes: supplementaryMinutes(domain, facts.supplementaryReason),
        material: null,
        trainer: positionTrainer(facts),
        fromThemes: false,
      });
  }
}
