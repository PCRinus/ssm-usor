import {
  apiErrorResponseSchema,
  fileLinkResponseSchema,
  portalAccidentDocumentListSchema,
} from '@ssm-usor/contracts';
import { expect, it } from 'vitest';

import type { ApiEnv } from '../../lib/env';
import { apiRequest } from '../../test/request';
import {
  callsTo,
  mockUpstream,
  stubFetch,
  testEnv,
  testSecretKey,
  type UpstreamCall,
  type UpstreamRoutes,
} from '../../test/upstream';

const organizationId = '4d1c2a9e-7b3f-4e8a-9c5d-2f6b8a0e1c3d';
const clientId = 'c2c2c2c2-0000-4000-8000-000000000001';
const employeeId = 'e2e2e2e2-0000-4000-8000-000000000001';
const participantId = '89898989-0000-4000-8000-000000000001';
const commissionCase = 'c3c3c3c3-0000-4000-8000-000000000001';
const itmCase = 'c3c3c3c3-0000-4000-8000-000000000002';
const victimId = 'f1f1f1f1-0000-4000-8000-000000000001';
const statementId = 'd4d4d4d4-0000-4000-8000-000000000001';
const fiamApproved = 'a1a1a1a1-0000-4000-8000-000000000001';
const fiamLater = 'a1a1a1a1-0000-4000-8000-000000000002';
const reportRevision = 'a1a1a1a1-0000-4000-8000-000000000003';
const itmReport = 'b1b1b1b1-0000-4000-8000-000000000001';
const base = `/portal/participants/${participantId}/accident-documents`;

const env = testEnv({ SUPABASE_SECRET_KEY: testSecretKey }) as ApiEnv['Bindings'];

const participation = {
  participant_id: participantId,
  organization_id: organizationId,
  organization_name: 'Siguranța Muncii Consult',
  client_id: clientId,
  client_name: 'Rapid Livrări S.R.L.',
  kind: 'employee',
  employee_id: employeeId,
  full_name: 'Mihăilescu Andrei',
  notice_version: '1',
  language: null,
  access: 'full',
};

const revision = (id: string, issuedAt: string, status = 'issued') => ({
  id,
  status,
  pdf_path: `${organizationId}/${clientId}/${id}/1.pdf`,
  issued_at: issuedAt,
  document_signed_copies: null,
});

const commission = (overrides: Record<string, unknown> = {}) => ({
  id: commissionCase,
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
      work_accident_sending_documents: [{ revision_id: fiamApproved }],
    },
  ],
  client_documents: [
    {
      type_key: 'work_accident_fiam',
      work_accident_victim_id: victimId,
      document_revisions: [
        revision(fiamApproved, '2026-12-03T09:00:00Z', 'superseded'),
        revision(fiamLater, '2026-12-06T09:00:00Z'),
      ],
    },
    {
      type_key: 'accident_investigation_report',
      work_accident_victim_id: null,
      document_revisions: [revision(reportRevision, '2026-12-01T09:00:00Z')],
    },
  ],
  ...overrides,
});

const itm = (overrides: Record<string, unknown> = {}) => ({
  ...commission(),
  id: itmCase,
  occurred_at: '2026-10-10T08:00:00Z',
  suggested_route: 'itm',
  itm_approval_received_on: null,
  work_accident_sendings: [],
  client_documents: [],
  route_files: [
    {
      id: itmReport,
      replaces_id: null,
      purpose: 'itm_report',
      ready_at: '2026-10-20T09:00:00Z',
      deleting_at: null,
      report_number: '412',
      report_received_on: '2026-10-20',
      created_at: '2026-10-20T08:59:00Z',
      storage_path: `${organizationId}/${clientId}/work-accidents/${itmCase}/${itmReport}`,
      original_file_name: 'Proces-verbal ITM.PDF',
    },
  ],
  ...overrides,
});

const filedStatement = {
  id: statementId,
  signed_pdf_path: `prefix/${statementId}/attested-original-0a1b2c3d.pdf`,
  typed_copy_path: `prefix/${statementId}/typed-copy-0a1b2c3d.pdf`,
  work_accident_cases: {
    id: commissionCase,
    occurred_at: '2026-11-20T08:00:00Z',
    deleting_at: null,
  },
};

const signed = ({ url }: UpstreamCall) =>
  Response.json({ signedURL: `${url.pathname.slice('/storage/v1'.length)}?token=t` });

function upstream(cases: unknown[], statements: unknown[] = [], overrides: UpstreamRoutes = {}) {
  mockUpstream({
    '/rest/v1/rpc/accept_participant_invitations': () => 0,
    '/rest/v1/rpc/current_participations': () => [participation],
    '/rest/v1/work_accident_statements': () => statements,
    '/rest/v1/work_accident_cases': () => cases,
    '/storage/v1/object/sign/*': signed,
    ...overrides,
  });
}

const list = async () => {
  const response = await apiRequest(base, {}, env);
  expect(response.status).toBe(200);
  return portalAccidentDocumentListSchema.parse(await response.json()).items;
};
const link = (documentId: string) => apiRequest(`${base}/${documentId}/link`, {}, env);

stubFetch();

it('reads only the worker’s own filed statements and victim rows, under their client', async () => {
  upstream([], [filedStatement]);
  expect(await list()).toEqual([
    {
      caseId: commissionCase,
      occurredAt: '2026-11-20T08:00:00Z',
      documents: [{ kind: 'statement', id: statementId }],
    },
  ]);
  const [statementsCall] = callsTo('/rest/v1/work_accident_statements');
  expect(Object.fromEntries(statementsCall!.url.searchParams)).toMatchObject({
    organization_id: `eq.${organizationId}`,
    client_id: `eq.${clientId}`,
    employee_id: `eq.${employeeId}`,
    state: 'eq.in_dossier',
    role: 'neq.medical_declaration',
    'work_accident_cases.deleting_at': 'is.null',
    order: 'filed_at.asc,id.asc',
  });
  const [casesCall] = callsTo('/rest/v1/work_accident_cases');
  expect(Object.fromEntries(casesCall!.url.searchParams)).toMatchObject({
    organization_id: `eq.${organizationId}`,
    client_id: `eq.${clientId}`,
    'mine.employee_id': `eq.${employeeId}`,
    deleting_at: 'is.null',
    'route_files.purpose': 'eq.itm_report',
    'client_documents.type_key': 'in.(work_accident_fiam,accident_investigation_report)',
  });
});

it('gives the FIAM the approved sending carried and the sole victim’s report once approved', async () => {
  upstream([commission()], [filedStatement]);
  expect((await list())[0]!.documents).toEqual([
    { kind: 'statement', id: statementId },
    { kind: 'investigation_report', id: reportRevision },
    { kind: 'fiam', id: fiamApproved },
  ]);
});

it('shows a filed statement from a minor accident case', async () => {
  const minorCase = 'c3c3c3c3-0000-4000-8000-000000000009';
  upstream(
    [
      commission({
        id: minorCase,
        suggested_route: 'minor',
        itm_approval_received_on: null,
        work_accident_sendings: [],
        client_documents: [],
        mine: [{ id: victimId, consequence: 'minor', registering_employer_name: null }],
      }),
    ],
    [
      {
        ...filedStatement,
        work_accident_cases: {
          id: minorCase,
          occurred_at: '2026-12-02T08:00:00Z',
          deleting_at: null,
        },
      },
    ]
  );
  expect(await list()).toEqual([
    {
      caseId: minorCase,
      occurredAt: '2026-12-02T08:00:00Z',
      documents: [{ kind: 'statement', id: statementId }],
    },
  ]);
});

it('falls back to the FIAM issued before the approved sending when it carried none', async () => {
  upstream([
    commission({
      work_accident_sendings: [
        {
          step: 'fiam',
          victim_id: victimId,
          answer: 'approved',
          created_at: '2026-12-04T10:00:00Z',
          work_accident_sending_documents: [],
        },
      ],
    }),
  ]);
  expect((await list())[0]!.documents).toContainEqual({ kind: 'fiam', id: fiamApproved });
});

it('skips a draft revision even if it has a PDF and falls before the ITM approval', async () => {
  const accident = commission();
  accident.client_documents[1]!.document_revisions.push(
    revision('a1a1a1a1-0000-4000-8000-000000000004', '2026-12-02T09:00:00Z', 'draft')
  );
  upstream([accident]);
  expect((await list())[0]!.documents).toContainEqual({
    kind: 'investigation_report',
    id: reportRevision,
  });
});

it.each([
  ['before the ITM approves the FIAM', { work_accident_sendings: [] }, 'fiam'],
  [
    'when the ITM returned it',
    {
      work_accident_sendings: [
        {
          step: 'fiam',
          victim_id: victimId,
          answer: 'returned',
          created_at: '2026-12-04T10:00:00Z',
          work_accident_sending_documents: [{ revision_id: fiamApproved }],
        },
      ],
    },
    'fiam',
  ],
  [
    'to a victim another employer registers',
    {
      mine: [
        {
          id: victimId,
          consequence: 'temporary_incapacity',
          registering_employer_name: 'Imobiliara Nord S.R.L.',
        },
      ],
    },
    'fiam',
  ],
  [
    'when the case has another victim',
    { victims: [{ id: victimId }, { id: 'f1f1f1f1-0000-4000-8000-000000000002' }] },
    'investigation_report',
  ],
  [
    'before the ITM approves the dossier',
    { itm_approval_received_on: null },
    'investigation_report',
  ],
])('shows no %s', async (_, overrides, kind) => {
  upstream([commission(overrides)]);
  const documents = (await list()).flatMap((item) => item.documents);
  expect(documents.map((document) => document.kind)).not.toContain(kind);
});

it('shows nothing of a case whose victim died', async () => {
  upstream([
    commission({
      mine: [{ id: victimId, consequence: 'death', registering_employer_name: null }],
    }),
  ]);
  expect(await list()).toEqual([]);
});

it('gives the inspector’s report on the ITM route, the newest event first', async () => {
  upstream([itm(), commission({ work_accident_sendings: [] })]);
  const items = await list();
  expect(items.map((item) => item.caseId)).toEqual([commissionCase, itmCase]);
  expect(items[1]!.documents).toEqual([{ kind: 'investigation_report', id: itmReport }]);
});

it('gives a client administrator who is not an employee nothing', async () => {
  upstream([commission()], [filedStatement], {
    '/rest/v1/rpc/current_participations': () => [
      { ...participation, kind: 'client_administrator', employee_id: null },
    ],
  });
  expect(await list()).toEqual([]);
  expect(callsTo('/rest/v1/work_accident_cases')).toHaveLength(0);
});

it('links a document under a readable name, from its own bucket', async () => {
  upstream([itm()], [filedStatement]);
  const statement = fileLinkResponseSchema.parse(await (await link(statementId)).json());
  expect(statement.fileName).toBe('Declarația ta - evenimentul din 20.11.2026.pdf');
  expect(statement.url).toContain('/object/sign/work-accident-statements/');
  expect(statement.url).toContain('attested-original');

  const report = fileLinkResponseSchema.parse(await (await link(itmReport)).json());
  expect(report.fileName).toBe('Procesul-verbal de cercetare - evenimentul din 10.10.2026.pdf');
  expect(report.url).toContain('/object/sign/client-files/');
});

it('uses pdf for an ITM report whose upload name has no extension', async () => {
  const accident = itm();
  accident.route_files[0]!.original_file_name = 'Proces-verbal ITM';
  upstream([accident]);
  const report = fileLinkResponseSchema.parse(await (await link(itmReport)).json());
  expect(report.fileName).toBe('Procesul-verbal de cercetare - evenimentul din 10.10.2026.pdf');
});

it('numbers repeated statements within a case and uses those numbers in downloads', async () => {
  const secondId = 'd4d4d4d4-0000-4000-8000-000000000002';
  const thirdId = 'd4d4d4d4-0000-4000-8000-000000000003';
  upstream(
    [],
    [
      filedStatement,
      {
        ...filedStatement,
        id: thirdId,
        work_accident_cases: { ...filedStatement.work_accident_cases, id: itmCase },
      },
      { ...filedStatement, id: secondId },
    ]
  );
  const items = await list();
  expect(items.find(({ caseId }) => caseId === commissionCase)?.documents).toEqual([
    { kind: 'statement', id: statementId, statementNumber: 1 },
    { kind: 'statement', id: secondId, statementNumber: 2 },
  ]);
  expect(items.find(({ caseId }) => caseId === itmCase)?.documents).toEqual([
    { kind: 'statement', id: thirdId },
  ]);
  const second = fileLinkResponseSchema.parse(await (await link(secondId)).json());
  expect(second.fileName).toBe('Declarația ta 2 - evenimentul din 20.11.2026.pdf');
});

it('refuses a link to a document that is not the worker’s to see', async () => {
  upstream([commission({ itm_approval_received_on: null })]);
  const response = await link(reportRevision);
  expect(response.status).toBe(404);
  expect(apiErrorResponseSchema.parse(await response.json()).error).toBe('not_found');
  expect(callsTo('/storage/v1/object/sign/*')).toHaveLength(0);
});
