import type { OrganizationExportKind, PdfService } from '@ssm-usor/contracts';
import { describe, expect, it, vi } from 'vitest';

import { adminClient } from '../../../lib/admin-db';
import type { AlertSender } from '../../../lib/alerts';
import type { ApiEnv } from '../../../lib/env';
import { adminFileStore } from '../../../lib/files';
import {
  routeUpstream,
  stubFetch,
  testEnv,
  testOrganizationId,
  testSecretKey,
  type UpstreamRoutes,
} from '../../../test/upstream';
import type { OrganizationExportQueueDeps } from '../queue';
import type { SliceExport } from '../slice-source';
import { listSliceFiles } from './index';

stubFetch();

const exportId = '11111111-1111-4111-8111-111111111111';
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

function decodeCsv(bytes: Uint8Array) {
  expect(Array.from(bytes.subarray(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
  return new TextDecoder().decode(bytes.subarray(3));
}

describe('organization-level slice collectors', () => {
  it('returns empty listing when an org-level kind is unticked', async () => {
    const { deps } = makeDeps({});
    for (const sliceKind of ['library', 'itm_reports', 'invoices', 'offers'] as const) {
      const listing = await listSliceFiles(
        deps,
        { sliceKind, clientId: null, folderName: null },
        makeExport(['client_documentation'])
      );
      expect(listing).toEqual({ files: [], omissions: [] });
    }
  });

  it('collects invoices and records Romanian omissions for invoices without a stored PDF', async () => {
    const { deps, storageReads } = makeDeps({
      'GET /rest/v1/billing_invoices': () => [
        {
          stripe_invoice_id: 'in_001',
          kind: 'invoice',
          oblio_series: 'SSMUSOR',
          oblio_number: '0001',
          issued_at: '2026-11-01T10:00:00Z',
          pdf_path: `${testOrganizationId}/SSMUSOR-0001.pdf`,
          created_at: '2026-11-01T09:59:00Z',
        },
        {
          stripe_invoice_id: 'in_002',
          kind: 'invoice',
          oblio_series: 'SSMUSOR',
          oblio_number: '0002',
          issued_at: '2026-12-01T10:00:00Z',
          pdf_path: null,
          created_at: '2026-12-01T09:59:00Z',
        },
        {
          stripe_invoice_id: 'in_003',
          kind: 'proforma',
          oblio_series: null,
          oblio_number: null,
          issued_at: null,
          pdf_path: null,
          created_at: '2026-12-15T10:00:00Z',
        },
      ],
    });

    const listing = await listSliceFiles(
      deps,
      { sliceKind: 'invoices', clientId: null, folderName: null },
      makeExport(['invoices'])
    );

    expect(listing.files.map((file) => file.path)).toEqual(['Facturi/SSMUSOR-0001.pdf']);
    expect(listing.omissions).toEqual([
      'Factura SSMUSOR-0002: PDF-ul nu este salvat încă.',
      'Proforma din 15.12.2026: PDF-ul nu este salvat încă.',
    ]);
    expect(storageReads).toEqual([]);

    const bytes = await listing.files[0]!.read();
    expect(new TextDecoder().decode(bytes)).toBe(
      `bytes:billing-invoices/${testOrganizationId}/SSMUSOR-0001.pdf`
    );
  });

  it('collects the library: own instructions as docx, risk profiles and test bank as CSV', async () => {
    const { deps } = makeDeps({
      'GET /rest/v1/instruction_modules': () => [
        {
          id: 'mod-1',
          title: 'Lucru la înălțime',
          module_group: 'activity',
          domain: 'ssm',
          archived_at: null,
          updated_at: '2026-10-01T10:00:00Z',
        },
        {
          id: 'mod-2',
          title: 'Lucru cu foc deschis',
          module_group: 'dangerous_work',
          domain: 'su',
          archived_at: null,
          updated_at: '2026-10-02T10:00:00Z',
        },
      ],
      'GET /rest/v1/instruction_module_versions': () => [
        {
          id: 'ver-1b',
          module_id: 'mod-1',
          number: 2,
          body: {
            blocks: [
              { kind: 'heading', text: 'Reguli generale' },
              { kind: 'article', paragraphs: ['Se poartă ham.'] },
            ],
          },
          created_at: '2026-10-05T10:00:00Z',
        },
        {
          id: 'ver-1a',
          module_id: 'mod-1',
          number: 1,
          body: { blocks: [{ kind: 'article', paragraphs: ['Versiune veche.'] }] },
          created_at: '2026-10-01T10:00:00Z',
        },
        {
          id: 'ver-2',
          module_id: 'mod-2',
          number: 1,
          body: { blocks: [{ kind: 'article', paragraphs: ['Se emite permis de lucru cu foc.'] }] },
          created_at: '2026-10-02T10:00:00Z',
        },
      ],
      'GET /rest/v1/organizations': () => [
        {
          legal_name: 'Prevenire Plus S.R.L.',
          legal_representative_name: 'Olga Popescu',
          legal_representative_role: 'Administrator',
          fire_safety_technician_name: 'Mihai Ionescu',
          prints_branding: false,
        },
      ],
      'GET /rest/v1/evaluation_profiles': () => [
        {
          id: 'prof-1',
          name: 'Sudor atelier',
          archived_at: null,
          means_of_production: 'Aparat sudură',
          work_environment: 'Hală',
          exposure: '8 ore',
          updated_at: '2026-10-01T10:00:00Z',
          evaluation_profile_factors: [
            {
              id: 'fac-1',
              component: 'means_of_production',
              factor_group: 'Mecanici',
              description: 'Scântei și stropi metalici',
              gravity_class: 4,
              probability_class: 3,
              actions: 'Ecranare post',
              deadline: 'Permanent',
              responsible_person: 'Șef atelier',
              observations: null,
              sort_order: 0,
              created_at: '2026-10-01T10:00:00Z',
              updated_at: '2026-10-01T10:00:00Z',
              evaluation_profile_measures: [
                { id: 'm-1', kind: 'technical', description: 'Mască sudură', sort_order: 0 },
              ],
            },
          ],
        },
      ],
      'GET /rest/v1/test_questions': () => [
        {
          id: 'q-1',
          organization_id: null,
          domain: 'ssm',
          test: 'hiring',
          position: 1,
          text: 'Cine asigură EIP?',
          options: [
            { text: 'Angajatorul', correct: true },
            { text: 'Lucrătorul', correct: false },
          ],
          explanation: 'Conform Legii 319/2006.',
          citation: 'Legea 319/2006 art. 13',
          created_at: '2026-01-01T00:00:00Z',
        },
        {
          id: 'q-2',
          organization_id: testOrganizationId,
          domain: 'su',
          test: 'annual',
          position: 1,
          text: 'Care este numărul de urgență?',
          options: [
            { text: '112', correct: true },
            { text: '911', correct: false },
          ],
          explanation: null,
          citation: null,
          created_at: '2026-05-01T00:00:00Z',
        },
      ],
      'GET /rest/v1/test_question_hides': () => [{ question_id: 'q-1' }],
    });

    const listing = await listSliceFiles(
      deps,
      { sliceKind: 'library', clientId: null, folderName: null },
      makeExport(['library'])
    );

    expect(listing.files.map((file) => file.path)).toEqual([
      'Biblioteca/Evaluări de risc.csv',
      'Biblioteca/Instrucțiuni proprii SSM/Lucru la înălțime.docx',
      'Biblioteca/Instrucțiuni proprii SU/Lucru cu foc deschis.docx',
      'Biblioteca/Bancă de întrebări.csv',
    ]);

    const docxBytes = await listing.files
      .find((f) => f.path.endsWith('Lucru la înălțime.docx'))!
      .read();
    expect(docxBytes[0]).toBe(0x50);
    expect(docxBytes[1]).toBe(0x4b);

    const riskCsv = decodeCsv(
      await listing.files.find((f) => f.path.endsWith('Evaluări de risc.csv'))!.read()
    );
    expect(riskCsv).toContain('Sudor atelier');
    expect(riskCsv).toContain('Mască sudură');

    const testCsv = decodeCsv(
      await listing.files.find((f) => f.path.endsWith('Bancă de întrebări.csv'))!.read()
    );
    expect(testCsv).toContain('TASSM;1;Predefinită;Da;Cine asigură EIP?');
    expect(testCsv).toContain('TPSU;1;Proprie;Nu;Care este numărul de urgență?');
  });

  it('collects ITM reports: stored signed PDF + evidence when e-signed, and renders via PDF Worker only inside read() when signed by hand', async () => {
    const convertXlsx = vi.fn(async () => new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]).buffer);
    const pdfService = { convertXlsx } as unknown as PdfService;

    const frozenS1 = {
      semester: { year: 2026, half: 1 },
      format: 'timis',
      defaultFormat: 'timis',
      offeredFormats: ['timis', 'standard'],
      deadline: '2026-07-15',
      state: 'sent',
      sentOn: '2026-07-06',
      registrationNumber: 'ITM-TM-100',
      frozenAt: '2026-07-05T10:00:00Z',
      reportNumber: '12',
      reportDate: '2026-07-05',
      header: {
        organizationName: 'Prevenire Plus S.R.L.',
        countyCode: 'TM',
        locality: 'Timișoara',
        addressLine: 'Str. Test 1',
        postalCode: '300001',
        phone: '0722111222',
        email: 'office@exemplu.ro',
        cui: '12345678',
        tradeRegisterNumber: 'J35/1/2020',
        tradeRegisterDate: '2020-01-10',
        authorizationCertificateNumber: 'CERT-1',
        authorizationCertificateDate: '2020-02-01',
        legalRepresentativeName: 'Olga Popescu',
        legalRepresentativeRole: 'Administrator',
        headOfServiceName: 'Olga Popescu',
        missing: [],
      },
      rows: [],
      totals: {
        eventsYes: 0,
        eventsNo: 0,
        minorAccidents: 0,
        workAccidents: 0,
        commuteAccidents: 0,
        dangerousIncidents: 0,
        occupationalDiseases: 0,
        people: 0,
        hours: 0,
      },
    };

    const frozenS2 = {
      ...frozenS1,
      semester: { year: 2026, half: 2 },
      deadline: '2027-01-15',
      reportNumber: '25',
      reportDate: '2027-01-05',
    };

    const { deps, storageReads } = makeDeps(
      {
        'GET /rest/v1/itm_reports': () => [
          {
            id: 'rep-1',
            year: 2026,
            half: 1,
            format: 'timis',
            report_number: '12',
            report_date: '2026-07-05',
            overrides: { rows: {}, cells: {} },
            frozen: frozenS1,
            frozen_at: '2026-07-05T10:00:00Z',
            sent_on: '2026-07-06',
            itm_registration_number: 'ITM-TM-100',
            updated_at: '2026-07-06T10:00:00Z',
          },
          {
            id: 'rep-2',
            year: 2026,
            half: 2,
            format: 'timis',
            report_number: '25',
            report_date: '2027-01-05',
            overrides: { rows: {}, cells: {} },
            frozen: frozenS2,
            frozen_at: '2027-01-05T10:00:00Z',
            sent_on: '2027-01-06',
            itm_registration_number: 'ITM-TM-200',
            updated_at: '2027-01-06T10:00:00Z',
          },
        ],
        'GET /rest/v1/organizations': () => [{ county_code: 'TM' }],
        'GET /rest/v1/itm_report_signings': () => [
          {
            id: 'rsign-1',
            year: 2026,
            half: 1,
            round: 1,
            storage_path: `${testOrganizationId}/itm-reports/2026-1/signed.pdf`,
            updated_at: '2026-07-05T12:00:00Z',
          },
        ],
        'GET /rest/v1/itm_report_signatures': () => [
          {
            id: 'isig-1',
            organization_id: testOrganizationId,
            itm_report_signing_id: 'rsign-1',
            request_id: 'ireq-1',
            slot: 'legal_representative',
            signer_account_id: 'acc-owner',
            signer_name: 'Olga Popescu',
            signer_job_title: 'Administrator',
            channel: 'email',
            address: 'olga@exemplu.ro',
            code_sent_at: '2026-07-05T11:50:00Z',
            code_verified_at: '2026-07-05T11:51:00Z',
            signed_at: '2026-07-05T11:52:00Z',
            digest_before: '111',
            digest_after: '222',
            certificate_serial: 'AA11',
            client_ip: '1.1.1.1',
            user_agent: 'Browser',
            signing_session_id: 'sess-i1',
            created_at: '2026-07-05T11:52:00Z',
          },
          {
            id: 'isig-2',
            organization_id: testOrganizationId,
            itm_report_signing_id: 'rsign-1',
            request_id: 'ireq-2',
            slot: 'head_of_service',
            signer_account_id: 'acc-head',
            signer_name: 'Ion Ionescu',
            signer_job_title: 'Conducător serviciu extern',
            channel: 'email',
            address: 'ion@exemplu.ro',
            code_sent_at: '2026-07-05T11:53:00Z',
            code_verified_at: '2026-07-05T11:54:00Z',
            signed_at: '2026-07-05T11:55:00Z',
            digest_before: '222',
            digest_after: '333',
            certificate_serial: 'AA22',
            client_ip: '1.1.1.2',
            user_agent: 'Browser',
            signing_session_id: 'sess-i2',
            created_at: '2026-07-05T11:55:00Z',
          },
        ],
      },
      { PDF_CONVERSION: 'service', PDF: pdfService }
    );

    const listing = await listSliceFiles(
      deps,
      { sliceKind: 'itm_reports', clientId: null, folderName: null },
      makeExport(['itm_reports'])
    );

    expect(convertXlsx).not.toHaveBeenCalled();
    expect(storageReads).toEqual([]);
    expect([...listing.files.map((file) => file.path)].sort()).toEqual(
      [
        'Rapoarte ITM/Rapoarte ITM.csv',
        'Rapoarte ITM/S1 2026/raport-semestrial-itm-S1-2026.xlsx',
        'Rapoarte ITM/S1 2026/raport-semestrial-itm-S1-2026-semnat.pdf',
        'Rapoarte ITM/S1 2026/raport-semestrial-itm-S1-2026-dovezi-semnaturi.csv',
        'Rapoarte ITM/S2 2026/raport-semestrial-itm-S2-2026.xlsx',
        'Rapoarte ITM/S2 2026/raport-semestrial-itm-S2-2026.pdf',
      ].sort()
    );

    const summaryCsv = decodeCsv(
      await listing.files.find((f) => f.path === 'Rapoarte ITM/Rapoarte ITM.csv')!.read()
    );
    expect(summaryCsv).toContain('2026;S1;timis;12;2026-07-05;Trimis;2026-07-06;ITM-TM-100');
    expect(summaryCsv).toContain('2026;S2;timis;25;2027-01-05;Trimis;2027-01-06;ITM-TM-200');

    const xlsxBytes = await listing.files.find((f) => f.path.endsWith('S1-2026.xlsx'))!.read();
    expect(xlsxBytes[0]).toBe(0x50);
    expect(xlsxBytes[1]).toBe(0x4b);
    expect(convertXlsx).not.toHaveBeenCalled();

    await listing.files.find((f) => f.path.endsWith('S1-2026-semnat.pdf'))!.read();
    expect(storageReads).toEqual([`documents/${testOrganizationId}/itm-reports/2026-1/signed.pdf`]);

    const handSignedPdf = await listing.files.find((f) => f.path.endsWith('S2-2026.pdf'))!.read();
    expect(convertXlsx).toHaveBeenCalledTimes(1);
    expect(new TextDecoder().decode(handSignedPdf)).toBe('%PDF-');
  });

  it('renders an unsigned PDF when an ITM report has only one of two signature slots signed', async () => {
    const convertXlsx = vi.fn(async () => new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]).buffer);
    const pdfService = { convertXlsx } as unknown as PdfService;
    const frozenS1 = {
      semester: { year: 2026, half: 1 },
      format: 'timis',
      defaultFormat: 'timis',
      offeredFormats: ['timis', 'standard'],
      deadline: '2026-07-15',
      state: 'draft',
      sentOn: null,
      registrationNumber: null,
      frozenAt: '2026-07-05T10:00:00Z',
      reportNumber: '12',
      reportDate: '2026-07-05',
      header: {
        organizationName: 'Prevenire Plus S.R.L.',
        countyCode: 'TM',
        locality: 'Timișoara',
        addressLine: 'Str. Test 1',
        postalCode: '300001',
        phone: '0722111222',
        email: 'office@exemplu.ro',
        cui: '12345678',
        tradeRegisterNumber: 'J35/1/2020',
        tradeRegisterDate: '2020-01-10',
        authorizationCertificateNumber: 'CERT-1',
        authorizationCertificateDate: '2020-02-01',
        legalRepresentativeName: 'Olga Popescu',
        legalRepresentativeRole: 'Administrator',
        headOfServiceName: 'Ion Ionescu',
        missing: [],
      },
      rows: [],
      totals: {
        eventsYes: 0,
        eventsNo: 0,
        minorAccidents: 0,
        workAccidents: 0,
        commuteAccidents: 0,
        dangerousIncidents: 0,
        occupationalDiseases: 0,
        people: 0,
        hours: 0,
      },
    };

    const { deps, storageReads } = makeDeps(
      {
        'GET /rest/v1/itm_reports': () => [
          {
            id: 'rep-partial',
            year: 2026,
            half: 1,
            format: 'timis',
            report_number: '12',
            report_date: '2026-07-05',
            overrides: { rows: {}, cells: {} },
            frozen: frozenS1,
            frozen_at: '2026-07-05T10:00:00Z',
            sent_on: null,
            itm_registration_number: null,
            updated_at: '2026-07-06T10:00:00Z',
          },
        ],
        'GET /rest/v1/organizations': () => [{ county_code: 'TM' }],
        'GET /rest/v1/itm_report_signings': () => [
          {
            id: 'rsign-partial',
            year: 2026,
            half: 1,
            round: 1,
            storage_path: `${testOrganizationId}/itm-reports/2026-1/partial.pdf`,
            updated_at: '2026-07-05T12:00:00Z',
          },
        ],
        'GET /rest/v1/itm_report_signatures': () => [
          {
            id: 'isig-only-one',
            organization_id: testOrganizationId,
            itm_report_signing_id: 'rsign-partial',
            request_id: 'ireq-1',
            slot: 'legal_representative',
            signer_account_id: 'acc-owner',
            signer_name: 'Olga Popescu',
            signer_job_title: 'Administrator',
            channel: 'email',
            address: 'olga@exemplu.ro',
            code_sent_at: '2026-07-05T11:50:00Z',
            code_verified_at: '2026-07-05T11:51:00Z',
            signed_at: '2026-07-05T11:52:00Z',
            digest_before: '111',
            digest_after: '222',
            certificate_serial: 'AA11',
            client_ip: '1.1.1.1',
            user_agent: 'Browser',
            signing_session_id: 'sess-i1',
            created_at: '2026-07-05T11:52:00Z',
          },
        ],
      },
      { PDF_CONVERSION: 'service', PDF: pdfService }
    );

    const listing = await listSliceFiles(
      deps,
      { sliceKind: 'itm_reports', clientId: null, folderName: null },
      makeExport(['itm_reports'])
    );

    const paths = listing.files.map((file) => file.path);
    expect(paths).toContain('Rapoarte ITM/S1 2026/raport-semestrial-itm-S1-2026.pdf');
    expect(paths.some((p) => p.includes('-semnat.pdf'))).toBe(false);
    expect(paths.some((p) => p.includes('dovezi-semnaturi'))).toBe(false);
    const pdfBytes = await listing.files.find((f) => f.path.endsWith('S1-2026.pdf'))!.read();
    expect(convertXlsx).toHaveBeenCalledTimes(1);
    expect(storageReads).toEqual([]);
    expect(new TextDecoder().decode(pdfBytes)).toBe('%PDF-');
  });

  it('collects offers with data, contacts, notes, files, contract, and respects includeArchived', async () => {
    const activeLeadId = 'l1111111-0000-4000-8000-000000000001';
    const dupLeadId = 'l1111111-0000-4000-8000-000000000002';
    const archivedLeadId = 'l1111111-0000-4000-8000-000000000003';

    const allLeads = [
      {
        id: activeLeadId,
        legal_name: 'Alfa Construcții S.R.L.',
        cui: '100100',
        vat_payer: true,
        caen_code: '4120',
        trade_register_number: 'J12/1/2024',
        county_code: 'CJ',
        locality: 'Cluj-Napoca',
        address_line: 'Str. Nouă 5',
        legal_representative_name: 'Dan Pop',
        legal_representative_role: 'Administrator',
        declared_employee_count: 15,
        contact_name: 'Elena Marin',
        contact_email: 'elena@alfa.ro',
        contact_phone: '+40744000111',
        archived_at: null,
        created_at: '2026-11-01T10:00:00Z',
        updated_at: '2026-11-05T10:00:00Z',
      },
      {
        id: dupLeadId,
        legal_name: 'Alfa Construcții S.R.L.',
        cui: '200200',
        vat_payer: false,
        caen_code: null,
        trade_register_number: null,
        county_code: null,
        locality: null,
        address_line: null,
        legal_representative_name: null,
        legal_representative_role: null,
        declared_employee_count: 5,
        contact_name: null,
        contact_email: null,
        contact_phone: null,
        archived_at: null,
        created_at: '2026-11-02T10:00:00Z',
        updated_at: '2026-11-02T10:00:00Z',
      },
      {
        id: archivedLeadId,
        legal_name: 'Ofertă Arhivată S.R.L.',
        cui: '300300',
        vat_payer: false,
        caen_code: null,
        trade_register_number: null,
        county_code: null,
        locality: null,
        address_line: null,
        legal_representative_name: null,
        legal_representative_role: null,
        declared_employee_count: null,
        contact_name: null,
        contact_email: null,
        contact_phone: null,
        archived_at: '2026-11-10T10:00:00Z',
        created_at: '2026-10-01T10:00:00Z',
        updated_at: '2026-11-10T10:00:00Z',
      },
    ];

    const routes: UpstreamRoutes = {
      'GET /rest/v1/clients': (call) => {
        expect(call.url.searchParams.get('stage')).toBe('eq.lead');
        return call.url.searchParams.get('archived_at') === 'is.null'
          ? allLeads.filter((lead) => lead.archived_at === null)
          : allLeads;
      },
      'GET /rest/v1/client_owner_notes': () => [
        {
          client_id: activeLeadId,
          body: 'A cerut ofertă pentru 15 lucrători.',
          updated_at: '2026-11-06T10:00:00Z',
        },
      ],
      'GET /rest/v1/client_files': () => [
        {
          id: 'of-1',
          client_id: activeLeadId,
          original_file_name: 'propunere-pret.pdf',
          storage_path: 'org/lead/propunere.pdf',
          size_bytes: 900,
          updated_at: '2026-11-04T10:00:00Z',
        },
      ],
      'GET /rest/v1/service_contracts': () => [
        {
          client_id: activeLeadId,
          contract_number: 7,
          contract_date: '2026-11-05',
          start_date: '2026-12-01',
          duration_months: 12,
          renews_automatically: true,
        },
      ],
      'GET /rest/v1/client_documents': () => [
        {
          id: 'ocd-1',
          client_id: activeLeadId,
          type_key: 'service_contract',
          title: 'Contract de prestări servicii',
          decision_number: null,
          period: null,
          document_group: 'other',
          document_revisions: [
            {
              id: 'ocrev-1',
              revision: 1,
              status: 'draft',
              docx_path: 'org/lead/contract-draft.docx',
              pdf_path: null,
              generation_id: null,
              data_snapshot: null,
              edited_at: '2026-11-05T12:00:00Z',
              issued_at: null,
              created_at: '2026-11-05T11:00:00Z',
              document_generations: null,
              document_template_versions: null,
              document_signed_copies: null,
            },
          ],
        },
      ],
    };

    const { deps } = makeDeps(routes);
    const activeOnly = await listSliceFiles(
      deps,
      { sliceKind: 'offers', clientId: null, folderName: null },
      makeExport(['offers'], false)
    );
    expect([...activeOnly.files.map((file) => file.path)].sort()).toEqual(
      [
        'Oferte/Alfa Construcții S.R.L (100100)/Date ofertă.csv',
        'Oferte/Alfa Construcții S.R.L (100100)/Contract nr. 7 din 05.11.2026 - ciornă.docx',
        'Oferte/Alfa Construcții S.R.L (100100)/Fișiere/propunere-pret.pdf',
        'Oferte/Alfa Construcții S.R.L (200200)/Date ofertă.csv',
      ].sort()
    );

    const offerCsvFile = activeOnly.files.find(
      (f) => f.path === 'Oferte/Alfa Construcții S.R.L (100100)/Date ofertă.csv'
    )!;
    const offerCsv = decodeCsv(await offerCsvFile.read());
    expect(offerCsv).toContain('Elena Marin;elena@alfa.ro;+40744000111');
    expect(offerCsv).toContain('A cerut ofertă pentru 15 lucrători.');
    expect(offerCsv).toContain('2026-11-01 12:00:00');
    expect(offerCsv).not.toContain('T10:00:00');

    const { deps: depsWithArchived } = makeDeps(routes);
    const withArchived = await listSliceFiles(
      depsWithArchived,
      { sliceKind: 'offers', clientId: null, folderName: null },
      makeExport(['offers'], true)
    );
    expect(withArchived.files.map((file) => file.path)).toContain(
      'Oferte/Ofertă Arhivată S.R.L/Date ofertă.csv'
    );
  });

  it('reuses offer lead folders across continuations when an earlier colliding lead is removed', async () => {
    const lead1 = {
      id: 'l2222222-0000-4000-8000-000000000001',
      legal_name: 'Beta S.R.L.',
      cui: null,
      vat_payer: false,
      caen_code: null,
      trade_register_number: null,
      county_code: null,
      locality: null,
      address_line: null,
      legal_representative_name: null,
      legal_representative_role: null,
      declared_employee_count: null,
      contact_name: null,
      contact_email: null,
      contact_phone: null,
      archived_at: null,
      created_at: '2026-11-01T10:00:00Z',
      updated_at: '2026-11-01T10:00:00Z',
    };
    const lead2 = {
      ...lead1,
      id: 'l2222222-0000-4000-8000-000000000002',
    };
    let currentLeads = [lead1, lead2];
    const { deps } = makeDeps({
      'GET /rest/v1/clients': () => currentLeads,
      'GET /rest/v1/client_owner_notes': () => [],
      'GET /rest/v1/client_files': () => [
        {
          id: 'of-2',
          client_id: lead2.id,
          original_file_name: 'anexa.pdf',
          storage_path: 'org/lead/anexa.pdf',
          size_bytes: 500,
          updated_at: '2026-11-02T10:00:00Z',
        },
      ],
      'GET /rest/v1/service_contracts': () => [],
      'GET /rest/v1/client_documents': () => [],
    });

    const part0 = await listSliceFiles(
      deps,
      { sliceKind: 'offers', clientId: null, folderName: null },
      makeExport(['offers'], false)
    );
    expect(part0.folders).toEqual({
      [lead1.id]: 'Oferte/Beta S.R.L',
      [lead2.id]: 'Oferte/Beta S.R.L (2)',
    });
    const writtenInPart0 = part0.files.slice(0, 2);

    currentLeads = [lead2];
    const part1 = await listSliceFiles(
      deps,
      { sliceKind: 'offers', clientId: null, folderName: null },
      makeExport(['offers'], false),
      {
        afterKey: writtenInPart0[writtenInPart0.length - 1]!.key,
        folders: part0.folders,
        existingPaths: writtenInPart0.map((f) => f.path),
      }
    );

    expect(part1.files.map((file) => file.path)).toEqual(['Oferte/Beta S.R.L (2)/Date ofertă.csv']);
  });

  it('computes an unfrozen draft ITM report scoped to organizationId on all 10 queries when rendering on demand', async () => {
    const convertXlsx = vi.fn(async () => new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]).buffer);
    const pdfService = { convertXlsx } as unknown as PdfService;
    const scopedTables = new Map<string, string | null>();
    const recordOrgFilter =
      (table: string, param: 'id' | 'organization_id' = 'organization_id') =>
      (call: { url: URL }) => {
        scopedTables.set(table, call.url.searchParams.get(param));
        return [];
      };

    const { deps } = makeDeps(
      {
        'GET /rest/v1/itm_reports': () => [
          {
            id: 'rep-draft',
            year: 2026,
            half: 2,
            format: null,
            report_number: null,
            report_date: null,
            overrides: { rows: {}, cells: {} },
            frozen: null,
            frozen_at: null,
            sent_on: null,
            itm_registration_number: null,
            updated_at: '2026-12-18T10:00:00Z',
          },
        ],
        'GET /rest/v1/organizations': (call) => {
          scopedTables.set('organizations', call.url.searchParams.get('id'));
          return [
            {
              name: 'Prevenire Plus',
              legal_name: 'Prevenire Plus S.R.L.',
              county_code: 'TM',
              locality: 'Timișoara',
              address_line: 'Str. Test 1',
              postal_code: '300001',
              phone: '0722111222',
              email: 'office@exemplu.ro',
              cui: '12345678',
              trade_register_number: 'J35/1/2020',
              trade_register_date: '2020-01-10',
              authorization_certificate_number: 'CERT-1',
              authorization_certificate_date: '2020-02-01',
              legal_representative_name: 'Olga Popescu',
              legal_representative_role: 'Administrator',
              head_of_service_name: 'Olga Popescu',
            },
          ];
        },
        'GET /rest/v1/itm_report_signings': () => [],
        'GET /rest/v1/itm_report_signatures': () => [],
        'GET /rest/v1/organization_members': recordOrgFilter('organization_members'),
        'GET /rest/v1/clients': recordOrgFilter('clients'),
        'GET /rest/v1/employees': recordOrgFilter('employees'),
        'GET /rest/v1/trainings': recordOrgFilter('trainings'),
        'GET /rest/v1/test_results': recordOrgFilter('test_results'),
        'GET /rest/v1/client_documents': recordOrgFilter('client_documents'),
        'GET /rest/v1/employee_duty_acknowledgements': recordOrgFilter(
          'employee_duty_acknowledgements'
        ),
        'GET /rest/v1/work_accident_steps': recordOrgFilter('work_accident_steps'),
        'GET /rest/v1/work_accident_cases': recordOrgFilter('work_accident_cases'),
      },
      { PDF_CONVERSION: 'service', PDF: pdfService }
    );

    const listing = await listSliceFiles(
      deps,
      { sliceKind: 'itm_reports', clientId: null, folderName: null },
      makeExport(['itm_reports'])
    );
    expect([...listing.files.map((file) => file.path)].sort()).toEqual(
      [
        'Rapoarte ITM/Rapoarte ITM.csv',
        'Rapoarte ITM/S2 2026/raport-semestrial-itm-S2-2026.xlsx',
        'Rapoarte ITM/S2 2026/raport-semestrial-itm-S2-2026.pdf',
      ].sort()
    );
    expect(convertXlsx).not.toHaveBeenCalled();

    const pdfBytes = await listing.files.find((f) => f.path.endsWith('S2-2026.pdf'))!.read();
    expect(convertXlsx).toHaveBeenCalledTimes(1);
    expect(new TextDecoder().decode(pdfBytes)).toBe('%PDF-');

    const expectedTables = [
      'organizations',
      'organization_members',
      'clients',
      'employees',
      'trainings',
      'test_results',
      'client_documents',
      'employee_duty_acknowledgements',
      'work_accident_steps',
      'work_accident_cases',
    ];
    expect([...scopedTables.keys()].sort()).toEqual([...expectedTables].sort());
    for (const table of expectedTables) {
      expect(scopedTables.get(table), `missing organization filter on ${table}`).toBe(
        `eq.${testOrganizationId}`
      );
    }
  });
});
