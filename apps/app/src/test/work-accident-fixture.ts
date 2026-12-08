import {
  nearestWorkAccidentDeadline,
  nextWorkAccidentStep,
  suggestWorkAccidentRoute,
  type WorkAccidentCase,
  type WorkAccidentDocumentTypeKey,
  type WorkAccidentStep,
  workAccidentStepStates,
  type WorkAccidentVictim,
} from '@ssm-usor/contracts';

import type {
  WorkAccidentCaseDocumentsResponse,
  WorkAccidentFiamResponse,
} from '@/api/generated/api';

import { clientId, employeeId, workplaceId } from './records';

export const workAccidentId = '4f6a2c1e-8b3d-4e5f-9a7b-1c2d3e4f5a6b';
export const victimId = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';

const caseUpdatedAt = '2026-12-07T09:00:00.000Z';

const noFacts = {
  corCode: null,
  citizenship: null,
  firstEmploymentOn: null,
  occupationStartedOn: null,
  maritalStatus: null,
  childrenInCare: null,
  minorChildrenInCare: null,
  otherDependants: null,
};

export function workAccidentVictimRecord(
  overrides: Partial<WorkAccidentVictim> = {}
): WorkAccidentVictim {
  return {
    id: victimId,
    person: { type: 'employee', employeeId },
    displayName: 'Andrei Mihăilescu',
    consequence: 'temporary_incapacity',
    incapacityPeriods: [],
    registration: { type: 'client' },
    workerFacts: { ...noFacts, corCode: '832201', citizenship: 'română' },
    workerFactsOverride: {},
    ...overrides,
  };
}

type StepRecord = Pick<
  WorkAccidentStep,
  'step' | 'victimId' | 'completedAt' | 'note' | 'extendedDueOn'
>;

// Steps come from the contracts' own rules, as the API builds them, so a fixture cannot drift.
export function workAccidentCaseRecord(
  overrides: Partial<WorkAccidentCase> = {},
  { records = [] as StepRecord[], now }: { records?: StepRecord[]; now: Date }
): WorkAccidentCase {
  const victims = overrides.victims ?? [workAccidentVictimRecord()];
  const kind = overrides.kind ?? 'accident';
  const suggestedRoute = suggestWorkAccidentRoute(kind, victims);
  const base = {
    id: workAccidentId,
    clientId,
    kind,
    start: 'event' as const,
    occurredAt: '2026-12-07T08:40:00.000Z',
    place: {
      type: 'client_workplace' as const,
      workplaceId,
      name: 'Sediu social',
      countyCode: 'B' as const,
      archived: false,
    },
    exactPlace: 'Rampa de încărcare',
    description: 'A alunecat de pe rampa de încărcare în timp ce descărca un palet.',
    suggestedRoute,
    route: overrides.routeOverride === 'itm' ? ('itm' as const) : suggestedRoute,
    routeOverride: null,
    ending: 'none' as const,
    hoursWorked: null,
    shiftsWorked: null,
    unitCaen: null,
    ownershipForm: null,
    sceneChanged: false,
    minorStatementsTaken: false,
    minorDossierRequested: false,
    missingPersonCourtRuled: false,
    closedAt: null,
    deletingAt: null,
    availableEndings: [],
    triggers: {
      investigationEndedOn: null,
      dossierReturnedOn: null,
      itmApprovalReceivedOn: null,
      itmReportReceivedOn: null,
    },
    sendings: [],
    files: [],
    commission: [],
    commissionWarnings: [],
    statements: [],
    createdBy: null,
    createdAt: '2026-12-07T09:00:00.000Z',
    updatedAt: caseUpdatedAt,
    ...overrides,
    victims,
  };
  const steps = workAccidentStepStates(base, records, now);
  const open = base.ending === 'none';
  return {
    ...base,
    steps,
    nextStep: nextWorkAccidentStep(steps),
    nearestDeadline: open ? nearestWorkAccidentDeadline(steps) : null,
  };
}

export type CaseDocumentsRecord = WorkAccidentCaseDocumentsResponse;
type RevisionRecord = WorkAccidentCaseDocumentsResponse['documents'][number]['revisions'][number];

export function caseRevisionRecord(overrides: Partial<RevisionRecord> = {}): RevisionRecord {
  return {
    id: '5b6c7d8e-9f0a-4b1c-8d2e-3f4a5b6c7d8e',
    revision: 1,
    status: 'draft',
    issueDate: '2026-12-07',
    dataChanged: false,
    editedAt: null,
    issuedAt: null,
    hasPdf: false,
    hasSignedCopy: false,
    receivedCopy: null,
    templateVersion: null,
    annexes: [],
    createdAt: '2026-12-07T10:00:00.000Z',
    ...overrides,
  };
}

export function caseDocumentRecord(
  typeKey: WorkAccidentDocumentTypeKey,
  revisions: RevisionRecord[],
  overrides: Partial<WorkAccidentCaseDocumentsResponse['documents'][number]> = {}
): WorkAccidentCaseDocumentsResponse['documents'][number] {
  return {
    id: '6c7d8e9f-0a1b-4c2d-9e3f-4a5b6c7d8e9f',
    typeKey,
    title: typeKey,
    victimId: null,
    statementId: null,
    editable: typeKey !== 'accident_dossier',
    revisions,
    ...overrides,
  };
}

export const noCaseDocuments = (): CaseDocumentsRecord => ({
  documents: [],
  missingDossierItems: [],
  dossierItems: [],
  dossierIndex: null,
});

export function workAccidentFiamRecord(
  overrides: Partial<WorkAccidentFiamResponse> = {}
): WorkAccidentFiamResponse {
  return {
    answers: {},
    caseAnswers: {},
    updatedAt: caseUpdatedAt,
    hasWorkerRecord: true,
    itmReport: null,
    derived: {
      legalForm: 'SRL',
      ownership: null,
      citizenship: '1',
      citizenshipSource: 'worker',
      shiftLength: '8_ore',
      shifts: 1,
      workplaceStartedOn: '2023-03-15',
    },
    route: 'commission',
    incapacityOutcome: null,
    gaps: {
      form: [
        { field: 'C1', label: 'tipul angajatorului', source: 'fiam_case' },
        { field: 'J1', label: 'tipul leziunii', source: 'fiam' },
        { field: 'G1', label: 'ocupația și codul COR', source: 'worker' },
      ],
      annex: [{ field: 'FIAM', label: 'numărul FIAM dat de ITM', source: 'fiam' }],
    },
    ...overrides,
  };
}

const fiamPath = new RegExp(
  `^/clients/${clientId}/work-accidents/${workAccidentId}/victims/[^/]+/fiam$`
);

export function caseSideRequest(
  url: URL,
  method: string,
  documents: CaseDocumentsRecord = noCaseDocuments()
) {
  if (method !== 'GET') return undefined;
  if (url.pathname === `/clients/${clientId}/work-accidents/${workAccidentId}/documents`) {
    return Response.json(documents);
  }
  if (url.pathname === `/clients/${clientId}/work-accidents/${workAccidentId}/statements`) {
    return Response.json({ statements: [], canFile: true, candidates: [] });
  }
  if (fiamPath.test(url.pathname)) return Response.json(workAccidentFiamRecord());
  if (url.pathname === '/organization/members') {
    return Response.json({ items: [organizationMemberRecord()] });
  }
  return undefined;
}

export const memberUserId = '7d8e9f0a-1b2c-4d3e-8f4a-5b6c7d8e9f0a';

export function organizationMemberRecord() {
  return {
    userId: memberUserId,
    email: 'cristina.dobre@example.test',
    fullName: 'Cristina Dobre',
    professionalTitle: 'Inspector SSM',
    role: 'owner' as const,
    joinedAt: '2026-01-10T08:00:00.000Z',
  };
}
