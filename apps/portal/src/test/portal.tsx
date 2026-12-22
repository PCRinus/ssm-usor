import { currentAnalyticsNoticeVersion, currentPrivacyNoticeVersion } from '@ssm-usor/contracts';
import { createQueryClient } from '@ssm-usor/spa-runtime/query-client';
import { withoutRetryWait } from '@ssm-usor/spa-runtime/testing/query-client';
import type { Session } from '@supabase/supabase-js';
import type { SkipToken, UseQueryResult } from '@tanstack/react-query';
import { createMemoryHistory } from '@tanstack/react-router';
import { render } from '@testing-library/react';
import { vi } from 'vitest';

import {
  type PortalEmployeeDataResponse,
  type PortalMeResponse,
  type PortalMeResponseParticipationsItem,
  type PortalTestsResponse,
  type PortalTrainingRecordsResponse,
  type PortalTrainingRecordsResponseItemsItemSlotsItem,
  type PortalTrainingSheetsResponse,
  useGetPortalEmployeeData,
  useGetPortalMe,
  useGetPortalSigningAgreementState,
  useGetPortalTests,
  useGetPortalTrainingSheets,
  useListPortalClientSignatureRequests,
  useListPortalSignatureRequests,
  useListPortalSigningAgreements,
  useListPortalStatements,
  useListPortalTrainingRecords,
} from '@/api/generated/api';
import { ApiHttpError } from '@/api/http';
import App from '@/app/App';
import { createPortalRuntime, type PortalRuntime } from '@/app/portal-runtime';
import type { AuthClient } from '@/features/auth/auth-store';

export function fakeSession(user: { email?: string; phone?: string } = {}): Session {
  return {
    access_token: 'access-token',
    refresh_token: 'refresh-token',
    expires_in: 3600,
    token_type: 'bearer',
    user: {
      id: 'user-1',
      app_metadata: {},
      user_metadata: {},
      aud: 'authenticated',
      created_at: '2026-10-17T08:00:00Z',
      email: user.email ?? 'ana@example.ro',
      phone: user.phone ?? '',
    },
  } as Session;
}

export function fakeAuthClient(session: Session | null = null) {
  return {
    getSession: vi.fn(async () => ({ data: { session }, error: null })),
    onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
    signOut: vi.fn(async () => ({ error: null })),
    signInWithOtp: vi.fn<AuthClient['signInWithOtp']>(async () => ({ error: null })),
    verifyOtp: vi.fn(async () => ({ data: { session: fakeSession() }, error: null })),
  } satisfies AuthClient;
}

const runtimes: PortalRuntime[] = [];

export function disposeRuntimes() {
  runtimes.splice(0).forEach((runtime) => runtime.dispose());
}

export function mountPortal(client: AuthClient | null, path = '/') {
  const runtime = createPortalRuntime(
    client,
    withoutRetryWait(createQueryClient()),
    createMemoryHistory({ initialEntries: [path] }),
    'http://localhost:8787'
  );
  runtimes.push(runtime);
  render(<App runtime={runtime} />);
  return runtime;
}

export function participation(
  overrides: Partial<PortalMeResponseParticipationsItem> = {}
): PortalMeResponseParticipationsItem {
  return {
    participantId: '6f0c3e43-0c1b-4f4b-8a1e-000000000001',
    organizationName: 'Prevenție Vest S.R.L.',
    clientId: '6f0c3e43-0c1b-4f4b-8a1e-0000000000c1',
    clientName: 'Mobilă Bună S.A.',
    kind: 'employee',
    employeeId: '6f0c3e43-0c1b-4f4b-8a1e-0000000000e1',
    fullName: 'Pop Ana',
    noticeVersion: currentPrivacyNoticeVersion,
    language: null,
    ...overrides,
  };
}

function queryResult<T>(data: T) {
  return {
    data,
    error: null,
    isPending: false,
    isError: false,
    isSuccess: true,
    refetch: vi.fn(),
  };
}

export function queryPending() {
  return {
    data: undefined,
    error: null,
    isPending: true,
    isError: false,
    isSuccess: false,
    refetch: vi.fn(),
  };
}

function queryFailure(status: number, data?: unknown) {
  return {
    data,
    error: new ApiHttpError(status, { error: 'forbidden', message: 'Forbidden.' }),
    isPending: false,
    isError: true,
    isSuccess: false,
    refetch: vi.fn(),
  };
}

type QueryHook = (...args: never[]) => UseQueryResult<unknown, unknown>;

type QueryOptions<Args extends unknown[]> = Args extends [infer Head, ...infer Rest]
  ? 'query' extends keyof NonNullable<Head>
    ? NonNullable<NonNullable<Head>['query' & keyof NonNullable<Head>]>
    : QueryOptions<Rest>
  : never;

// Orval's hooks are generic in TData, so their return type reads as unknown; the query function in
// their options is not, and carries what the endpoint answers.
type QueryData<H extends QueryHook> = Awaited<
  ReturnType<Exclude<NonNullable<QueryOptions<Required<Parameters<H>>>['queryFn']>, SkipToken>>
>;

export function mockQuery<H extends QueryHook>(hook: H, data: QueryData<H>) {
  vi.mocked(hook).mockReturnValue(queryResult(data) as never);
}

export function mockPending(hook: QueryHook) {
  vi.mocked(hook).mockReturnValue(queryPending() as never);
}

// With data, a refresh that failed after an earlier read.
export function mockFailure(hook: QueryHook, status: number, data?: unknown) {
  vi.mocked(hook).mockReturnValue(queryFailure(status, data) as never);
}

type ReadySheet = PortalTrainingSheetsResponse['ssm'];

export function readySheets(
  overrides: { ssm?: Partial<ReadySheet>; su?: Partial<ReadySheet> } = {}
): PortalTrainingSheetsResponse {
  const sheet = (sheetOverrides: Partial<ReadySheet> = {}) => ({
    ready: true,
    missing: [],
    stored: false,
    sequences: [],
    versions: {},
    ...sheetOverrides,
  });
  return { ssm: sheet(overrides.ssm), su: sheet(overrides.su) };
}

const agreed = {
  granted: true,
  noticeVersion: currentAnalyticsNoticeVersion,
  chosenAt: '2026-12-21T10:00:00+00:00',
};

export const portalMe = (
  ...participations: PortalMeResponseParticipationsItem[]
): PortalMeResponse => ({
  participations,
  analyticsChoices: { analytics: agreed, replay: agreed },
});

export function stubEmployeePortal() {
  mockQuery(useGetPortalMe, portalMe(participation()));
  mockQuery(useListPortalSignatureRequests, { items: [] });
  mockQuery(useListPortalClientSignatureRequests, { items: [] });
  mockQuery(useListPortalSigningAgreements, { items: [] });
  mockQuery(useGetPortalSigningAgreementState, { agreement: null, unavailable: null });
  mockQuery(useListPortalTrainingRecords, trainingRecords());
  mockQuery(useGetPortalEmployeeData, employeeData());
  mockQuery(useGetPortalTrainingSheets, readySheets());
  mockQuery(useGetPortalTests, portalTests());
  mockQuery(useListPortalStatements, { items: [] });
}

export const trainingStatus = (
  overrides: Partial<PortalTrainingRecordsResponse['training']['ssm']> = {}
): PortalTrainingRecordsResponse['training']['ssm'] => ({
  state: 'current',
  dueOn: '2027-03-12',
  lastPeriodicOn: '2026-09-12',
  intervalMonths: 6,
  intervalSource: 'client',
  ...overrides,
});

export const recordSlot = (
  slot: PortalTrainingRecordsResponseItemsItemSlotsItem['slot'],
  overrides: Partial<PortalTrainingRecordsResponseItemsItemSlotsItem> = {}
): PortalTrainingRecordsResponseItemsItemSlotsItem => ({
  slot,
  state: 'unassigned',
  signedAt: null,
  signerName: null,
  signerJobTitle: null,
  ...overrides,
});

export function trainingRecords(
  overrides: Partial<PortalTrainingRecordsResponse> = {}
): PortalTrainingRecordsResponse {
  return {
    items: [
      {
        id: '6f0c3e43-0c1b-4f4b-8a1e-0000000000a1',
        domain: 'ssm',
        phase: 'periodic',
        heldOn: '2026-09-12',
        durationMinutes: 90,
        material: 'Instrucțiuni proprii pentru utilizarea fierăstrăului circular.',
        trainer: { name: 'Radu Stan', jobTitle: 'Șef de atelier' },
        verifier: null,
        supplementaryReason: null,
        source: 'app',
        occupation: 'Tâmplar',
        admission: null,
        slots: [recordSlot('trainee'), recordSlot('trainer')],
      },
      {
        id: '6f0c3e43-0c1b-4f4b-8a1e-0000000000a2',
        domain: 'su',
        phase: 'introductory_general',
        heldOn: '2026-02-03',
        durationMinutes: 480,
        material: 'Prevenirea și stingerea incendiilor.',
        trainer: { name: 'Ioana Dinu', jobTitle: 'Cadru tehnic PSI' },
        verifier: null,
        supplementaryReason: null,
        source: 'app',
        occupation: 'Tâmplar',
        admission: null,
        slots: [recordSlot('trainee'), recordSlot('trainer')],
      },
    ],
    training: {
      ssm: trainingStatus(),
      su: trainingStatus({ state: 'overdue', dueOn: '2026-08-03', intervalMonths: 12 }),
    },
    ...overrides,
  };
}

export function employeeData(): PortalEmployeeDataResponse {
  return {
    employee: {
      lastName: 'Pop',
      firstName: 'Ana',
      employeeNumber: 'M-17',
      contractTitle: 'Tâmplar universal',
      position: 'Tâmplar',
      workplace: 'Atelierul din Lugoj',
      hiredAt: '2024-02-15',
      homeAddress: 'Str. Lungă 5, Lugoj',
      residenceAddress: null,
      birthDate: '1990-05-04',
      birthPlace: 'Timișoara',
      bloodGroup: 'A(II)',
      rhFactor: '+',
      qualification: 'Tâmplar',
      education: 'Liceu',
      authorizations: null,
      commuteRoute: 'Pe jos, pe strada Lungă',
      commuteMeans: ['on_foot'],
      commuteMeansOther: null,
      commuteMinutes: 15,
    },
    training: trainingRecords().training,
    client: { name: 'Mobilă Bună S.A.' },
    provider: { name: 'Prevenție Vest S.R.L.', phone: '0722 000 111' },
  };
}

type PortalDomainTests = PortalTestsResponse['ssm'];

export const testStatus = (
  overrides: Partial<PortalDomainTests['status']> = {}
): PortalDomainTests['status'] => ({
  state: 'none',
  awaitingTest: null,
  lastPassedOn: null,
  dueOn: null,
  ...overrides,
});

export function portalTests(
  overrides: { ssm?: Partial<PortalDomainTests>; su?: Partial<PortalDomainTests> } = {}
): PortalTestsResponse {
  const domain = (domainOverrides: Partial<PortalDomainTests> = {}) => ({
    status: testStatus(),
    results: [],
    attempts: [],
    inProgress: null,
    ...domainOverrides,
  });
  return {
    ssm: domain(overrides.ssm) as PortalTestsResponse['ssm'],
    su: domain(overrides.su) as PortalTestsResponse['su'],
  };
}

type TestResult = PortalDomainTests['results'][number];

// One of the SU tests unless said otherwise: the only area with both a hiring and an annual one.
export function testResult({
  trainee = 'signed',
  available = true,
  ...overrides
}: Partial<Omit<TestResult, 'sheet'>> & {
  trainee?: TestResult['sheet']['signed']['trainee'];
  available?: boolean;
} = {}): TestResult {
  return {
    id: '6f0c3e43-0c1b-4f4b-8a1e-0000000e0002',
    employeeId: participation().employeeId!,
    domain: 'su',
    test: 'hiring',
    takenOn: '2026-10-21',
    material: 'Test de verificare a cunoștințelor',
    grade: 'admis',
    examiner: { name: 'Ana Ionescu', jobTitle: 'Inspector SSM' },
    source: 'portal',
    attemptId: '6f0c3e43-0c1b-4f4b-8a1e-0000000a0001',
    sheet: { available, signed: { trainee, examiner: 'pending' } },
    createdAt: '2026-10-21T08:10:00Z',
    updatedAt: '2026-10-21T08:10:00Z',
    ...overrides,
  };
}
