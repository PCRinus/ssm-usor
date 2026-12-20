import type { OrganizationExportKind } from '@ssm-usor/contracts';
import { describe, expect, it } from 'vitest';

import { adminClient } from '../../../lib/admin-db';
import type { AlertSender } from '../../../lib/alerts';
import type { ApiEnv } from '../../../lib/env';
import { adminFileStore } from '../../../lib/files';
import {
  callsTo,
  routeUpstream,
  stubFetch,
  testEnv,
  testOrganizationId,
  testSecretKey,
  type UpstreamRoutes,
} from '../../../test/upstream';
import type { OrganizationExportQueueDeps } from '../queue';
import type { SliceExport, SliceTarget } from '../slice-source';
import { listSliceFiles } from './index';

stubFetch();

const exportId = '11111111-1111-4111-8111-111111111111';
const clientId = 'c1c1c1c1-0000-4000-8000-000000000001';
const archivedClientId = 'c1c1c1c1-0000-4000-8000-000000000002';
const leadClientId = 'c1c1c1c1-0000-4000-8000-000000000003';

const requestedAt = new Date('2026-12-20T10:00:00.000Z');

function makeDeps(routes: UpstreamRoutes, envOverrides: Partial<ApiEnv['Bindings']> = {}) {
  const storageReads: string[] = [];
  routeUpstream(routes, {
    'POST /storage/v1/object/sign/*': (call) => {
      const rest = call.url.pathname.slice('/storage/v1/object/sign/'.length);
      return { signedURL: `/object/sign/${rest}?token=tok` };
    },
    'GET /storage/v1/object/sign/*': (call) => {
      const rest = call.url.pathname.slice('/storage/v1/object/sign/'.length);
      storageReads.push(rest);
      return new Response(`bytes:${rest}`);
    },
  });
  const env = testEnv({ SUPABASE_SECRET_KEY: testSecretKey, ...envOverrides });
  const alerts: AlertSender = { enabled: false, send: async () => false };
  const deps: OrganizationExportQueueDeps = {
    env,
    db: adminClient(env),
    files: adminFileStore(env),
    queue: null,
    alerts,
    mail: undefined,
  };
  return { deps, storageReads };
}

function makeExport(kinds: OrganizationExportKind[], includeArchived = false): SliceExport {
  return {
    id: exportId,
    organizationId: testOrganizationId,
    kinds,
    includeArchived,
    requestedAt,
  };
}

function clientTarget(id = clientId, folderName = 'Clienți/Șantier Vest S.R.L'): SliceTarget {
  return { sliceKind: 'client', clientId: id, folderName };
}

function decodeCsv(bytes: Uint8Array) {
  expect(Array.from(bytes.subarray(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
  return new TextDecoder().decode(bytes.subarray(3));
}

describe('client slice collectors', () => {
  it('returns empty listing when no client-level kinds are ticked', async () => {
    const { deps } = makeDeps({});
    const listing = await listSliceFiles(deps, clientTarget(), makeExport(['library', 'invoices']));
    expect(listing).toEqual({ files: [], omissions: [] });
    expect(callsTo('/rest/v1/clients')).toHaveLength(0);
  });

  it('keeps offers (lead stage) out of client slices', async () => {
    const { deps } = makeDeps({
      'GET /rest/v1/clients': () => [
        { id: leadClientId, legal_name: 'Ofertă S.R.L.', stage: 'lead', archived_at: null },
      ],
    });
    const listing = await listSliceFiles(
      deps,
      clientTarget(leadClientId, 'Clienți/Ofertă S.R.L'),
      makeExport(['client_documentation', 'uploaded_files'], true)
    );
    expect(listing).toEqual({ files: [], omissions: [] });
  });

  it('keeps a client archived mid-export under its fixed folderName without re-checking archived_at', async () => {
    const routes: UpstreamRoutes = {
      'GET /rest/v1/clients': () => [
        {
          id: archivedClientId,
          legal_name: 'Fost Client S.R.L.',
          stage: 'client',
          archived_at: '2026-10-01T00:00:00Z',
        },
      ],
      'GET /rest/v1/client_evacuation_plans': () => [
        {
          id: '44444444-0000-4000-8000-000000000001',
          organization_id: testOrganizationId,
          client_id: archivedClientId,
          workplace_id: '55555555-0000-4000-8000-000000000001',
          level_title: 'Parter',
          paper_format: 'a3_landscape',
          posting_points: 2,
          version: 1,
          updated_at: '2026-09-15T10:00:00Z',
          pdf_path: `${testOrganizationId}/${archivedClientId}/evacuation-plans/55555555-0000-4000-8000-000000000001/44444444-0000-4000-8000-000000000001/66666666-0000-4000-8000-000000000001.pdf`,
          clients: {
            legal_name: 'Fost Client S.R.L.',
            stage: 'client',
            archived_at: '2026-10-01T00:00:00Z',
          },
          client_workplaces: {
            name: 'Sediu',
            locality: 'Cluj-Napoca',
            archived_at: null,
            kind: 'fixed_space',
            office_has_activity: true,
          },
        },
      ],
    };

    const { deps: depsMidExportArchived } = makeDeps(routes);
    const archivedMidExport = await listSliceFiles(
      depsMidExportArchived,
      clientTarget(archivedClientId, 'Clienți/Fost Client S.R.L'),
      makeExport(['evacuation_plans'], false)
    );
    expect(archivedMidExport.files.map((file) => file.path)).toEqual([
      'Clienți/Fost Client S.R.L/Planuri de evacuare/Plan de evacuare 1 - Sediu - Parter.pdf',
    ]);

    const { deps: depsWith } = makeDeps(routes);
    const withArchived = await listSliceFiles(
      depsWith,
      clientTarget(archivedClientId, 'Clienți arhivați/Fost Client S.R.L'),
      makeExport(['evacuation_plans'], true)
    );
    expect(withArchived.files.map((file) => file.path)).toEqual([
      'Clienți arhivați/Fost Client S.R.L/Planuri de evacuare/Plan de evacuare 1 - Sediu - Parter.pdf',
    ]);
  });

  it('collects SSM and SU documentation in force, draft ciornă, signed copy, and leaves out superseded revisions and evacuation plans', async () => {
    const { deps, storageReads } = makeDeps({
      'GET /rest/v1/clients': () => [
        { id: clientId, legal_name: 'Șantier Vest S.R.L.', stage: 'client', archived_at: null },
      ],
      'GET /rest/v1/client_documents': (call) => {
        const group = call.url.searchParams.get('document_group');
        if (group === 'eq.documentation_set') {
          return [
            {
              id: 'doc-1',
              client_id: clientId,
              type_key: 'decision_training',
              title: 'Decizie privind instruirea lucrătorilor',
              decision_number: 1,
              period: null,
              document_group: 'occupational_safety',
              document_revisions: [
                {
                  id: 'rev-1',
                  revision: 1,
                  status: 'superseded',
                  docx_path: 'org/c/doc-1/v1.docx',
                  pdf_path: 'org/c/doc-1/v1.pdf',
                  generation_id: null,
                  data_snapshot: null,
                  edited_at: null,
                  issued_at: '2026-01-01T10:00:00Z',
                  created_at: '2026-01-01T09:00:00Z',
                  document_generations: null,
                  document_template_versions: null,
                  document_signed_copies: null,
                },
                {
                  id: 'rev-2',
                  revision: 2,
                  status: 'issued',
                  docx_path: 'org/c/doc-1/v2.docx',
                  pdf_path: 'org/c/doc-1/v2.pdf',
                  generation_id: null,
                  data_snapshot: null,
                  edited_at: null,
                  issued_at: '2026-06-01T10:00:00Z',
                  created_at: '2026-06-01T09:00:00Z',
                  document_generations: null,
                  document_template_versions: null,
                  document_signed_copies: {
                    revision_id: 'rev-2',
                    source: 'member',
                    confirmed_at: '2026-06-02T10:00:00Z',
                    uploaded_at: '2026-06-02T09:00:00Z',
                    storage_path: 'org/c/doc-1/v2-signed.pdf',
                    sha256: 'abc',
                  },
                },
              ],
            },
          ];
        }
        return [
          {
            id: 'doc-2',
            client_id: clientId,
            type_key: 'fire_own_instructions',
            title: 'Instrucțiuni proprii SU',
            decision_number: null,
            period: null,
            document_group: 'fire_safety',
            document_revisions: [
              {
                id: 'rev-3',
                revision: 1,
                status: 'draft',
                docx_path: 'org/c/doc-2/v1.docx',
                pdf_path: null,
                generation_id: null,
                data_snapshot: null,
                edited_at: '2026-07-05T11:00:00Z',
                issued_at: null,
                created_at: '2026-07-01T09:00:00Z',
                document_generations: null,
                document_template_versions: null,
                document_signed_copies: null,
              },
            ],
          },
        ];
      },
    });

    const listing = await listSliceFiles(
      deps,
      clientTarget(),
      makeExport(['client_documentation'])
    );

    expect(storageReads).toEqual([]);
    expect(listing.files.map((file) => file.path)).toEqual([
      'Clienți/Șantier Vest S.R.L/Documentație SSM/1.1 Decizie privind instruirea lucrătorilor - rev. 2.docx',
      'Clienți/Șantier Vest S.R.L/Documentație SSM/1.1 Decizie privind instruirea lucrătorilor - rev. 2.pdf',
      'Clienți/Șantier Vest S.R.L/Documentație SSM/1.1 Decizie privind instruirea lucrătorilor - rev. 2 - semnat.pdf',
      'Clienți/Șantier Vest S.R.L/Documentație SU/2.1 Instrucțiuni proprii SU - rev. 1 - ciornă.docx',
    ]);
    expect(callsTo('/rest/v1/client_evacuation_plans')).toHaveLength(0);

    const pdfFile = listing.files.find((f) => f.path.endsWith('rev. 2.pdf'))!;
    const bytes = await pdfFile.read();
    expect(new TextDecoder().decode(bytes)).toBe('bytes:documents/org/c/doc-1/v2.pdf');
    expect(storageReads).toEqual(['documents/org/c/doc-1/v2.pdf']);
  });

  it('deduplicates paper agreement and duties scans between Lucrători and Fișiere, handles former employees, duplicate employee names, signed sheets with voided signatures, test sheets and service contracts', async () => {
    const empActive1 = 'e1111111-0000-4000-8000-000000000001';
    const empActive2 = 'e1111111-0000-4000-8000-000000000002';
    const empFormer = 'e1111111-0000-4000-8000-000000000003';
    const agreementScanId = 'f1111111-0000-4000-8000-000000000001';
    const dutyScanId = 'f1111111-0000-4000-8000-000000000002';
    const otherFileId = 'f1111111-0000-4000-8000-000000000003';
    const dupOtherFileId = 'f1111111-0000-4000-8000-000000000004';

    const allEmployees = [
      {
        id: empActive1,
        last_name: 'Popescu',
        first_name: 'Ion',
        cnp: '1850101123456',
        employee_number: 'M01',
        job_title: 'Sudor',
        contract_number: '10/2025',
        hired_at: '2025-01-10',
        status: 'active',
        terminated_at: null,
        email: 'ion@exemplu.ro',
        phone: '+40722111222',
        birth_date: '1985-01-01',
        birth_place: 'Cluj',
        home_address: 'Str. Principală 1',
        residence_address: null,
        education: 'Liceu',
        qualification: 'Sudor',
        authorizations: null,
        blood_group: 'A',
        rh_factor: '+',
        commute_route: 'Acasă - Atelier',
        commute_minutes: 20,
        commute_means: ['car'],
        commute_means_other: null,
        cor_code: '721201',
        citizenship: 'Română',
        first_employment_on: '2010-05-01',
        occupation_started_on: '2012-03-01',
        marital_status: 'married',
        children_in_care: 1,
        minor_children_in_care: 1,
        other_dependants: 0,
        notes: null,
        updated_at: '2026-10-01T10:00:00Z',
        job_positions: { name: 'Sudor' },
        client_workplaces: { name: 'Atelier' },
      },
      {
        id: empActive2,
        last_name: 'Popescu',
        first_name: 'Ion',
        cnp: '1860202123456',
        employee_number: 'M02',
        job_title: 'Electrician',
        contract_number: '11/2025',
        hired_at: '2025-02-01',
        status: 'active',
        terminated_at: null,
        email: null,
        phone: null,
        birth_date: null,
        birth_place: null,
        home_address: null,
        residence_address: null,
        education: null,
        qualification: null,
        authorizations: null,
        blood_group: null,
        rh_factor: null,
        commute_route: null,
        commute_minutes: null,
        commute_means: [],
        commute_means_other: null,
        cor_code: null,
        citizenship: null,
        first_employment_on: null,
        occupation_started_on: null,
        marital_status: null,
        children_in_care: null,
        minor_children_in_care: null,
        other_dependants: null,
        notes: '=HYPERLINK("bad")',
        updated_at: '2026-10-02T10:00:00Z',
        job_positions: { name: 'Electrician' },
        client_workplaces: { name: 'Atelier' },
      },
      {
        id: empFormer,
        last_name: 'Ionescu',
        first_name: 'Maria',
        cnp: '2900303123456',
        employee_number: 'M03',
        job_title: 'Contabil',
        contract_number: '01/2024',
        hired_at: '2024-01-05',
        status: 'terminated',
        terminated_at: '2026-08-31',
        email: 'maria@exemplu.ro',
        phone: null,
        birth_date: null,
        birth_place: null,
        home_address: null,
        residence_address: null,
        education: null,
        qualification: null,
        authorizations: null,
        blood_group: null,
        rh_factor: null,
        commute_route: null,
        commute_minutes: null,
        commute_means: [],
        commute_means_other: null,
        cor_code: null,
        citizenship: null,
        first_employment_on: null,
        occupation_started_on: null,
        marital_status: null,
        children_in_care: null,
        minor_children_in_care: null,
        other_dependants: null,
        notes: null,
        updated_at: '2026-09-01T10:00:00Z',
        job_positions: { name: 'Contabil' },
        client_workplaces: null,
      },
    ];

    const clientFileRows = [
      {
        id: agreementScanId,
        employee_id: empActive2,
        original_file_name: 'acord-semnat.pdf',
        storage_path: 'org/c/files/acord.pdf',
        size_bytes: 1200,
        updated_at: '2026-10-03T10:00:00Z',
        employees: { status: 'active', archived_at: null },
      },
      {
        id: dutyScanId,
        employee_id: empActive1,
        original_file_name: 'atributii-ion.jpg',
        storage_path: 'org/c/files/atributii.jpg',
        size_bytes: 2400,
        updated_at: '2026-10-04T10:00:00Z',
        employees: { status: 'active', archived_at: null },
      },
      {
        id: otherFileId,
        employee_id: null,
        original_file_name: 'Certificat: înregistrare?.pdf',
        storage_path: 'org/c/files/cert1.pdf',
        size_bytes: 3600,
        updated_at: '2026-10-05T10:00:00Z',
        employees: null,
      },
      {
        id: dupOtherFileId,
        employee_id: null,
        original_file_name: 'Certificat: înregistrare?.pdf',
        storage_path: 'org/c/files/cert2.pdf',
        size_bytes: 4800,
        updated_at: '2026-10-06T10:00:00Z',
        employees: null,
      },
    ];

    const routes: UpstreamRoutes = {
      'GET /rest/v1/clients': () => [
        { id: clientId, legal_name: 'Șantier Vest S.R.L.', stage: 'client', archived_at: null },
      ],
      'GET /rest/v1/employees': (call) =>
        call.url.searchParams.get('status') === 'eq.active'
          ? allEmployees.filter((emp) => emp.status === 'active')
          : allEmployees,
      'GET /rest/v1/training_records': () => [
        {
          id: 'tr-1',
          employee_id: empActive1,
          occupation: 'Sudor',
          phase: 'periodic',
          admitted_on: null,
          admitted_by_name: null,
          admitted_by_job_title: null,
          trainings: {
            domain: 'ssm',
            phase: 'periodic',
            held_on: '2026-09-10',
            duration_minutes: 60,
            material: 'IPSSM Sudură',
            trainer_name: 'Olga Popescu',
            trainer_job_title: 'Specialist SSM',
            verifier_name: 'Vasile Ion',
            verifier_job_title: 'Administrator',
            supplementary_reason: null,
            source: 'app',
            notes: null,
          },
        },
        {
          id: 'tr-2',
          employee_id: empActive2,
          occupation: 'Electrician',
          phase: 'introductory_general',
          admitted_on: null,
          admitted_by_name: null,
          admitted_by_job_title: null,
          trainings: {
            domain: 'ssm',
            phase: 'introductory_general',
            held_on: '2026-09-12',
            duration_minutes: 480,
            material: 'Instruire pe hârtie',
            trainer_name: 'Olga Popescu',
            trainer_job_title: 'Specialist SSM',
            verifier_name: null,
            verifier_job_title: null,
            supplementary_reason: null,
            source: 'paper',
            notes: null,
          },
        },
        {
          id: 'tr-3',
          employee_id: empFormer,
          occupation: 'Contabil',
          phase: 'periodic',
          admitted_on: null,
          admitted_by_name: null,
          admitted_by_job_title: null,
          trainings: {
            domain: 'su',
            phase: 'periodic',
            held_on: '2026-06-01',
            duration_minutes: 60,
            material: 'IPSU Birou',
            trainer_name: 'Olga Popescu',
            trainer_job_title: 'Cadru tehnic PSI',
            verifier_name: null,
            verifier_job_title: null,
            supplementary_reason: null,
            source: 'app',
            notes: null,
          },
        },
      ],
      'GET /rest/v1/training_signatures': () => [
        {
          id: 'sig-1',
          organization_id: testOrganizationId,
          client_id: clientId,
          training_record_id: 'tr-1',
          request_id: 'req-1',
          slot: 'trainee',
          method: 'electronic',
          signer_account_id: 'acc-1',
          signer_name: 'Popescu Ion',
          signer_job_title: 'Sudor',
          channel: 'email',
          address: 'ion@exemplu.ro',
          code_sent_at: '2026-09-10T09:00:00Z',
          code_verified_at: '2026-09-10T09:01:00Z',
          signed_at: '2026-09-10T09:01:05Z',
          digest_before: 'aaa',
          digest_after: 'bbb',
          certificate_serial: '01AB',
          client_ip: '1.2.3.4',
          user_agent: 'Browser',
          signing_session_id: 'sess-1',
          marked_by: null,
          voided_at: '2026-09-11T09:00:00Z',
          voided_by: 'owner-1',
          void_reason: 'Greșeală dată',
          created_at: '2026-09-10T09:01:05Z',
        },
      ],
      'GET /rest/v1/signed_sheets': () => [
        {
          id: 'sheet-1',
          employee_id: empActive1,
          domain: 'ssm',
          sequence: 1,
          storage_path: 'org/c/sheets/ion-ssm-v2.pdf',
          updated_at: '2026-09-11T10:00:00Z',
        },
      ],
      'GET /rest/v1/test_results': () => [
        {
          id: 'tres-1',
          employee_id: empActive1,
          domain: 'ssm',
          test: 'hiring',
          taken_on: '2025-01-12',
        },
      ],
      'GET /rest/v1/test_sheets': () => [
        {
          id: 'tsheet-1',
          employee_id: empActive1,
          test_result_id: 'tres-1',
          storage_path: 'org/c/test-sheets/ion-tassm-v2.pdf',
          generated_at: '2025-01-12T10:00:00Z',
          updated_at: '2025-01-12T11:00:00Z',
        },
      ],
      'GET /rest/v1/test_sheet_signatures': () => [
        {
          id: 'tsig-1',
          organization_id: testOrganizationId,
          client_id: clientId,
          test_sheet_id: 'tsheet-1',
          request_id: 'treq-1',
          slot: 'trainee',
          method: 'electronic',
          signer_account_id: 'acc-1',
          signer_name: 'Popescu Ion',
          signer_job_title: 'Sudor',
          channel: 'email',
          address: 'ion@exemplu.ro',
          code_sent_at: '2025-01-12T10:30:00Z',
          code_verified_at: '2025-01-12T10:31:00Z',
          signed_at: '2025-01-12T10:31:05Z',
          digest_before: 'ccc',
          digest_after: 'ddd',
          certificate_serial: '02CD',
          client_ip: '1.2.3.4',
          user_agent: 'Browser',
          signing_session_id: 'sess-2',
          marked_by: null,
          created_at: '2025-01-12T10:31:05Z',
        },
      ],
      'GET /rest/v1/employee_signing_agreements': () => [
        {
          employee_id: empActive1,
          state: 'signed_electronically',
          storage_path: 'org/c/agreements/ion-v2.pdf',
          client_file_id: null,
          withdrawal_file_id: null,
          signed_at: '2025-01-10T10:00:00Z',
          updated_at: '2025-01-10T10:00:00Z',
        },
        {
          employee_id: empActive2,
          state: 'signed_on_paper',
          storage_path: null,
          client_file_id: agreementScanId,
          withdrawal_file_id: null,
          signed_at: '2025-02-01T10:00:00Z',
          updated_at: '2025-02-01T10:00:00Z',
        },
      ],
      'GET /rest/v1/agreement_signatures': () => [
        {
          id: 'asig-1',
          organization_id: testOrganizationId,
          client_id: clientId,
          employee_id: empActive1,
          party: 'employee',
          text_version: 2,
          signer_account_id: 'acc-1',
          signer_name: 'Popescu Ion',
          channel: 'email',
          address: 'ion@exemplu.ro',
          code_sent_at: '2025-01-10T09:50:00Z',
          code_verified_at: '2025-01-10T09:51:00Z',
          signed_at: '2025-01-10T09:51:02Z',
          digest_before: 'eee',
          digest_after: 'fff',
          certificate_serial: '03EF',
          client_ip: '1.2.3.4',
          user_agent: 'Browser',
          signing_session_id: 'sess-3',
          storage_path: 'org/c/agreements/ion-v1.pdf',
          created_at: '2025-01-10T09:51:02Z',
        },
      ],
      'GET /rest/v1/employee_duty_acknowledgements': () => [
        {
          id: 'duty-1',
          employee_id: empActive1,
          client_file_id: dutyScanId,
          recorded_at: '2025-01-15T10:00:00Z',
        },
      ],
      'GET /rest/v1/client_files': (call) => {
        const idFilter = call.url.searchParams.get('id');
        if (idFilter?.startsWith('in.(')) {
          const wanted = new Set(idFilter.slice(4, -1).split(','));
          return clientFileRows.filter((row) => wanted.has(row.id));
        }
        return clientFileRows;
      },
      'GET /rest/v1/service_contracts': () => [
        { contract_number: 42, contract_date: '2025-01-05' },
      ],
      'GET /rest/v1/client_documents': () => [
        {
          id: 'contract-doc',
          client_id: clientId,
          type_key: 'service_contract',
          title: 'Contract de prestări servicii',
          decision_number: null,
          period: null,
          document_group: 'other',
          document_revisions: [
            {
              id: 'crev-1',
              revision: 1,
              status: 'issued',
              docx_path: 'org/c/contract/v1.docx',
              pdf_path: 'org/c/contract/v1.pdf',
              generation_id: null,
              data_snapshot: null,
              edited_at: null,
              issued_at: '2025-01-05T10:00:00Z',
              created_at: '2025-01-05T09:00:00Z',
              document_generations: null,
              document_template_versions: null,
              document_signed_copies: {
                revision_id: 'crev-1',
                source: 'client',
                confirmed_at: '2025-01-08T10:30:00Z',
                uploaded_at: '2025-01-08T10:00:00Z',
                storage_path: 'org/c/contract/v1-signed.pdf',
                sha256: 'zzz',
              },
            },
          ],
        },
      ],
    };

    const { deps } = makeDeps(routes);
    const first = await listSliceFiles(
      deps,
      clientTarget(),
      makeExport(['employees', 'uploaded_files'], false)
    );
    const second = await listSliceFiles(
      deps,
      clientTarget(),
      makeExport(['employees', 'uploaded_files'], false)
    );

    expect(first.files.map((f) => [f.path, f.size, f.modifiedAt.toISOString()])).toEqual(
      second.files.map((f) => [f.path, f.size, f.modifiedAt.toISOString()])
    );

    const paths = first.files.map((file) => file.path);
    expect([...paths].sort()).toEqual(
      [
        'Clienți/Șantier Vest S.R.L/Lucrători/Registru lucrători.csv',
        'Clienți/Șantier Vest S.R.L/Lucrători/Registru instruiri.csv',
        'Clienți/Șantier Vest S.R.L/Lucrători/Popescu Ion (Sudor)/Fișa individuală SSM.pdf',
        'Clienți/Șantier Vest S.R.L/Lucrători/Popescu Ion (Sudor)/Dovezi semnături fișă SSM.csv',
        'Clienți/Șantier Vest S.R.L/Lucrători/Popescu Ion (Sudor)/Fișă de test TASSM - 2025-01-12.pdf',
        'Clienți/Șantier Vest S.R.L/Lucrători/Popescu Ion (Sudor)/Fișă de test TASSM - 2025-01-12 - dovezi semnături.csv',
        'Clienți/Șantier Vest S.R.L/Lucrători/Popescu Ion (Sudor)/Act adițional semnare electronică.pdf',
        'Clienți/Șantier Vest S.R.L/Lucrători/Popescu Ion (Sudor)/Act adițional semnare electronică - dovezi semnături.csv',
        'Clienți/Șantier Vest S.R.L/Lucrători/Popescu Ion (Sudor)/Fișă atribuții SSM.jpg',
        'Clienți/Șantier Vest S.R.L/Lucrători/Popescu Ion (Electrician)/Act adițional semnare electronică.pdf',
        'Clienți/Șantier Vest S.R.L/Fișiere/Certificat înregistrare.pdf',
        'Clienți/Șantier Vest S.R.L/Fișiere/Certificat înregistrare (2).pdf',
        'Clienți/Șantier Vest S.R.L/Fișiere/Contract nr. 42 din 05.01.2025.pdf',
        'Clienți/Șantier Vest S.R.L/Fișiere/Contract nr. 42 din 05.01.2025.docx',
        'Clienți/Șantier Vest S.R.L/Fișiere/Contract nr. 42 din 05.01.2025 - semnat.pdf',
      ].sort()
    );

    expect(paths.some((p) => p.includes('Ionescu'))).toBe(false);
    expect(paths.some((p) => p.includes('Fișiere/acord-semnat.pdf'))).toBe(false);
    expect(paths.some((p) => p.includes('Fișiere/atributii-ion.jpg'))).toBe(false);

    const registerFile = first.files.find((f) => f.path.endsWith('Registru lucrători.csv'))!;
    const registerCsv = decodeCsv(await registerFile.read());
    expect(registerCsv).toContain('+40722111222');
    expect(registerCsv).toContain('\'=HYPERLINK(""bad"")');
    expect(registerCsv).toContain('Căsătorit(ă)');
    expect(registerCsv).not.toContain(';married;');
    expect(registerCsv).not.toContain('Ionescu');

    const trainingsFile = first.files.find((f) => f.path.endsWith('Registru instruiri.csv'))!;
    const trainingsCsv = decodeCsv(await trainingsFile.read());
    expect(trainingsCsv).toContain('Periodică');
    expect(trainingsCsv).toContain('În aplicație');
    expect(trainingsCsv).not.toContain(';periodic;');
    expect(trainingsCsv).not.toContain(';app;');

    const sigFile = first.files.find((f) => f.path.endsWith('Dovezi semnături fișă SSM.csv'))!;
    const sigCsv = decodeCsv(await sigFile.read());
    expect(sigCsv).toContain('Data instruirii;Tip instruire;Rubrică;Metodă;Semnatar');
    expect(sigCsv).toContain('Anulat la;Motiv anulare');
    expect(sigCsv).toContain('Greșeală dată');
    expect(sigCsv).not.toContain('organization_id');
    expect(sigCsv).not.toContain('storage_path');

    const { deps: depsUploadedOnly } = makeDeps(routes);
    const uploadedOnly = await listSliceFiles(
      depsUploadedOnly,
      clientTarget(),
      makeExport(['uploaded_files'], false)
    );
    expect(uploadedOnly.files.map((f) => f.path)).toContain(
      'Clienți/Șantier Vest S.R.L/Fișiere/acord-semnat.pdf'
    );
    expect(uploadedOnly.files.map((f) => f.path)).toContain(
      'Clienți/Șantier Vest S.R.L/Fișiere/atributii-ion.jpg'
    );

    const { deps: depsArchived } = makeDeps(routes);
    const withFormer = await listSliceFiles(
      depsArchived,
      clientTarget(),
      makeExport(['employees'], true)
    );
    const formerRegisterFile = withFormer.files.find((f) =>
      f.path.endsWith('Registru lucrători.csv')
    )!;
    const formerRegister = decodeCsv(await formerRegisterFile.read());
    expect(formerRegister).toContain('Ionescu;Maria');
    const formerTrainingsFile = withFormer.files.find((f) =>
      f.path.endsWith('Registru instruiri.csv')
    )!;
    const formerTrainings = decodeCsv(await formerTrainingsFile.read());
    expect(formerTrainings).toContain('Ionescu;Maria');
    expect(formerTrainings).toContain('Pe hârtie');
  });

  it('collects work accident cases while excluding ID photos completely', async () => {
    const caseId = 'a1111111-0000-4000-8000-000000000001';
    const victimId = 'v1111111-0000-4000-8000-000000000001';
    const statementId = 's1111111-0000-4000-8000-000000000001';

    let statementsSelect = '';
    const { deps, storageReads } = makeDeps({
      'GET /rest/v1/clients': () => [
        { id: clientId, legal_name: 'Șantier Vest S.R.L.', stage: 'client', archived_at: null },
      ],
      'GET /rest/v1/work_accident_cases': () => [
        {
          id: caseId,
          kind: 'accident',
          occurred_at: '2026-10-15T08:30:00Z',
          updated_at: '2026-10-20T10:00:00Z',
        },
      ],
      'GET /rest/v1/client_documents': () => [
        {
          id: 'cd-dossier',
          client_id: clientId,
          type_key: 'accident_dossier',
          title: 'Dosar cercetare numerotat',
          decision_number: null,
          period: null,
          document_group: 'other',
          work_accident_case_id: caseId,
          work_accident_victim_id: null,
          document_revisions: [
            {
              id: 'cdrev-1',
              revision: 1,
              status: 'issued',
              docx_path: null,
              pdf_path: 'org/c/acc/dossier-v1.pdf',
              generation_id: null,
              data_snapshot: null,
              edited_at: null,
              issued_at: '2026-10-20T10:00:00Z',
              created_at: '2026-10-20T09:00:00Z',
              document_generations: null,
              document_template_versions: null,
              document_signed_copies: null,
            },
          ],
        },
        {
          id: 'cd-fiam',
          client_id: clientId,
          type_key: 'work_accident_fiam',
          title: 'FIAM',
          decision_number: null,
          period: null,
          document_group: 'other',
          work_accident_case_id: caseId,
          work_accident_victim_id: victimId,
          document_revisions: [
            {
              id: 'cdrev-2',
              revision: 1,
              status: 'issued',
              docx_path: 'org/c/acc/fiam.docx',
              pdf_path: 'org/c/acc/fiam.pdf',
              generation_id: null,
              data_snapshot: null,
              edited_at: null,
              issued_at: '2026-10-22T10:00:00Z',
              created_at: '2026-10-22T09:00:00Z',
              document_generations: null,
              document_template_versions: null,
              document_signed_copies: null,
            },
          ],
        },
      ],
      'GET /rest/v1/work_accident_victims': () => [
        {
          id: victimId,
          case_id: caseId,
          outside_name: null,
          employees: { first_name: 'Ion', last_name: 'Popescu' },
        },
      ],
      'GET /rest/v1/work_accident_statements': (call) => {
        statementsSelect = call.url.searchParams.get('select') ?? '';
        return [
          {
            id: statementId,
            case_id: caseId,
            role: 'victim',
            state: 'in_dossier',
            outside_name: null,
            requested_at: '2026-10-15T10:00:00Z',
            signed_at: '2026-10-15T12:00:00Z',
            filed_at: '2026-10-16T09:00:00Z',
            paper_received_at: null,
            signed_pdf_path: 'org/c/work-accidents/case/statements/signed.pdf',
            typed_copy_path: 'org/c/work-accidents/case/statements/typed-copy.pdf',
            paper_original_path: null,
            id_photo_path: 'org/c/work-accidents/case/statements/secret-id-photo.jpg',
            employees: { first_name: 'Ion', last_name: 'Popescu' },
          },
        ];
      },
      'GET /rest/v1/work_accident_statement_signatures': () => [
        {
          id: 'wsig-1',
          organization_id: testOrganizationId,
          client_id: clientId,
          case_id: caseId,
          statement_id: statementId,
          party: 'declarant',
          document: 'statement',
          signer_account_id: 'acc-1',
          signer_name: 'Popescu Ion',
          channel: 'sms',
          address: '+40722111222',
          code_sent_at: '2026-10-15T11:55:00Z',
          code_verified_at: '2026-10-15T11:56:00Z',
          signed_at: '2026-10-15T12:00:00Z',
          digest_before: '111',
          digest_after: '222',
          certificate_serial: '99AA',
          client_ip: '5.6.7.8',
          user_agent: 'Phone',
          signing_session_id: 'sess-w1',
          storage_path: 'org/c/work-accidents/case/statements/signed.pdf',
          attested_original_path: null,
          attested_original_digest: null,
          created_at: '2026-10-15T12:00:00Z',
        },
      ],
      'GET /rest/v1/work_accident_evidence_files': () => [
        {
          id: 'ev-old',
          case_id: caseId,
          replaces_id: null,
          original_file_name: 'foto-veche.jpg',
          storage_path: 'org/c/acc/foto-veche.jpg',
          size_bytes: 4000,
          created_at: '2026-10-15T13:00:00Z',
        },
        {
          id: 'ev-1',
          case_id: caseId,
          replaces_id: 'ev-old',
          original_file_name: 'foto-locul-faptei.jpg',
          storage_path: 'org/c/acc/foto.jpg',
          size_bytes: 5500,
          created_at: '2026-10-15T14:00:00Z',
        },
      ],
      'GET /rest/v1/work_accident_sendings': () => [
        {
          id: 'send-1',
          case_id: caseId,
          step: 'dossier_to_itm',
          sent_on: '2026-10-25',
          recipient: 'ITM Cluj',
          channel: 'in_person',
          registration_number: '12345/25.10.2026',
          answer: 'approved',
          answer_note: 'Avizat',
          created_at: '2026-10-25T11:00:00Z',
        },
      ],
    });

    const listing = await listSliceFiles(deps, clientTarget(), makeExport(['work_accidents']));
    const paths = listing.files.map((file) => file.path);

    expect(statementsSelect).not.toContain('id_photo');
    expect([...paths].sort()).toEqual(
      [
        'Clienți/Șantier Vest S.R.L/Accidente de muncă/Cazuri.csv',
        'Clienți/Șantier Vest S.R.L/Accidente de muncă/2026-10-15 - Accident/Dosar cercetare numerotat - rev. 1.pdf',
        'Clienți/Șantier Vest S.R.L/Accidente de muncă/2026-10-15 - Accident/FIAM - Popescu Ion - rev. 1.pdf',
        'Clienți/Șantier Vest S.R.L/Accidente de muncă/2026-10-15 - Accident/FIAM - Popescu Ion - rev. 1.docx',
        'Clienți/Șantier Vest S.R.L/Accidente de muncă/2026-10-15 - Accident/Declarație - Popescu Ion.pdf',
        'Clienți/Șantier Vest S.R.L/Accidente de muncă/2026-10-15 - Accident/Declarație - Popescu Ion - copie tehnoredactată.pdf',
        'Clienți/Șantier Vest S.R.L/Accidente de muncă/2026-10-15 - Accident/Declarație - Popescu Ion - dovezi semnături.csv',
        'Clienți/Șantier Vest S.R.L/Accidente de muncă/2026-10-15 - Accident/foto-locul-faptei.jpg',
        'Clienți/Șantier Vest S.R.L/Accidente de muncă/2026-10-15 - Accident/Trimiteri.csv',
      ].sort()
    );
    expect(paths.some((p) => p.includes('foto-veche.jpg'))).toBe(false);
    expect(paths.some((p) => p.includes('identitate') || p.includes('id-photo'))).toBe(false);
    expect(storageReads).toEqual([]);

    await listing.files.find((f) => f.path.endsWith('Declarație - Popescu Ion.pdf'))!.read();
    await listing.files.find((f) => f.path.endsWith('foto-locul-faptei.jpg'))!.read();
    expect(storageReads).toEqual([
      'work-accident-statements/org/c/work-accidents/case/statements/signed.pdf',
      'client-files/org/c/acc/foto.jpg',
    ]);
    const sendingsFile = listing.files.find((f) => f.path.endsWith('Trimiteri.csv'))!;
    const sendingsCsv = decodeCsv(await sendingsFile.read());
    expect(sendingsCsv).toContain('12345/25.10.2026');
    expect(sendingsCsv).toContain('2026-10-25 13:00:00');

    const casesFile = listing.files.find((f) => f.path.endsWith('Cazuri.csv'))!;
    const casesCsv = decodeCsv(await casesFile.read());
    expect(casesCsv).toContain('Data și ora;Tip eveniment;Punct de lucru');
    expect(casesCsv).toContain('Popescu Ion');
    expect(casesCsv).toContain('12345/25.10.2026');
    expect(casesCsv).toContain('2026-10-15 - Accident');
  });

  it('writes Cazuri.csv even when a client has a work-accident case with no files', async () => {
    const emptyCaseId = 'a9999999-0000-4000-8000-000000000001';
    const { deps } = makeDeps({
      'GET /rest/v1/clients': () => [
        { id: clientId, legal_name: 'Șantier Vest S.R.L.', stage: 'client', archived_at: null },
      ],
      'GET /rest/v1/work_accident_cases': () => [
        {
          id: emptyCaseId,
          kind: 'accident',
          occurred_at: '2026-11-12T07:30:00Z',
          description: 'Alunecare pe scări la intrare',
          exact_place: 'Hol intrare',
          outside_company_name: null,
          outside_address: null,
          outside_county_code: null,
          suggested_route: 'commission',
          route_override: null,
          ending: 'none',
          closed_at: null,
          communication_completed_at: '2026-11-12T10:00:00Z',
          investigation_ended_on: null,
          itm_approval_received_on: null,
          itm_report_received_on: null,
          dossier_returned_on: null,
          scene_changed: false,
          hours_worked: 2,
          updated_at: '2026-11-12T10:00:00Z',
          client_workplaces: { name: 'Atelier Nord' },
        },
      ],
      'GET /rest/v1/client_documents': () => [],
      'GET /rest/v1/work_accident_victims': () => [
        {
          id: 'v-only',
          case_id: emptyCaseId,
          outside_name: null,
          consequence: 'temporary_incapacity',
          employees: { first_name: 'Ion', last_name: 'Ștefănescu' },
        },
      ],
      'GET /rest/v1/work_accident_statements': () => [],
      'GET /rest/v1/work_accident_statement_signatures': () => [],
      'GET /rest/v1/work_accident_evidence_files': () => [],
      'GET /rest/v1/work_accident_sendings': () => [],
    });

    const listing = await listSliceFiles(deps, clientTarget(), makeExport(['work_accidents']));
    expect(listing.files.map((f) => f.path)).toEqual([
      'Clienți/Șantier Vest S.R.L/Accidente de muncă/Cazuri.csv',
    ]);
    const csv = decodeCsv(await listing.files[0]!.read());
    expect(csv).toContain('2026-11-12 09:30:00');
    expect(csv).toContain('Atelier Nord');
    expect(csv).toContain('Hol intrare');
    expect(csv).toContain('Alunecare pe scări la intrare');
    expect(csv).toContain('Ștefănescu Ion');
    expect(csv).toContain('Incapacitate temporară de muncă');
    expect(csv).toContain('Comisia angajatorului');
    expect(csv).toContain('Deschis');
    expect(csv).toContain('2026-11-12 - Accident');
  });

  it('disambiguates colliding employee names with identical positions using (2) and resolves paper statement extensions', async () => {
    const emp1 = 'e2222222-0000-4000-8000-000000000001';
    const emp2 = 'e2222222-0000-4000-8000-000000000002';
    const caseId = 'a2222222-0000-4000-8000-000000000001';

    const { deps } = makeDeps({
      'GET /rest/v1/clients': () => [
        { id: clientId, legal_name: 'Șantier Vest S.R.L.', stage: 'client', archived_at: null },
      ],
      'GET /rest/v1/employees': () => [
        {
          id: emp1,
          last_name: 'Marin',
          first_name: 'Dan',
          cnp: null,
          employee_number: null,
          job_title: 'Șofer',
          contract_number: null,
          hired_at: '2026-01-01',
          status: 'active',
          terminated_at: null,
          email: null,
          phone: null,
          birth_date: null,
          birth_place: null,
          home_address: null,
          residence_address: null,
          education: null,
          qualification: null,
          authorizations: null,
          blood_group: null,
          rh_factor: null,
          commute_route: null,
          commute_minutes: null,
          commute_means: [],
          commute_means_other: null,
          cor_code: null,
          citizenship: null,
          first_employment_on: null,
          occupation_started_on: null,
          marital_status: null,
          children_in_care: null,
          minor_children_in_care: null,
          other_dependants: null,
          notes: null,
          updated_at: '2026-10-01T10:00:00Z',
          job_positions: { name: 'Șofer' },
          client_workplaces: null,
        },
        {
          id: emp2,
          last_name: 'Marin',
          first_name: 'Dan',
          cnp: null,
          employee_number: null,
          job_title: 'Șofer',
          contract_number: null,
          hired_at: '2026-02-01',
          status: 'active',
          terminated_at: null,
          email: null,
          phone: null,
          birth_date: null,
          birth_place: null,
          home_address: null,
          residence_address: null,
          education: null,
          qualification: null,
          authorizations: null,
          blood_group: null,
          rh_factor: null,
          commute_route: null,
          commute_minutes: null,
          commute_means: [],
          commute_means_other: null,
          cor_code: null,
          citizenship: null,
          first_employment_on: null,
          occupation_started_on: null,
          marital_status: null,
          children_in_care: null,
          minor_children_in_care: null,
          other_dependants: null,
          notes: null,
          updated_at: '2026-10-01T10:00:00Z',
          job_positions: { name: 'Șofer' },
          client_workplaces: null,
        },
      ],
      'GET /rest/v1/training_records': () => [],
      'GET /rest/v1/training_signatures': () => [],
      'GET /rest/v1/signed_sheets': () => [
        {
          id: 'sh-1a',
          employee_id: emp1,
          domain: 'ssm',
          sequence: 1,
          storage_path: 'org/c/sheets/dan1-p1.pdf',
          updated_at: '2026-10-01T10:00:00Z',
        },
        {
          id: 'sh-1b',
          employee_id: emp1,
          domain: 'ssm',
          sequence: 2,
          storage_path: 'org/c/sheets/dan1-p2.pdf',
          updated_at: '2026-10-02T10:00:00Z',
        },
        {
          id: 'sh-2',
          employee_id: emp2,
          domain: 'su',
          sequence: 1,
          storage_path: 'org/c/sheets/dan2-su.pdf',
          updated_at: '2026-10-03T10:00:00Z',
        },
      ],
      'GET /rest/v1/test_results': () => [],
      'GET /rest/v1/test_sheets': () => [],
      'GET /rest/v1/test_sheet_signatures': () => [],
      'GET /rest/v1/employee_signing_agreements': () => [],
      'GET /rest/v1/agreement_signatures': () => [],
      'GET /rest/v1/employee_duty_acknowledgements': () => [],
      'GET /rest/v1/work_accident_cases': () => [
        {
          id: caseId,
          kind: 'road',
          occurred_at: '2026-11-01T08:00:00Z',
          updated_at: '2026-11-02T08:00:00Z',
        },
      ],
      'GET /rest/v1/client_documents': () => [],
      'GET /rest/v1/work_accident_victims': () => [],
      'GET /rest/v1/work_accident_statements': () => [
        {
          id: 'st-paper',
          case_id: caseId,
          role: 'witness',
          state: 'on_paper',
          outside_name: 'Martor Extern',
          requested_at: '2026-11-01T09:00:00Z',
          signed_at: null,
          filed_at: null,
          paper_received_at: '2026-11-02T10:00:00Z',
          signed_pdf_path: null,
          typed_copy_path: null,
          paper_original_path: 'org/c/work-accidents/case/statements/st-paper/paper-original',
          employees: null,
        },
      ],
      'GET /rest/v1/work_accident_statement_signatures': () => [],
      'GET /rest/v1/work_accident_evidence_files': () => [],
      'GET /rest/v1/work_accident_sendings': () => [],
      'GET /storage/v1/object/info/work-accident-statements/*': () => ({
        id: 'obj-1',
        name: 'paper-original',
        content_type: 'image/jpeg',
      }),
    });

    const listing = await listSliceFiles(
      deps,
      clientTarget(),
      makeExport(['employees', 'work_accidents'])
    );
    expect([...listing.files.map((file) => file.path)].sort()).toEqual(
      [
        'Clienți/Șantier Vest S.R.L/Lucrători/Registru lucrători.csv',
        'Clienți/Șantier Vest S.R.L/Lucrători/Registru instruiri.csv',
        'Clienți/Șantier Vest S.R.L/Lucrători/Marin Dan (Șofer)/Fișa individuală SSM - partea 1.pdf',
        'Clienți/Șantier Vest S.R.L/Lucrători/Marin Dan (Șofer)/Fișa individuală SSM - partea 2.pdf',
        'Clienți/Șantier Vest S.R.L/Lucrători/Marin Dan (Șofer)/Dovezi semnături fișă SSM.csv',
        'Clienți/Șantier Vest S.R.L/Lucrători/Marin Dan (Șofer) (2)/Fișa individuală SU.pdf',
        'Clienți/Șantier Vest S.R.L/Lucrători/Marin Dan (Șofer) (2)/Dovezi semnături fișă SU.csv',
        'Clienți/Șantier Vest S.R.L/Accidente de muncă/Cazuri.csv',
        'Clienți/Șantier Vest S.R.L/Accidente de muncă/2026-11-01 - Accident de circulație/Declarație - Martor Extern - original hârtie.jpg',
      ].sort()
    );
  });

  it('scopes annexed instruction_module_versions to the organization or built-in versions, exports the docx without missing annexes, and excludes unconfirmed signed copies', async () => {
    const versionFilters: string[] = [];
    const { deps } = makeDeps({
      'GET /rest/v1/clients': () => [
        { id: clientId, legal_name: 'Șantier Vest S.R.L.', stage: 'client', archived_at: null },
      ],
      'GET /rest/v1/client_documents': (call) => {
        if (call.url.searchParams.get('document_group') !== 'eq.documentation_set') return [];
        return [
          {
            id: 'doc-annex',
            client_id: clientId,
            type_key: 'own_instructions',
            title: 'Instrucțiuni proprii SSM',
            decision_number: null,
            period: null,
            document_group: 'documentation_set',
            document_revisions: [
              {
                id: 'rev-1',
                revision: 1,
                status: 'issued',
                docx_path: 'org/c/doc-annex/v1.docx',
                pdf_path: null,
                generation_id: null,
                data_snapshot: {
                  annexes: [
                    {
                      versionId: 'ver-other-org',
                      number: 1,
                      title: 'Lucru la înălțime',
                      versionDate: '2026-01-01',
                    },
                  ],
                },
                edited_at: null,
                issued_at: '2026-11-01T10:00:00Z',
                created_at: '2026-11-01T10:00:00Z',
                document_generations: null,
                document_template_versions: null,
                document_signed_copies: {
                  revision_id: 'rev-1',
                  source: 'provider',
                  confirmed_at: null,
                  uploaded_at: '2026-11-02T10:00:00Z',
                  storage_path: 'org/c/doc-annex/v1-unconfirmed.pdf',
                  sha256: 'abc',
                },
              },
            ],
          },
        ];
      },
      'GET /rest/v1/instruction_module_versions': (call) => {
        versionFilters.push(call.url.searchParams.get('or') ?? '');
        return [];
      },
    });

    const listing = await listSliceFiles(
      deps,
      clientTarget(),
      makeExport(['client_documentation'])
    );

    expect(listing.files.map((f) => f.path)).toEqual([
      'Clienți/Șantier Vest S.R.L/Documentație SSM/3.1 Instrucțiuni proprii SSM - rev. 1.docx',
    ]);
    const reportedOmissions: string[] = [];
    const bytes = await listing.files[0]!.read((omission) => reportedOmissions.push(omission));
    expect(new TextDecoder().decode(bytes)).toBe('bytes:documents/org/c/doc-annex/v1.docx');
    expect(reportedOmissions).toEqual([
      'Clienți/Șantier Vest S.R.L/Documentație SSM/3.1 Instrucțiuni proprii SSM - rev. 1.docx: anexa 1 (Lucru la înălțime) nu se mai află în bibliotecă și a fost omisă din document.',
    ]);
    expect(versionFilters).toEqual([
      `(organization_id.eq.${testOrganizationId},organization_id.is.null)`,
    ]);
  });

  it('rejects a client file whose stored bytes exceed its declared size_bytes', async () => {
    const { deps } = makeDeps({
      'GET /rest/v1/clients': () => [
        { id: clientId, legal_name: 'Șantier Vest S.R.L.', stage: 'client', archived_at: null },
      ],
      'GET /rest/v1/client_files': () => [
        {
          id: 'cf-small',
          employee_id: null,
          original_file_name: 'minte.pdf',
          storage_path: 'org/c/cf-small.pdf',
          size_bytes: 5,
          updated_at: '2026-11-01T10:00:00Z',
          employees: null,
        },
      ],
      'GET /rest/v1/service_contracts': () => [],
      'GET /rest/v1/client_documents': () => [],
    });

    const listing = await listSliceFiles(deps, clientTarget(), makeExport(['uploaded_files']));
    expect(listing.files).toHaveLength(1);
    expect(listing.files[0]!.maxBytes).toBe(5);
    await expect(listing.files[0]!.read()).rejects.toMatchObject({
      reason: 'dossier_too_large',
    });
  });

  it('reuses employee and work-accident case folders and keeps file names unique across continuations when earlier rows are removed', async () => {
    const file1 = {
      id: 'cf-1',
      employee_id: null,
      original_file_name: 'raport.pdf',
      storage_path: 'org/c/cf-1.pdf',
      size_bytes: 100,
      updated_at: '2026-11-01T10:00:00Z',
      employees: null,
    };
    const file2 = {
      id: 'cf-2',
      employee_id: null,
      original_file_name: 'raport.pdf',
      storage_path: 'org/c/cf-2.pdf',
      size_bytes: 100,
      updated_at: '2026-11-02T10:00:00Z',
      employees: null,
    };
    const file3 = {
      id: 'cf-3',
      employee_id: null,
      original_file_name: 'raport.pdf',
      storage_path: 'org/c/cf-3.pdf',
      size_bytes: 100,
      updated_at: '2026-11-03T10:00:00Z',
      employees: null,
    };
    const emp1 = {
      id: 'emp-1',
      last_name: 'Marin',
      first_name: 'Dan',
      cnp: null,
      employee_number: null,
      job_title: 'Șofer',
      contract_number: null,
      hired_at: '2026-01-01',
      status: 'active',
      terminated_at: null,
      email: null,
      phone: null,
      birth_date: null,
      birth_place: null,
      home_address: null,
      residence_address: null,
      education: null,
      qualification: null,
      authorizations: null,
      blood_group: null,
      rh_factor: null,
      commute_route: null,
      commute_minutes: null,
      commute_means: [],
      commute_means_other: null,
      cor_code: null,
      citizenship: null,
      first_employment_on: null,
      occupation_started_on: null,
      marital_status: null,
      children_in_care: null,
      minor_children_in_care: null,
      other_dependants: null,
      notes: null,
      updated_at: '2026-11-01T10:00:00Z',
      job_positions: { name: 'Șofer' },
      client_workplaces: null,
    };
    const emp2 = {
      ...emp1,
      id: 'emp-2',
      updated_at: '2026-11-02T10:00:00Z',
    };
    const case1 = {
      id: 'case-1',
      kind: 'road',
      occurred_at: '2026-11-01T08:00:00Z',
      updated_at: '2026-11-01T09:00:00Z',
    };
    const case2 = {
      id: 'case-2',
      kind: 'road',
      occurred_at: '2026-11-01T10:00:00Z',
      updated_at: '2026-11-01T11:00:00Z',
    };

    let currentFiles = [file1, file2, file3];
    let currentEmployees = [emp1, emp2];
    let currentCases = [case1, case2];
    const { deps } = makeDeps({
      'GET /rest/v1/clients': () => [
        { id: clientId, legal_name: 'Șantier Vest S.R.L.', stage: 'client', archived_at: null },
      ],
      'GET /rest/v1/client_files': () => currentFiles,
      'GET /rest/v1/employees': () => currentEmployees,
      'GET /rest/v1/training_records': () => [],
      'GET /rest/v1/signed_sheets': () => [
        {
          id: 'sheet-emp-2',
          employee_id: 'emp-2',
          domain: 'ssm',
          sequence: 1,
          storage_path: 'org/c/sheet-emp-2.pdf',
          updated_at: '2026-11-01T10:00:00Z',
        },
      ],
      'GET /rest/v1/training_signatures': () => [],
      'GET /rest/v1/test_results': () => [],
      'GET /rest/v1/test_sheets': () => [],
      'GET /rest/v1/test_sheet_signatures': () => [],
      'GET /rest/v1/employee_signing_agreements': () => [],
      'GET /rest/v1/agreement_signatures': () => [],
      'GET /rest/v1/employee_duty_acknowledgements': () => [],
      'GET /rest/v1/service_contracts': () => [],
      'GET /rest/v1/client_documents': () => [],
      'GET /rest/v1/work_accident_cases': () => currentCases,
      'GET /rest/v1/work_accident_victims': () => [],
      'GET /rest/v1/work_accident_statements': () => [],
      'GET /rest/v1/work_accident_statement_signatures': () => [],
      'GET /rest/v1/work_accident_evidence_files': () => [
        {
          id: 'ev-2',
          case_id: 'case-2',
          replaces_id: null,
          original_file_name: 'proba.pdf',
          storage_path: 'org/c/ev-2.pdf',
          size_bytes: 100,
          created_at: '2026-11-01T12:00:00Z',
        },
      ],
      'GET /rest/v1/work_accident_sendings': () => [],
    });

    const part0 = await listSliceFiles(
      deps,
      clientTarget(),
      makeExport(['employees', 'uploaded_files', 'work_accidents'])
    );
    expect(part0.folders).toEqual({
      'emp-1': 'Clienți/Șantier Vest S.R.L/Lucrători/Marin Dan (Șofer)',
      'emp-2': 'Clienți/Șantier Vest S.R.L/Lucrători/Marin Dan (Șofer) (2)',
      'case-1': 'Clienți/Șantier Vest S.R.L/Accidente de muncă/2026-11-01 - Accident de circulație',
      'case-2':
        'Clienți/Șantier Vest S.R.L/Accidente de muncă/2026-11-01 - Accident de circula (2)',
    });

    const file2Index = part0.files.findIndex((f) => f.key === 'client_files:cf-2');
    const writtenInPart0 = part0.files.slice(0, file2Index + 1);
    expect(
      writtenInPart0.filter((f) => f.key.startsWith('client_files:')).map((f) => f.path)
    ).toEqual([
      'Clienți/Șantier Vest S.R.L/Fișiere/raport.pdf',
      'Clienți/Șantier Vest S.R.L/Fișiere/raport (2).pdf',
    ]);

    currentFiles = [file2, file3];
    currentEmployees = [emp2];
    currentCases = [case2];
    const part1 = await listSliceFiles(
      deps,
      clientTarget(),
      makeExport(['employees', 'uploaded_files', 'work_accidents']),
      {
        afterKey: writtenInPart0[writtenInPart0.length - 1]!.key,
        folders: part0.folders,
        existingPaths: writtenInPart0.map((f) => f.path),
      }
    );

    expect(part1.files.map((f) => f.path)).toEqual([
      'Clienți/Șantier Vest S.R.L/Fișiere/raport (3).pdf',
      'Clienți/Șantier Vest S.R.L/Lucrători/Registru lucrători.csv',
      'Clienți/Șantier Vest S.R.L/Lucrători/Registru instruiri.csv',
      'Clienți/Șantier Vest S.R.L/Lucrători/Marin Dan (Șofer) (2)/Fișa individuală SSM.pdf',
      'Clienți/Șantier Vest S.R.L/Lucrători/Marin Dan (Șofer) (2)/Dovezi semnături fișă SSM.csv',
      'Clienți/Șantier Vest S.R.L/Accidente de muncă/Cazuri.csv',
      'Clienți/Șantier Vest S.R.L/Accidente de muncă/2026-11-01 - Accident de circula (2)/proba.pdf',
    ]);
  });
});
