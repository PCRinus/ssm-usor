import { apiErrorResponseSchema } from '@ssm-usor/contracts';
import { unzipSync } from 'fflate';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { ApiEnv } from '../../lib/env';
import { apiRequest } from '../../test/request';
import {
  callsTo,
  mockUpstream,
  stubFetch,
  testEnv,
  testSecretKey,
  testUser,
  type UpstreamCall,
  type UpstreamRoutes,
} from '../../test/upstream';
import { toCsvBytes } from './csv';

const organizationId = '4d1c2a9e-7b3f-4e8a-9c5d-2f6b8a0e1c3d';
const clientId = 'c1c1c1c1-0000-4000-8000-000000000001';
const otherClientId = 'c1c1c1c1-0000-4000-8000-000000000009';
const employeeId = 'e1e1e1e1-0000-4000-8000-000000000001';
const otherEmployeeId = 'e1e1e1e1-0000-4000-8000-000000000009';
const participantId = '88888888-0000-4000-8000-000000000001';
const adminParticipantId = '88888888-0000-4000-8000-000000000002';
const otherAccountId = '99999999-0000-4000-8000-000000000009';
const ssmSheetId = 's1s1s1s1-0000-4000-8000-000000000001';
const suSheet1Id = 's1s1s1s1-0000-4000-8000-000000000002';
const suSheet2Id = 's1s1s1s1-0000-4000-8000-000000000003';
const ssmRecordId = 'r1r1r1r1-0000-4000-8000-000000000001';
const suRecord1Id = 'r1r1r1r1-0000-4000-8000-000000000002';
const suRecord2Id = 'r1r1r1r1-0000-4000-8000-000000000003';
const testSheetId = 't1t1t1t1-0000-4000-8000-000000000001';
const testResultId = 't2t2t2t2-0000-4000-8000-000000000001';
const dutiesScanFileId = 'f1f1f1f1-0000-4000-8000-000000000001';
const agreementScanFileId = 'f1f1f1f1-0000-4000-8000-000000000002';
const accidentCaseId = 'a1a1a1a1-0000-4000-8000-000000000001';
const victimId = 'v1v1v1v1-0000-4000-8000-000000000001';
const statementId = 'd1d1d1d1-0000-4000-8000-000000000001';
const fiamRevisionId = 'd2d2d2d2-0000-4000-8000-000000000001';
const reportRevisionId = 'd3d3d3d3-0000-4000-8000-000000000001';

const archivePath = `/portal/participants/${participantId}/archive`;

const encode = (text: string) => new TextEncoder().encode(text);
const decode = (bytes: Uint8Array) => new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes);

const mergePdfs = vi.fn<(files: ArrayBuffer[]) => Promise<ArrayBuffer>>();
const stampPages = vi.fn<(pdf: ArrayBuffer, text: string) => Promise<ArrayBuffer>>();

function buildEnv(overrides: Partial<ApiEnv['Bindings']> = {}) {
  return testEnv({
    SUPABASE_SECRET_KEY: testSecretKey,
    PDF_CONVERSION: 'service',
    PDF: {
      convertDocx: vi.fn(),
      convertDocuments: vi.fn(),
      convertForm: vi.fn(),
      mergePdfs,
      convertXlsx: vi.fn(),
    },
    SIGNER: {
      prepareSheet: vi.fn(),
      addSignatureFields: vi.fn(),
      fillFields: vi.fn(),
      beginSignature: vi.fn(),
      finishSignature: vi.fn(),
      validate: vi.fn(),
      stampPages,
    },
    ...overrides,
  } as Partial<ApiEnv['Bindings']>);
}

const employeeParticipation = {
  participant_id: participantId,
  organization_id: organizationId,
  organization_name: 'Protect SSM',
  client_id: clientId,
  client_name: 'S.C. CLIENT DEMO S.R.L.',
  kind: 'employee',
  employee_id: employeeId,
  full_name: 'Popescu Ion',
  notice_version: '1',
  language: null,
  access: 'full',
};

const adminOnlyParticipation = {
  participant_id: adminParticipantId,
  organization_id: organizationId,
  organization_name: 'Protect SSM',
  client_id: clientId,
  client_name: 'S.C. CLIENT DEMO S.R.L.',
  kind: 'client_administrator',
  employee_id: null,
  full_name: 'Ionescu Maria',
  notice_version: '1',
  language: null,
  access: 'full',
};

const trainingStatus = {
  ssm_state: 'current',
  ssm_due_on: '2027-01-06',
  ssm_last_periodic_on: '2026-04-03',
  ssm_interval_months: 6,
  ssm_interval_source: 'client',
  su_state: 'due',
  su_due_on: '2026-12-30',
  su_last_periodic_on: '2026-01-10',
  su_interval_months: 12,
  su_interval_source: 'client',
};

const employeeRow = {
  id: employeeId,
  last_name: 'Popescu',
  first_name: 'Ion',
  employee_number: '0042',
  job_title: 'Sudor',
  hired_at: '2020-03-01',
  home_address: 'Str. Lungă 12, Timișoara',
  residence_address: 'Str. Florilor 3, Dumbrăvița',
  birth_date: '1988-03-14',
  birth_place: 'Lugoj',
  blood_group: 'A(II)',
  rh_factor: '+',
  qualification: 'Sudor electric',
  education: 'Liceu',
  authorizations: null,
  commute_route: 'Str. Lungă - Str. Fabricii',
  commute_means: ['public_transport', 'on_foot'],
  commute_means_other: null,
  commute_minutes: 25,
  job_positions: { name: 'Sudor', work_zone: 'Atelier' },
  client_workplaces: { id: 'b1b1b1b1-0000-4000-8000-000000000001', name: 'Atelier' },
  training_status: trainingStatus,
};

const ssmRecord = {
  id: ssmRecordId,
  occupation: 'Sudor',
  admitted_on: '2026-01-06',
  admitted_by_name: 'Ion POP',
  admitted_by_job_title: 'Șef atelier',
  trainings: {
    domain: 'ssm',
    phase: 'workplace',
    held_on: '2026-01-06',
    duration_minutes: 120,
    material: 'I.P.S.S.M. Art. 1 - 60',
    trainer_name: 'Ion POP',
    trainer_job_title: 'Șef atelier',
    verifier_name: null,
    verifier_job_title: null,
    supplementary_reason: null,
    source: 'app',
    created_at: '2026-01-06T10:00:00+00:00',
  },
  signature_requests: [],
  training_signatures: [
    {
      slot: 'trainee',
      method: 'electronic',
      signed_at: '2026-01-06T10:15:00Z',
      signer_name: 'Popescu Ion',
      signer_job_title: 'Sudor',
      signer_account_id: testUser.id,
      voided_at: null,
    },
  ],
};

const paperRecord = {
  id: suRecord1Id,
  occupation: 'Sudor',
  admitted_on: null,
  admitted_by_name: null,
  admitted_by_job_title: null,
  trainings: {
    domain: 'su',
    phase: 'periodic',
    held_on: '2026-02-10',
    duration_minutes: 60,
    material: 'Prevenirea incendiilor',
    trainer_name: 'Elena Vasile',
    trainer_job_title: 'Cadru tehnic PSI',
    verifier_name: null,
    verifier_job_title: null,
    supplementary_reason: null,
    source: 'paper',
    created_at: '2026-02-10T09:00:00+00:00',
  },
  signature_requests: [],
  training_signatures: [],
};

const makeSheet = (
  id: string,
  domain: 'ssm' | 'su',
  sequence: number,
  storagePath: string,
  overrides: Record<string, unknown> = {}
) => ({
  id,
  organization_id: organizationId,
  client_id: clientId,
  employee_id: employeeId,
  domain,
  sequence,
  storage_path: storagePath,
  digest: 'deadbeef',
  version: 1,
  row_capacity: 20,
  rows_used: 1,
  certified_at: '2026-01-06T10:15:00Z',
  created_at: '2026-01-06T10:00:00Z',
  form_version: 1,
  ...overrides,
});

const makeAgreement = (overrides: Record<string, unknown> = {}) => ({
  organization_id: organizationId,
  client_id: clientId,
  employee_id: employeeId,
  state: 'signed_electronically',
  text_version: 2,
  generated_at: '2026-01-01T08:00:00Z',
  signed_at: '2026-01-02T09:00:00Z',
  client_file_id: null,
  storage_path: 'agreements/emp.pdf',
  employee_signed_at: '2026-01-01T09:00:00Z',
  employer_signed_at: '2026-01-02T09:00:00Z',
  withdrawal_requested_on: null,
  withdrawal_file_id: null,
  withdrawn_at: null,
  employee_signing_agreement_renewals: null,
  ...overrides,
});

const makeTestSheet = (overrides: Record<string, unknown> = {}) => ({
  id: testSheetId,
  organization_id: organizationId,
  client_id: clientId,
  employee_id: employeeId,
  test_result_id: testResultId,
  storage_path: 'tests/hiring-ssm.pdf',
  test_results: {
    domain: 'ssm' as const,
    test: 'hiring' as const,
    taken_on: '2026-01-06',
    source: 'portal' as const,
  },
  ...overrides,
});

const electronicTrainingSig = (recordId: string, overrides: Record<string, unknown> = {}) => ({
  training_record_id: recordId,
  slot: 'trainee',
  method: 'electronic',
  signer_account_id: testUser.id,
  signer_name: 'Popescu Ion',
  channel: 'sms',
  address: '+40 722 111 222',
  code_sent_at: '2026-01-06T10:14:00Z',
  code_verified_at: '2026-01-06T10:14:55Z',
  signed_at: '2026-01-06T10:15:00Z',
  digest_before: 'aaa',
  digest_after: 'bbb',
  certificate_serial: 'CERT-EMP-1',
  client_ip: '198.51.100.10',
  user_agent: 'Mozilla/5.0 EmployeeBrowser',
  signing_session_id: 'sess-emp-1',
  voided_at: null,
  void_reason: null,
  ...overrides,
});

const electronicTestSig = (sheetId: string, overrides: Record<string, unknown> = {}) => ({
  test_sheet_id: sheetId,
  slot: 'trainee',
  method: 'electronic',
  signer_account_id: testUser.id,
  signer_name: 'Popescu Ion',
  channel: 'sms',
  address: '+40 722 111 222',
  code_sent_at: '2026-01-06T11:00:00Z',
  code_verified_at: '2026-01-06T11:01:00Z',
  signed_at: '2026-01-06T11:02:00Z',
  digest_before: 'ts-1',
  digest_after: 'ts-2',
  certificate_serial: 'CERT-EMP-TS',
  client_ip: '198.51.100.10',
  user_agent: 'Mozilla/5.0 EmployeeBrowser',
  signing_session_id: 'sess-ts-1',
  ...overrides,
});

const revision = (id: string, issuedAt: string, path: string, status = 'issued') => ({
  id,
  status,
  pdf_path: path,
  issued_at: issuedAt,
  document_signed_copies: null,
});

const approvedCommissionCase = (overrides: Record<string, unknown> = {}) => ({
  id: accidentCaseId,
  occurred_at: '2026-11-20T08:00:00Z',
  suggested_route: 'commission',
  route_override: null,
  itm_approval_received_on: '2026-12-02',
  itm_followup_at: null,
  mine: [{ id: victimId, consequence: 'temporary_incapacity', registering_employer_name: null }],
  victims: [{ id: victimId }],
  route_files: [],
  work_accident_sendings: [
    {
      step: 'fiam',
      victim_id: victimId,
      answer: 'approved',
      created_at: '2026-12-04T10:00:00Z',
      work_accident_sending_documents: [{ revision_id: fiamRevisionId }],
    },
  ],
  client_documents: [
    {
      type_key: 'work_accident_fiam',
      work_accident_victim_id: victimId,
      document_revisions: [revision(fiamRevisionId, '2026-12-03T09:00:00Z', 'docs/fiam.pdf')],
    },
    {
      type_key: 'accident_investigation_report',
      work_accident_victim_id: null,
      document_revisions: [revision(reportRevisionId, '2026-12-01T09:00:00Z', 'docs/report.pdf')],
    },
  ],
  ...overrides,
});

const filedStatement = {
  id: statementId,
  signed_pdf_path: 'statements/mine.pdf',
  typed_copy_path: null,
  work_accident_cases: {
    id: accidentCaseId,
    occurred_at: '2026-11-20T08:00:00Z',
    deleting_at: null,
  },
};

function streamedBytes(sizeBytes: number): Response {
  const chunkSize = 1024 * 1024;
  const chunk = new Uint8Array(chunkSize);
  let remaining = sizeBytes;
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (remaining <= 0) {
        controller.close();
        return;
      }
      const next = Math.min(chunkSize, remaining);
      controller.enqueue(next === chunkSize ? chunk : chunk.subarray(0, next));
      remaining -= next;
    },
  });
  return new Response(body, { status: 200 });
}

function setupUpstream(
  options: {
    participations?: unknown[];
    employee?: Record<string, unknown>;
    records?: unknown[];
    ssmSheets?: unknown[];
    suSheets?: unknown[];
    sheetRows?: unknown[];
    trainingSignatures?: unknown[];
    agreement?: unknown;
    agreementSignatures?: unknown[];
    dutiesScan?: { client_file_id: string | null } | null;
    testSheets?: unknown[];
    testSheetSignatures?: unknown[];
    clientFiles?: unknown[];
    accidentCases?: unknown[];
    accidentStatements?: unknown[];
    storageObjects?: Record<string, Uint8Array>;
    overrides?: UpstreamRoutes;
  } = {}
) {
  const storageObjects = options.storageObjects ?? {};
  mockUpstream({
    '/rest/v1/rpc/accept_participant_invitations': () => 0,
    '/rest/v1/rpc/current_participations': () => options.participations ?? [employeeParticipation],
    '/rest/v1/employees': () => options.employee ?? employeeRow,
    '/rest/v1/organizations': () => ({ name: 'Protect SSM', phone: '0722 111 222' }),
    '/rest/v1/training_records': () => options.records ?? [],
    '/rest/v1/signed_sheets': ({ url }: UpstreamCall) => {
      const domain = url.searchParams.get('domain');
      if (domain === 'eq.ssm') return options.ssmSheets ?? [];
      if (domain === 'eq.su') return options.suSheets ?? [];
      return [];
    },
    '/rest/v1/signed_sheet_rows': () => options.sheetRows ?? [],
    '/rest/v1/training_signatures': () => options.trainingSignatures ?? [],
    '/rest/v1/employee_signing_agreements': () => options.agreement ?? null,
    '/rest/v1/agreement_signatures': () => options.agreementSignatures ?? [],
    '/rest/v1/employee_duty_acknowledgements': () => options.dutiesScan ?? null,
    '/rest/v1/test_sheets': () => options.testSheets ?? [],
    '/rest/v1/test_sheet_signatures': () => options.testSheetSignatures ?? [],
    '/rest/v1/client_files': () => options.clientFiles ?? [],
    '/rest/v1/work_accident_cases': () => options.accidentCases ?? [],
    '/rest/v1/work_accident_statements': () => options.accidentStatements ?? [],
    '/storage/v1/object/sign/*': ({ url }: UpstreamCall) => {
      const prefix = '/storage/v1/object/sign/';
      const objectPath = url.pathname.slice(prefix.length);
      return Response.json({ signedURL: `/object/signed/${objectPath}?token=t` });
    },
    '/storage/v1/object/signed/*': ({ url }: UpstreamCall) => {
      const prefix = '/storage/v1/object/signed/';
      const objectPath = decodeURIComponent(url.pathname.slice(prefix.length));
      const bytes = storageObjects[objectPath];
      if (!bytes) return new Response('Not found', { status: 404 });
      return new Response(new Uint8Array(bytes), { status: 200 });
    },
    ...options.overrides,
  });
}

stubFetch();

beforeEach(() => {
  mergePdfs.mockReset();
  stampPages.mockReset();
  mergePdfs.mockResolvedValue(encode('%PDF-1.7 merged').buffer);
  stampPages.mockResolvedValue(encode('%PDF-1.7 stamped-copy').buffer);
});

describe('GET /portal/participants/:participantId/archive', () => {
  it('builds a zip with signed sheets, stamped reading copy, addendum, duties scan, test sheets, accident docs and Datele mele.txt and scopes every query', async () => {
    setupUpstream({
      records: [ssmRecord, paperRecord],
      ssmSheets: [makeSheet(ssmSheetId, 'ssm', 1, 'sheets/ssm-1.pdf')],
      suSheets: [
        makeSheet(suSheet1Id, 'su', 1, 'sheets/su-1.pdf'),
        makeSheet(suSheet2Id, 'su', 2, 'sheets/su-2.pdf'),
      ],
      sheetRows: [
        { signed_sheet_id: ssmSheetId, training_record_id: ssmRecordId },
        { signed_sheet_id: suSheet1Id, training_record_id: suRecord1Id },
        { signed_sheet_id: suSheet2Id, training_record_id: suRecord2Id },
      ],
      trainingSignatures: [
        electronicTrainingSig(ssmRecordId),
        electronicTrainingSig(ssmRecordId, {
          slot: 'trainer',
          signer_account_id: otherAccountId,
          signer_name: 'Ion POP',
          channel: 'email',
          address: 'trainer@example.ro',
          signed_at: '2026-01-06T10:21:00Z',
          certificate_serial: 'CERT-TRN-2',
          client_ip: '203.0.113.55',
          user_agent: 'Mozilla/5.0 TrainerBrowser',
          signing_session_id: 'sess-trn-2',
        }),
        electronicTrainingSig(suRecord1Id),
        electronicTrainingSig(suRecord2Id),
      ],
      agreement: makeAgreement(),
      agreementSignatures: [
        {
          party: 'employee',
          text_version: 2,
          signer_account_id: testUser.id,
          signer_name: 'Popescu Ion',
          channel: 'sms',
          address: '+40 722 111 222',
          code_sent_at: '2026-01-01T08:58:00Z',
          code_verified_at: '2026-01-01T08:59:00Z',
          signed_at: '2026-01-01T09:00:00Z',
          digest_before: 'ag-1',
          digest_after: 'ag-2',
          certificate_serial: 'CERT-EMP-AG',
          client_ip: '198.51.100.10',
          user_agent: 'Mozilla/5.0 EmployeeBrowser',
          signing_session_id: 'sess-ag-1',
        },
        {
          party: 'employer',
          text_version: 2,
          signer_account_id: otherAccountId,
          signer_name: 'Director Firma',
          channel: 'email',
          address: 'director@client.ro',
          code_sent_at: '2026-01-02T08:58:00Z',
          code_verified_at: '2026-01-02T08:59:00Z',
          signed_at: '2026-01-02T09:00:00Z',
          digest_before: 'ag-2',
          digest_after: 'ag-3',
          certificate_serial: 'CERT-DIR-AG',
          client_ip: '203.0.113.99',
          user_agent: 'Mozilla/5.0 EmployerBrowser',
          signing_session_id: 'sess-ag-2',
        },
      ],
      dutiesScan: { client_file_id: dutiesScanFileId },
      clientFiles: [
        {
          id: dutiesScanFileId,
          storage_path: 'scans/duties.pdf',
          original_file_name: 'Atributii SSM semnate.PDF',
        },
      ],
      testSheets: [makeTestSheet()],
      testSheetSignatures: [
        electronicTestSig(testSheetId),
        electronicTestSig(testSheetId, {
          slot: 'examiner',
          signer_account_id: otherAccountId,
          signer_name: 'Specialist SSM',
          channel: 'email',
          address: 'specialist@ssm.ro',
          signed_at: '2026-01-06T12:02:00Z',
          certificate_serial: 'CERT-EX-TS',
          client_ip: '203.0.113.77',
          user_agent: 'Mozilla/5.0 ExaminerBrowser',
          signing_session_id: 'sess-ts-2',
        }),
      ],
      accidentCases: [approvedCommissionCase()],
      accidentStatements: [filedStatement],
      storageObjects: {
        'documents/sheets/ssm-1.pdf': encode('%PDF-ssm-1'),
        'documents/sheets/su-1.pdf': encode('%PDF-su-1'),
        'documents/sheets/su-2.pdf': encode('%PDF-su-2'),
        'documents/agreements/emp.pdf': encode('%PDF-agreement'),
        'client-files/scans/duties.pdf': encode('%PDF-duties-scan'),
        'documents/tests/hiring-ssm.pdf': encode('%PDF-test-ssm'),
        'work-accident-statements/statements/mine.pdf': encode('%PDF-statement'),
        'documents/docs/fiam.pdf': encode('%PDF-fiam'),
        'documents/docs/report.pdf': encode('%PDF-report'),
      },
    });

    const response = await apiRequest(archivePath, {}, buildEnv());
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('application/zip');
    expect(response.headers.get('content-disposition')).toContain(
      'filename="Popescu Ion - documente.zip"'
    );

    const files = unzipSync(new Uint8Array(await response.arrayBuffer()));
    expect(Object.keys(files).sort()).toEqual([
      'Accident de muncă/Declarația ta - evenimentul din 20.11.2026.pdf',
      'Accident de muncă/FIAM - evenimentul din 20.11.2026.pdf',
      'Accident de muncă/Procesul-verbal de cercetare - evenimentul din 20.11.2026.pdf',
      'Act adițional semnare electronică - dovezi semnături.csv',
      'Act adițional semnare electronică.pdf',
      'Datele mele.txt',
      'Fișa atribuții SSM.pdf',
      'Instruiri SSM/Dovezi semnături SSM.csv',
      'Instruiri SSM/Fișa SSM.pdf',
      'Instruiri SU/Dovezi semnături SU.csv',
      'Instruiri SU/Fișa SU - 1.pdf',
      'Instruiri SU/Fișa SU - 2.pdf',
      'Instruiri SU/Fișa SU - copie de citire.pdf',
      'Teste/Testul la angajare SSM - 06.01.2026 - dovezi semnături.csv',
      'Teste/Testul la angajare SSM - 06.01.2026.pdf',
    ]);

    expect(decode(files['Instruiri SU/Fișa SU - copie de citire.pdf']!)).toBe(
      '%PDF-1.7 stamped-copy'
    );
    expect(mergePdfs).toHaveBeenCalledTimes(1);
    expect(stampPages).toHaveBeenCalledTimes(1);

    const myData = decode(files['Datele mele.txt']!);
    expect(myData).toContain('Nume și prenume: Popescu Ion');
    expect(myData).toContain('Post de lucru: Sudor');
    expect(myData).toContain('Grupa sanguină: A(II), Rh pozitiv');
    expect(myData).toContain('Adresa unde locuiești: Str. Florilor 3, Dumbrăvița');
    expect(myData).toContain('Durata: 25 de minute');
    expect(myData).toContain('I.P.S.S.M. Art. 1 - 60');
    expect(myData).toContain('Transcrisă de pe fișă. Semnată pe hârtie.');
    expect(myData).not.toContain('Lipsesc din arhivă');

    const paramsOf = (path: string) =>
      callsTo(path).map((call) => Object.fromEntries(call.url.searchParams));

    for (const params of paramsOf('/rest/v1/employees')) {
      expect(params).toMatchObject({
        id: `eq.${employeeId}`,
        client_id: `eq.${clientId}`,
        organization_id: `eq.${organizationId}`,
      });
    }
    expect(paramsOf('/rest/v1/training_records')[0]).toMatchObject({
      employee_id: `eq.${employeeId}`,
      client_id: `eq.${clientId}`,
      organization_id: `eq.${organizationId}`,
    });
    for (const params of paramsOf('/rest/v1/signed_sheets')) {
      expect(params).toMatchObject({
        employee_id: `eq.${employeeId}`,
        client_id: `eq.${clientId}`,
        organization_id: `eq.${organizationId}`,
      });
    }
    expect(paramsOf('/rest/v1/signed_sheet_rows')[0]).toMatchObject({
      client_id: `eq.${clientId}`,
    });
    expect(paramsOf('/rest/v1/training_signatures')[0]).toMatchObject({
      client_id: `eq.${clientId}`,
      organization_id: `eq.${organizationId}`,
    });
    expect(paramsOf('/rest/v1/employee_signing_agreements')[0]).toMatchObject({
      employee_id: `eq.${employeeId}`,
      client_id: `eq.${clientId}`,
      organization_id: `eq.${organizationId}`,
    });
    expect(paramsOf('/rest/v1/agreement_signatures')[0]).toMatchObject({
      employee_id: `eq.${employeeId}`,
      client_id: `eq.${clientId}`,
      organization_id: `eq.${organizationId}`,
    });
    expect(paramsOf('/rest/v1/employee_duty_acknowledgements')[0]).toMatchObject({
      employee_id: `eq.${employeeId}`,
      client_id: `eq.${clientId}`,
      organization_id: `eq.${organizationId}`,
    });
    expect(paramsOf('/rest/v1/test_sheets')[0]).toMatchObject({
      employee_id: `eq.${employeeId}`,
      client_id: `eq.${clientId}`,
      organization_id: `eq.${organizationId}`,
    });
    expect(paramsOf('/rest/v1/test_sheet_signatures')[0]).toMatchObject({
      client_id: `eq.${clientId}`,
      organization_id: `eq.${organizationId}`,
    });
    expect(paramsOf('/rest/v1/client_files')[0]).toMatchObject({
      client_id: `eq.${clientId}`,
      organization_id: `eq.${organizationId}`,
    });
    expect(paramsOf('/rest/v1/work_accident_statements')[0]).toMatchObject({
      employee_id: `eq.${employeeId}`,
      client_id: `eq.${clientId}`,
      organization_id: `eq.${organizationId}`,
    });
    expect(paramsOf('/rest/v1/work_accident_cases')[0]).toMatchObject({
      'mine.employee_id': `eq.${employeeId}`,
      client_id: `eq.${clientId}`,
      organization_id: `eq.${organizationId}`,
    });
  });

  it('never includes a sheet, test sheet or agreement belonging to another employee or client', async () => {
    setupUpstream({
      ssmSheets: [
        makeSheet(ssmSheetId, 'ssm', 1, 'sheets/other-employee.pdf', {
          employee_id: otherEmployeeId,
        }),
      ],
      suSheets: [
        makeSheet(suSheet1Id, 'su', 1, 'sheets/other-client.pdf', {
          client_id: otherClientId,
        }),
      ],
      sheetRows: [
        { signed_sheet_id: ssmSheetId, training_record_id: ssmRecordId },
        { signed_sheet_id: suSheet1Id, training_record_id: suRecord1Id },
      ],
      trainingSignatures: [electronicTrainingSig(ssmRecordId), electronicTrainingSig(suRecord1Id)],
      testSheets: [
        makeTestSheet({ employee_id: otherEmployeeId, storage_path: 'tests/other-emp.pdf' }),
        makeTestSheet({
          id: 't1t1t1t1-0000-4000-8000-000000000009',
          client_id: otherClientId,
          storage_path: 'tests/other-client.pdf',
        }),
      ],
      testSheetSignatures: [
        electronicTestSig(testSheetId),
        electronicTestSig('t1t1t1t1-0000-4000-8000-000000000009'),
      ],
      agreement: makeAgreement({
        employee_id: otherEmployeeId,
        storage_path: 'agreements/other.pdf',
      }),
      storageObjects: {
        'documents/sheets/other-employee.pdf': encode('%PDF-other-emp'),
        'documents/sheets/other-client.pdf': encode('%PDF-other-client'),
        'documents/tests/other-emp.pdf': encode('%PDF-other-test-emp'),
        'documents/tests/other-client.pdf': encode('%PDF-other-test-client'),
        'documents/agreements/other.pdf': encode('%PDF-other-agreement'),
      },
    });

    const response = await apiRequest(archivePath, {}, buildEnv({ PDF_CONVERSION: undefined }));
    expect(response.status).toBe(200);
    const files = unzipSync(new Uint8Array(await response.arrayBuffer()));
    expect(Object.keys(files)).toEqual(['Datele mele.txt']);
    expect(callsTo('/storage/v1/object/sign/*')).toHaveLength(0);
  });

  it('redacts other signers (including void_reason while keeping voided_at) in evidence CSVs and escapes CSV formulas', async () => {
    setupUpstream({
      records: [ssmRecord],
      ssmSheets: [makeSheet(ssmSheetId, 'ssm', 1, 'sheets/ssm-1.pdf')],
      sheetRows: [{ signed_sheet_id: ssmSheetId, training_record_id: ssmRecordId }],
      trainingSignatures: [
        electronicTrainingSig(ssmRecordId, {
          signer_name: 'Popescu; "Ion"',
          user_agent: 'EmployeeAgent/1.0',
        }),
        electronicTrainingSig(ssmRecordId, {
          signed_at: '2026-01-05T09:00:00Z',
          voided_at: '2026-01-05T09:30:00Z',
          void_reason: 'Dată greșită pe propriul rând',
          user_agent: 'EmployeeAgent/1.0',
        }),
        electronicTrainingSig(ssmRecordId, {
          slot: 'trainer',
          signer_account_id: otherAccountId,
          signer_name: '=HYPERLINK("http://evil")',
          channel: 'email',
          address: 'secret-trainer@example.ro',
          signed_at: '2026-01-06T10:21:00Z',
          certificate_serial: 'CERT-TRN-2',
          client_ip: '203.0.113.55',
          user_agent: 'TrainerBrowser/9.0',
          signing_session_id: 'sess-trn-2',
          voided_at: '2026-01-06T10:25:00Z',
          void_reason: 'Înlocuit de colegul Radu Popa',
        }),
      ],
      agreement: makeAgreement(),
      agreementSignatures: [
        {
          party: 'employee',
          text_version: 2,
          signer_account_id: testUser.id,
          signer_name: 'Popescu Ion',
          channel: 'email',
          address: 'emp@example.ro',
          code_sent_at: '2026-01-01T08:58:00Z',
          code_verified_at: '2026-01-01T08:59:00Z',
          signed_at: '2026-01-01T09:00:00Z',
          digest_before: 'ag-1',
          digest_after: 'ag-2',
          certificate_serial: 'CERT-EMP-AG',
          client_ip: '198.51.100.10',
          user_agent: 'EmployeeAgent/1.0',
          signing_session_id: 'sess-ag-1',
        },
        {
          party: 'employer',
          text_version: 2,
          signer_account_id: otherAccountId,
          signer_name: 'Director Firma',
          channel: 'email',
          address: 'secret-director@client.ro',
          code_sent_at: '2026-01-02T08:58:00Z',
          code_verified_at: '2026-01-02T08:59:00Z',
          signed_at: '2026-01-02T09:00:00Z',
          digest_before: 'ag-2',
          digest_after: 'ag-3',
          certificate_serial: 'CERT-DIR-AG',
          client_ip: '203.0.113.99',
          user_agent: 'EmployerBrowser/9.0',
          signing_session_id: 'sess-ag-2',
        },
      ],
      testSheets: [makeTestSheet()],
      testSheetSignatures: [
        electronicTestSig(testSheetId, { user_agent: 'EmployeeAgent/1.0' }),
        electronicTestSig(testSheetId, {
          slot: 'examiner',
          signer_account_id: otherAccountId,
          signer_name: 'Specialist SSM',
          channel: 'email',
          address: 'secret-examiner@ssm.ro',
          signed_at: '2026-01-06T12:02:00Z',
          certificate_serial: 'CERT-EX-TS',
          client_ip: '203.0.113.77',
          user_agent: 'ExaminerBrowser/9.0',
          signing_session_id: 'sess-ts-2',
        }),
      ],
      storageObjects: {
        'documents/sheets/ssm-1.pdf': encode('%PDF-ssm-1'),
        'documents/agreements/emp.pdf': encode('%PDF-agreement'),
        'documents/tests/hiring-ssm.pdf': encode('%PDF-test-ssm'),
      },
    });

    const response = await apiRequest(archivePath, {}, buildEnv());
    expect(response.status).toBe(200);
    const files = unzipSync(new Uint8Array(await response.arrayBuffer()));

    const trainingCsv = decode(files['Instruiri SSM/Dovezi semnături SSM.csv']!);
    expect(trainingCsv.startsWith('\uFEFF')).toBe(true);
    const trainingLines = trainingCsv.slice(1).trimEnd().split('\r\n');
    expect(trainingLines).toHaveLength(4);
    expect(trainingLines[1]).toContain('"Popescu; ""Ion"""');
    expect(trainingLines[1]).toContain(';+40 722 111 222;');
    expect(trainingLines[1]).toContain('198.51.100.10');
    expect(trainingLines[1]).toContain('EmployeeAgent/1.0');
    expect(trainingLines[2]).toContain(';2026-01-05T09:30:00Z;Dată greșită pe propriul rând;');
    expect(trainingLines[3]).toContain('"\'=HYPERLINK(""http://evil"")"');
    expect(trainingLines[3]).toContain(';2026-01-06T10:21:00Z;2026-01-06T10:25:00Z;;;;;;;;;;;');
    expect(trainingLines[3]).not.toContain('Radu Popa');
    expect(trainingLines[3]).not.toContain('secret-trainer@example.ro');
    expect(trainingLines[3]).not.toContain('203.0.113.55');
    expect(trainingLines[3]).not.toContain('TrainerBrowser');
    expect(trainingLines[3]).not.toContain('CERT-TRN-2');

    const agreementCsv = decode(files['Act adițional semnare electronică - dovezi semnături.csv']!);
    expect(agreementCsv.startsWith('\uFEFF')).toBe(true);
    expect(agreementCsv).toContain('emp@example.ro');
    expect(agreementCsv).toContain('198.51.100.10');
    expect(agreementCsv).toContain('Director Firma;2026-01-02T09:00:00Z;;;;;;;;;;');
    expect(agreementCsv).not.toContain('secret-director@client.ro');
    expect(agreementCsv).not.toContain('203.0.113.99');
    expect(agreementCsv).not.toContain('EmployerBrowser');

    const testCsv = decode(
      files['Teste/Testul la angajare SSM - 06.01.2026 - dovezi semnături.csv']!
    );
    expect(testCsv.startsWith('\uFEFF')).toBe(true);
    expect(testCsv).toContain('+40 722 111 222');
    expect(testCsv).toContain('Specialist SSM;2026-01-06T12:02:00Z;;;;;;;;;;');
    expect(testCsv).not.toContain('secret-examiner@ssm.ro');
    expect(testCsv).not.toContain('203.0.113.77');
    expect(testCsv).not.toContain('ExaminerBrowser');
  });

  it('includes paper-signed addendum scan and keeps unsigned, voided-only, paper-only sheets and test sheets out', async () => {
    const voidedSheetId = 's1s1s1s1-0000-4000-8000-000000000011';
    const paperSheetId = 's1s1s1s1-0000-4000-8000-000000000012';
    const unsignedTestId = 't1t1t1t1-0000-4000-8000-000000000011';
    const paperOnlyTestId = 't1t1t1t1-0000-4000-8000-000000000012';
    setupUpstream({
      records: [paperRecord],
      ssmSheets: [
        makeSheet(voidedSheetId, 'ssm', 1, 'sheets/voided-only.pdf'),
        makeSheet(paperSheetId, 'ssm', 2, 'sheets/paper-only.pdf'),
      ],
      suSheets: [makeSheet(suSheet1Id, 'su', 1, 'sheets/unsigned.pdf')],
      sheetRows: [
        { signed_sheet_id: voidedSheetId, training_record_id: ssmRecordId },
        { signed_sheet_id: paperSheetId, training_record_id: suRecord1Id },
      ],
      trainingSignatures: [
        electronicTrainingSig(ssmRecordId, { voided_at: '2026-01-07T08:00:00Z' }),
        electronicTrainingSig(suRecord1Id, { method: 'paper', signer_account_id: null }),
      ],
      agreement: makeAgreement({
        state: 'signed_on_paper',
        text_version: 1,
        client_file_id: agreementScanFileId,
        storage_path: null,
        employee_signed_at: null,
        employer_signed_at: null,
      }),
      clientFiles: [
        {
          id: agreementScanFileId,
          storage_path: 'scans/agreement.jpg',
          original_file_name: 'Acord semnat.JPG',
        },
      ],
      testSheets: [
        makeTestSheet({ id: unsignedTestId, storage_path: 'tests/unsigned.pdf' }),
        makeTestSheet({ id: paperOnlyTestId, storage_path: 'tests/paper-signed.pdf' }),
        makeTestSheet({
          id: testSheetId,
          storage_path: 'tests/paper-source.pdf',
          test_results: {
            domain: 'ssm',
            test: 'hiring',
            taken_on: '2026-01-06',
            source: 'paper',
          },
        }),
      ],
      testSheetSignatures: [
        electronicTestSig(paperOnlyTestId, { method: 'paper', signer_account_id: null }),
      ],
      storageObjects: {
        'client-files/scans/agreement.jpg': encode('JPEG-AGREEMENT'),
      },
    });

    const response = await apiRequest(archivePath, {}, buildEnv({ PDF_CONVERSION: undefined }));
    expect(response.status).toBe(200);
    const files = unzipSync(new Uint8Array(await response.arrayBuffer()));
    expect(Object.keys(files).sort()).toEqual([
      'Act adițional semnare electronică.jpg',
      'Datele mele.txt',
    ]);
    expect(decode(files['Act adițional semnare electronică.jpg']!)).toBe('JPEG-AGREEMENT');
    expect(decode(files['Datele mele.txt']!)).toContain('Prevenirea incendiilor');
  });

  it('leaves out client_file_id on an in_contract agreement, omits unsigned drafts, and applies accident sole-victim and ITM approval rules', async () => {
    setupUpstream({
      agreement: makeAgreement({
        state: 'in_contract',
        text_version: 2,
        signed_at: null,
        client_file_id: agreementScanFileId,
        storage_path: null,
        employee_signed_at: null,
        employer_signed_at: null,
      }),
      clientFiles: [
        {
          id: agreementScanFileId,
          storage_path: 'scans/employment-contract.pdf',
          original_file_name: 'CIM.pdf',
        },
      ],
      accidentCases: [
        approvedCommissionCase({
          victims: [{ id: victimId }, { id: 'v2v2v2v2-0000-4000-8000-000000000002' }],
        }),
        approvedCommissionCase({
          id: 'a2a2a2a2-0000-4000-8000-000000000002',
          occurred_at: '2026-12-01T08:00:00Z',
          itm_approval_received_on: null,
          work_accident_sendings: [],
        }),
      ],
      accidentStatements: [filedStatement],
      storageObjects: {
        'work-accident-statements/statements/mine.pdf': encode('%PDF-statement'),
        'documents/docs/fiam.pdf': encode('%PDF-fiam'),
        'client-files/scans/employment-contract.pdf': encode('%PDF-cim'),
      },
    });

    const response = await apiRequest(archivePath, {}, buildEnv({ PDF_CONVERSION: undefined }));
    expect(response.status).toBe(200);
    const files = unzipSync(new Uint8Array(await response.arrayBuffer()));
    expect(Object.keys(files).sort()).toEqual([
      'Accident de muncă/Declarația ta - evenimentul din 20.11.2026.pdf',
      'Accident de muncă/FIAM - evenimentul din 20.11.2026.pdf',
      'Datele mele.txt',
    ]);
  });

  it('omits a withdrawn agreement with an unsigned storage_path or an in_contract scan, while keeping an electronically signed withdrawn agreement', async () => {
    setupUpstream({
      agreement: makeAgreement({
        state: 'withdrawn',
        storage_path: 'agreements/unsigned-generated.pdf',
        employee_signed_at: null,
        employer_signed_at: null,
        signed_at: null,
      }),
      storageObjects: {
        'documents/agreements/unsigned-generated.pdf': encode('%PDF-unsigned'),
      },
    });

    const unsignedWithdrawn = await apiRequest(
      archivePath,
      {},
      buildEnv({ PDF_CONVERSION: undefined })
    );
    expect(unsignedWithdrawn.status).toBe(200);
    expect(Object.keys(unzipSync(new Uint8Array(await unsignedWithdrawn.arrayBuffer())))).toEqual([
      'Datele mele.txt',
    ]);
    expect(callsTo('/storage/v1/object/sign/*')).toHaveLength(0);

    setupUpstream({
      agreement: makeAgreement({
        state: 'withdrawn',
        storage_path: null,
        client_file_id: agreementScanFileId,
        employee_signed_at: null,
        employer_signed_at: null,
        signed_at: null,
      }),
      clientFiles: [
        {
          id: agreementScanFileId,
          storage_path: 'scans/employment-contract.pdf',
          original_file_name: 'CIM.pdf',
        },
      ],
      storageObjects: {
        'client-files/scans/employment-contract.pdf': encode('%PDF-cim'),
      },
    });

    const scanWithdrawn = await apiRequest(
      archivePath,
      {},
      buildEnv({ PDF_CONVERSION: undefined })
    );
    expect(scanWithdrawn.status).toBe(200);
    expect(Object.keys(unzipSync(new Uint8Array(await scanWithdrawn.arrayBuffer())))).toEqual([
      'Datele mele.txt',
    ]);
    expect(callsTo('/storage/v1/object/sign/*')).toHaveLength(0);

    setupUpstream({
      agreement: makeAgreement({
        state: 'withdrawn',
        storage_path: 'agreements/signed-before-withdrawal.pdf',
        employee_signed_at: '2026-01-01T09:00:00Z',
      }),
      storageObjects: {
        'documents/agreements/signed-before-withdrawal.pdf': encode('%PDF-signed-then-withdrawn'),
      },
    });

    const signedWithdrawn = await apiRequest(
      archivePath,
      {},
      buildEnv({ PDF_CONVERSION: undefined })
    );
    expect(signedWithdrawn.status).toBe(200);
    expect(
      Object.keys(unzipSync(new Uint8Array(await signedWithdrawn.arrayBuffer()))).sort()
    ).toEqual(['Act adițional semnare electronică.pdf', 'Datele mele.txt']);
  });

  it('answers 503 pdf_unavailable before reading other files when the stamped reading copy fails or the PDF Worker is absent', async () => {
    setupUpstream({
      suSheets: [
        makeSheet(suSheet1Id, 'su', 1, 'sheets/su-1.pdf'),
        makeSheet(suSheet2Id, 'su', 2, 'sheets/su-2.pdf'),
      ],
      sheetRows: [
        { signed_sheet_id: suSheet1Id, training_record_id: suRecord1Id },
        { signed_sheet_id: suSheet2Id, training_record_id: suRecord2Id },
      ],
      trainingSignatures: [electronicTrainingSig(suRecord1Id), electronicTrainingSig(suRecord2Id)],
      agreement: makeAgreement(),
      testSheets: [makeTestSheet()],
      testSheetSignatures: [electronicTestSig(testSheetId)],
      storageObjects: {
        'documents/sheets/su-1.pdf': encode('%PDF-su-1'),
        'documents/sheets/su-2.pdf': encode('%PDF-su-2'),
        'documents/agreements/emp.pdf': encode('%PDF-agreement'),
        'documents/tests/hiring-ssm.pdf': encode('%PDF-test'),
      },
    });

    const absent = await apiRequest(archivePath, {}, buildEnv({ PDF_CONVERSION: undefined }));
    expect(absent.status).toBe(503);
    expect(apiErrorResponseSchema.parse(await absent.json()).reason).toBe('pdf_unavailable');
    expect(callsTo('/storage/v1/object/sign/*')).toHaveLength(0);

    mergePdfs.mockRejectedValueOnce(new Error('pdf worker down'));
    const failed = await apiRequest(archivePath, {}, buildEnv());
    expect(failed.status).toBe(503);
    expect(apiErrorResponseSchema.parse(await failed.json()).reason).toBe('pdf_unavailable');
    const signedPaths = callsTo('/storage/v1/object/sign/*').map((call) => call.url.pathname);
    expect(signedPaths.every((path) => path.includes('sheets/su-'))).toBe(true);
  });

  it('skips vanished storage objects and missing file rows and lists them in Datele mele.txt', async () => {
    setupUpstream({
      ssmSheets: [makeSheet(ssmSheetId, 'ssm', 1, 'sheets/ssm-1.pdf')],
      sheetRows: [{ signed_sheet_id: ssmSheetId, training_record_id: ssmRecordId }],
      trainingSignatures: [electronicTrainingSig(ssmRecordId)],
      dutiesScan: { client_file_id: dutiesScanFileId },
      clientFiles: [],
      testSheets: [makeTestSheet({ storage_path: 'tests/vanished.pdf' })],
      testSheetSignatures: [electronicTestSig(testSheetId)],
      storageObjects: {
        'documents/sheets/ssm-1.pdf': encode('%PDF-ssm-1'),
      },
    });

    const response = await apiRequest(archivePath, {}, buildEnv({ PDF_CONVERSION: undefined }));
    expect(response.status).toBe(200);
    const files = unzipSync(new Uint8Array(await response.arrayBuffer()));
    expect(Object.keys(files).sort()).toEqual([
      'Datele mele.txt',
      'Instruiri SSM/Dovezi semnături SSM.csv',
      'Instruiri SSM/Fișa SSM.pdf',
      'Teste/Testul la angajare SSM - 06.01.2026 - dovezi semnături.csv',
    ]);
    const myData = decode(files['Datele mele.txt']!);
    expect(myData).toContain(
      'Lipsesc din arhivă: Fișa atribuții SSM, Teste/Testul la angajare SSM - 06.01.2026.pdf'
    );
  });

  it('answers 409 archive_too_large when a single file exceeds 25 MiB or the running total exceeds 60 MiB', async () => {
    setupUpstream({
      agreement: makeAgreement({
        state: 'signed_on_paper',
        client_file_id: agreementScanFileId,
        storage_path: null,
        employee_signed_at: null,
        employer_signed_at: null,
      }),
      clientFiles: [
        {
          id: agreementScanFileId,
          storage_path: 'scans/huge.pdf',
          original_file_name: 'huge.pdf',
        },
      ],
      overrides: {
        '/storage/v1/object/signed/*': () => streamedBytes(26 * 1024 * 1024),
      },
    });

    const singleOversize = await apiRequest(
      archivePath,
      {},
      buildEnv({ PDF_CONVERSION: undefined })
    );
    expect(singleOversize.status).toBe(409);
    expect(apiErrorResponseSchema.parse(await singleOversize.json()).reason).toBe(
      'archive_too_large'
    );

    const threeTests = [1, 2, 3].map((n) =>
      makeTestSheet({
        id: `t1t1t1t1-0000-4000-8000-00000000002${n}`,
        test_result_id: `t2t2t2t2-0000-4000-8000-00000000002${n}`,
        storage_path: `tests/big-${n}.pdf`,
        test_results: {
          domain: 'su' as const,
          test: 'annual' as const,
          taken_on: `2026-01-0${n}`,
          source: 'portal' as const,
        },
      })
    );
    setupUpstream({
      testSheets: threeTests,
      testSheetSignatures: threeTests.map((sheet) => electronicTestSig(sheet.id)),
      overrides: {
        '/storage/v1/object/signed/*': () => streamedBytes(21 * 1024 * 1024),
      },
    });

    const totalOversize = await apiRequest(
      archivePath,
      {},
      buildEnv({ PDF_CONVERSION: undefined })
    );
    expect(totalOversize.status).toBe(409);
    expect(apiErrorResponseSchema.parse(await totalOversize.json()).reason).toBe(
      'archive_too_large'
    );
  });

  it('bounds concurrent in-flight reads to the 60 MiB budget and refuses before reading past it', async () => {
    const fileSize = 20 * 1024 * 1024;
    const sixLargeTests = [1, 2, 3, 4, 5, 6].map((n) =>
      makeTestSheet({
        id: `t1t1t1t1-0000-4000-8000-00000000003${n}`,
        test_result_id: `t2t2t2t2-0000-4000-8000-00000000003${n}`,
        storage_path: `tests/concurrent-${n}.pdf`,
        test_results: {
          domain: 'su' as const,
          test: 'annual' as const,
          taken_on: `2026-02-0${n}`,
          source: 'portal' as const,
        },
      })
    );
    let inFlightCount = 0;
    let peakInFlightCount = 0;
    let startedReads = 0;

    setupUpstream({
      testSheets: sixLargeTests,
      testSheetSignatures: sixLargeTests.map((sheet) => electronicTestSig(sheet.id)),
      overrides: {
        '/storage/v1/object/signed/*': async () => {
          startedReads++;
          inFlightCount++;
          peakInFlightCount = Math.max(peakInFlightCount, inFlightCount);
          await new Promise((resolve) => setTimeout(resolve, 10));
          inFlightCount--;
          return streamedBytes(fileSize);
        },
      },
    });

    const response = await apiRequest(archivePath, {}, buildEnv({ PDF_CONVERSION: undefined }));
    expect(response.status).toBe(409);
    expect(apiErrorResponseSchema.parse(await response.json()).reason).toBe('archive_too_large');
    expect(peakInFlightCount * fileSize).toBeLessThanOrEqual(60 * 1024 * 1024);
    expect(startedReads).toBeLessThan(6);
  });

  it('refuses a participant who is not an employee', async () => {
    setupUpstream({ participations: [adminOnlyParticipation] });

    const response = await apiRequest(
      `/portal/participants/${adminParticipantId}/archive`,
      {},
      buildEnv()
    );
    expect(response.status).toBe(404);
    expect(apiErrorResponseSchema.parse(await response.json()).error).toBe('not_found');
    expect(callsTo('/rest/v1/signed_sheets')).toHaveLength(0);
    expect(callsTo('/storage/v1/object/sign/*')).toHaveLength(0);
  });

  it('allows read-only access and strips Windows-refused characters from the zip name', async () => {
    setupUpstream({
      participations: [{ ...employeeParticipation, access: 'read_only' }],
      employee: { ...employeeRow, last_name: 'Pop: "Ion"', first_name: 'A/B.' },
    });

    const response = await apiRequest(archivePath, {}, buildEnv({ PDF_CONVERSION: undefined }));
    expect(response.status).toBe(200);
    expect(response.headers.get('content-disposition')).toContain(
      'filename="Pop Ion AB - documente.zip"'
    );
    const files = unzipSync(new Uint8Array(await response.arrayBuffer()));
    expect(Object.keys(files)).toEqual(['Datele mele.txt']);
  });

  it('caps concurrent storage reads at six and includes the ITM report for a sole victim', async () => {
    const itmCaseId = 'a3a3a3a3-0000-4000-8000-000000000003';
    const itmReportId = 'b1b1b1b1-0000-4000-8000-000000000009';
    const manyTestSheets = Array.from({ length: 8 }, (_, index) =>
      makeTestSheet({
        id: `t1t1t1t1-0000-4000-8000-00000000001${index}`,
        test_result_id: `t2t2t2t2-0000-4000-8000-00000000001${index}`,
        storage_path: `tests/t-${index}.pdf`,
        test_results: {
          domain: 'su' as const,
          test: 'annual' as const,
          taken_on: `2026-01-0${index + 1}`,
          source: 'portal' as const,
        },
      })
    );
    const storageObjects: Record<string, Uint8Array> = {
      'client-files/accidents/itm-report.pdf': encode('%PDF-itm-report'),
    };
    for (let index = 0; index < 8; index++) {
      storageObjects[`documents/tests/t-${index}.pdf`] = encode(`%PDF-test-${index}`);
    }

    let inFlight = 0;
    let peak = 0;
    setupUpstream({
      testSheets: manyTestSheets,
      testSheetSignatures: manyTestSheets.map((sheet) => electronicTestSig(sheet.id)),
      accidentCases: [
        {
          ...approvedCommissionCase({
            id: itmCaseId,
            occurred_at: '2026-10-10T08:00:00Z',
            suggested_route: 'itm',
            itm_approval_received_on: null,
            work_accident_sendings: [],
            client_documents: [],
            route_files: [
              {
                id: itmReportId,
                replaces_id: null,
                purpose: 'itm_report',
                ready_at: '2026-10-20T09:00:00Z',
                deleting_at: null,
                report_number: '412',
                report_received_on: '2026-10-20',
                created_at: '2026-10-20T08:59:00Z',
                storage_path: 'accidents/itm-report.pdf',
                original_file_name: 'Proces-verbal ITM.PDF',
              },
            ],
          }),
        },
      ],
      storageObjects,
      overrides: {
        '/storage/v1/object/signed/*': async ({ url }: UpstreamCall) => {
          inFlight++;
          peak = Math.max(peak, inFlight);
          await new Promise((resolve) => setTimeout(resolve, 10));
          inFlight--;
          const objectPath = decodeURIComponent(
            url.pathname.slice('/storage/v1/object/signed/'.length)
          );
          return new Response(new Uint8Array(storageObjects[objectPath]!), { status: 200 });
        },
      },
    });

    const response = await apiRequest(archivePath, {}, buildEnv({ PDF_CONVERSION: undefined }));
    expect(response.status).toBe(200);
    expect(peak).toBeLessThanOrEqual(6);
    const files = unzipSync(new Uint8Array(await response.arrayBuffer()));
    expect(
      files['Accident de muncă/Procesul-verbal de cercetare - evenimentul din 10.10.2026.pdf']
    ).toBeDefined();
    expect(
      Object.keys(files).filter((name) => name.startsWith('Teste/') && name.endsWith('.pdf'))
    ).toHaveLength(8);
  });
});

describe('toCsvBytes', () => {
  it('writes UTF-8 BOM, semicolon separator, quotes special chars, and escapes formulas except numbers and phones', () => {
    const bytes = toCsvBytes(
      ['A', 'B', 'C', 'D', 'E', 'F', 'G'],
      [['=1+1', '+40 (722) 111-222', '-12.5', '+1+1', '@cmd', '\tcell', 'a;b\n"c"']]
    );
    expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(decode(bytes)).toBe(
      '\uFEFFA;B;C;D;E;F;G\r\n\'=1+1;+40 (722) 111-222;-12.5;\'+1+1;\'@cmd;\'\tcell;"a;b\n""c"""\r\n'
    );
  });
});
