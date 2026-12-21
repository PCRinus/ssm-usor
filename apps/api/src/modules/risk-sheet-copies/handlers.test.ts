import { readFileSync } from 'node:fs';

import {
  apiErrorResponseSchema,
  clientRiskSheetCopiesResponseSchema,
  employeeRiskSheetCopyResponseSchema,
} from '@ssm-usor/contracts';
import { documentText } from '@ssm-usor/document-engine';
import { templatesUrl } from '@ssm-usor/document-engine/template-store';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { ApiEnv } from '../../lib/env';
import { apiRequest } from '../../test/request';
import {
  callsTo,
  mockUpstream,
  stubFetch,
  testEnv,
  type UpstreamRoutes,
} from '../../test/upstream';
import { officeId, workshopId } from '../documents/context.fixture';
import context from '../documents/context.snapshot.json';

const clientId = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d';
const employeeId = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
const copyPath = `/clients/${clientId}/employees/${employeeId}/risk-factor-sheet`;
const copiesPath = `/clients/${clientId}/risk-factor-sheet-copies`;

const { branding, issueDate, client, provider, specialist, riskFactorSheets } = context;
const snapshot = { branding, issueDate, client, provider, specialist, riskFactorSheets };
const [sheet, otherSheet] = riskFactorSheets.sheets;

const convertDocx = vi.fn<(docx: ArrayBuffer) => Promise<ArrayBuffer>>();
const convertDocuments = vi.fn<(files: ArrayBuffer[]) => Promise<ArrayBuffer>>();
const withConverter = {
  ...testEnv(),
  PDF_CONVERSION: 'service',
  PDF: {
    convertDocx,
    convertDocuments,
    convertForm: convertDocx,
    mergePdfs: convertDocuments,
    convertXlsx: convertDocx,
  },
} as ApiEnv['Bindings'];

const employeeRow = {
  id: employeeId,
  last_name: 'Popescu',
  first_name: 'Ion',
  cnp: '1850314080018',
  birth_date: null,
  qualification: null,
  job_title: 'Operator la mașini-unelte',
  commute_minutes: 25,
  status: 'active',
  job_positions: { id: sheet!.positionId, name: sheet!.post },
  client_workplaces: null,
};
const clientRow = {
  legal_name: 'Fabrica Sigma SRL',
  legal_representative_name: 'Maria NOUA',
  legal_representative_role: 'Director',
  county_code: 'CJ',
  locality: 'Turda',
  address_line: 'Str. Nouă nr. 1',
  contact_phone: '0722 000 111',
  caen_code: '2562',
  archived_at: null,
};
const workplace = (id: string) => ({
  id,
  name: 'Atelier',
  is_registered_office: false,
  archived_at: null,
});
const elsewhere = workplace('99999999-2a6b-4c3d-8e7f-000000000000');
const workplaceRows = [
  {
    id: workshopId,
    name: 'Atelier Ghiroda',
    is_registered_office: false,
    office_has_activity: true,
  },
  { id: officeId, name: 'Sediu social', is_registered_office: true, office_has_activity: true },
];
const newPost = { id: '99999999-2a6b-4c3d-8e7f-1a2b3c4d5e6f', name: 'Sudor' };
const issuedDocument = {
  document_revisions: [
    { data_snapshot: snapshot, document_generations: { issue_date: '2026-11-24' } },
  ],
};

const templatePath = 'document-templates/built-in/worker_risk_factor_sheet/v1.docx';

function upstream(overrides: UpstreamRoutes = {}): UpstreamRoutes {
  return {
    '/rest/v1/clients': () => [clientRow],
    '/rest/v1/client_workplaces': () => workplaceRows,
    '/rest/v1/client_documents': () => [issuedDocument],
    '/rest/v1/employees': () => [employeeRow],
    '/rest/v1/document_templates': () => [
      {
        type_key: 'worker_risk_factor_sheet',
        title: 'Fișa pentru medicina muncii',
        document_template_versions: [
          {
            id: 'v1',
            version: 1,
            storage_path: 'built-in/worker_risk_factor_sheet/v1.docx',
          },
        ],
      },
    ],
    [`POST /storage/v1/object/sign/${templatePath}`]: () => ({
      signedURL: `/object/sign/${templatePath}?t=1`,
    }),
    [`GET /storage/v1/object/sign/${templatePath}`]: () =>
      new Response(readFileSync(new URL('fisa_medicina_muncii.docx', templatesUrl))),
    ...overrides,
  };
}

const plain = (docx: ArrayBuffer) => documentText(new Uint8Array(docx)).replaceAll(' ', ' ');
const reasonOf = async (response: Response) => {
  expect(response.status).toBe(409);
  return apiErrorResponseSchema.parse(await response.json()).reason;
};

stubFetch();

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  for (const convert of [convertDocx, convertDocuments]) {
    convert.mockReset();
    convert.mockImplementation(async () => new TextEncoder().encode('%PDF-1.7 copy').buffer);
  }
});

describe('GET …/risk-factor-sheet', () => {
  const copyOf = async (overrides: UpstreamRoutes = {}) => {
    mockUpstream(upstream(overrides));
    const response = await apiRequest(copyPath, {});
    expect(response.status).toBe(200);
    return employeeRiskSheetCopyResponseSchema.parse(await response.json());
  };

  it('is ready for a current worker whose post the issued document 14 has', async () => {
    expect(await copyOf()).toEqual({
      ready: true,
      reasons: [],
      requestReasons: [],
      issueDate: '2026-11-24',
      ionizingRadiation: false,
    });
    const [documents] = callsTo('/rest/v1/client_documents');
    expect(documents!.url.searchParams.get('client_id')).toBe(`eq.${clientId}`);
    expect(documents!.url.searchParams.get('type_key')).toBe('eq.risk_factor_sheets');
    expect(documents!.url.searchParams.get('document_revisions.status')).toBe('eq.issued');
  });

  it.each([
    ['nothing generated', []],
    ['a draft alone', [{ document_revisions: [] }]],
  ])('has no copy with %s', async (_, documents) => {
    expect(await copyOf({ '/rest/v1/client_documents': () => documents })).toEqual({
      ready: false,
      reasons: ['risk_sheets_not_issued'],
      requestReasons: [],
      issueDate: null,
      ionizingRadiation: false,
    });
  });

  it('names every reason at once', async () => {
    const copy = await copyOf({
      '/rest/v1/clients': () => [{ ...clientRow, archived_at: '2026-11-30T10:00:00Z' }],
      '/rest/v1/employees': () => [
        { ...employeeRow, status: 'terminated', cnp: null, job_positions: newPost },
      ],
    });
    expect(copy).toMatchObject({
      ready: false,
      reasons: [
        'client_archived',
        'employee_terminated',
        'risk_sheet_post_not_issued',
        'employee_cnp_missing',
      ],
    });
  });

  it('waits for a new document 14 once the worker moved to a workplace their sheet does not describe', async () => {
    const at = (client_workplaces: unknown) =>
      copyOf({ '/rest/v1/employees': () => [{ ...employeeRow, client_workplaces }] });
    expect((await at(elsewhere)).reasons).toEqual(['risk_sheet_workplace_not_issued']);
    expect((await at(workplace(sheet!.workplaceIds[0]!))).reasons).toEqual([]);
  });

  it('says when the copy prints the special part of ionizing radiation blank', async () => {
    const exposed = { ...sheet, ionizingExposure: true };
    const copy = await copyOf({
      '/rest/v1/client_documents': () => [
        {
          document_revisions: [
            {
              ...issuedDocument.document_revisions[0],
              data_snapshot: {
                ...snapshot,
                riskFactorSheets: { ...riskFactorSheets, sheets: [exposed, otherSheet] },
              },
            },
          ],
        },
      ],
    });
    expect(copy).toMatchObject({ ready: true, ionizingRadiation: true });
  });

  it('counts a worker without a workplace where document 14 does', async () => {
    expect((await copyOf()).reasons).toEqual([]);
    expect(sheet!.workplaceIds).toEqual([officeId]);
    const idleOffice = workplaceRows.map((row) => ({ ...row, office_has_activity: false }));
    const copy = await copyOf({ '/rest/v1/client_workplaces': () => idleOffice });
    expect(copy.reasons).toEqual(['risk_sheet_workplace_not_issued']);
    const [workplaces] = callsTo('/rest/v1/client_workplaces');
    expect(Object.fromEntries(workplaces!.url.searchParams)).toMatchObject({
      client_id: `eq.${clientId}`,
      archived_at: 'is.null',
    });
  });

  it('waits until someone says whether the worker commutes', async () => {
    const at = (commute_minutes: number | null) =>
      copyOf({ '/rest/v1/employees': () => [{ ...employeeRow, commute_minutes }] });
    expect((await at(null)).reasons).toEqual(['employee_commute_missing']);
    expect((await at(0)).reasons).toEqual([]);
  });

  it('waits for the worker to move from an archived workplace, which no sheet describes', async () => {
    const archived = { ...workplace(sheet!.workplaceIds[0]!), archived_at: '2026-12-01T10:00:00Z' };
    const copy = await copyOf({
      '/rest/v1/employees': () => [{ ...employeeRow, client_workplaces: archived }],
    });
    expect(copy.reasons).toEqual(['employee_workplace_archived']);
  });

  it('waits for what it prints of the client today, every rubric filled in', async () => {
    const copy = await copyOf({
      '/rest/v1/clients': () => [
        {
          ...clientRow,
          locality: null,
          contact_phone: ' ',
          legal_representative_role: null,
        },
      ],
    });
    expect(copy.reasons).toEqual([
      'client_address_missing',
      'client_phone_missing',
      'client_representative_missing',
    ]);
  });

  it('keeps the CAEN code apart, which only the exam request prints', async () => {
    const copy = await copyOf({ '/rest/v1/clients': () => [{ ...clientRow, caen_code: null }] });
    expect(copy).toMatchObject({
      ready: true,
      reasons: [],
      requestReasons: ['client_caen_missing'],
    });
  });

  it('asks for document 14 again once the form has a field its sheets do not answer', async () => {
    const earlier = { ...sheet, noise: undefined };
    const copy = await copyOf({
      '/rest/v1/client_documents': () => [
        {
          document_revisions: [
            {
              ...issuedDocument.document_revisions[0],
              data_snapshot: {
                ...snapshot,
                riskFactorSheets: { ...riskFactorSheets, sheets: [earlier] },
              },
            },
          ],
        },
      ],
    });
    expect(copy.reasons).toEqual(['risk_sheets_form_changed']);
  });

  it('is not found for an archived employee or one of another client', async () => {
    mockUpstream(upstream({ '/rest/v1/employees': () => [] }));
    expect((await apiRequest(copyPath, {})).status).toBe(404);
    const [employees] = callsTo('/rest/v1/employees');
    expect(Object.fromEntries(employees!.url.searchParams)).toMatchObject({
      id: `eq.${employeeId}`,
      client_id: `eq.${clientId}`,
      archived_at: 'is.null',
    });
  });
});

describe('GET …/risk-factor-sheet/word and /pdf', () => {
  it("prints the post's issued sheet with the worker's lines, and the request at hiring", async () => {
    mockUpstream(upstream());
    const response = await apiRequest(`${copyPath}/word?exam=hiring`, {});
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Disposition')).toContain(
      'filename="Fisa-medicina-muncii-Popescu-Ion.docx"'
    );
    const text = plain(await response.arrayBuffer());
    expect(text).toContain('NUMELE ȘI PRENUMELE LUCRĂTORULUI: POPESCU Ion');
    expect(text).toContain('CNP: 1850314080018');
    expect(text).toContain('câte ore/zi? 50 de minute');
    expect(text).toContain(sheet!.operations);
    expect(text).not.toContain(otherSheet!.operations);
    expect(text).toContain('Cod CAEN și domeniu de activitate: 2562');
    expect(text).toContain('ANGAJARE ☒');
    expect(text).toContain('în funcția: Operator la mașini-unelte');
  });

  it.each([true, false])(
    'prints the SSM Ușor line as the organization has it today (%s), not as document 14 did',
    async (prints) => {
      mockUpstream(
        upstream({
          '/rest/v1/clients': () => [{ ...clientRow, organizations: { prints_branding: prints } }],
          '/rest/v1/client_documents': () => [
            {
              document_revisions: [
                {
                  ...issuedDocument.document_revisions[0],
                  data_snapshot: { ...snapshot, branding: !prints },
                },
              ],
            },
          ],
        })
      );
      const response = await apiRequest(`${copyPath}/word?exam=hiring`, {});
      const text = plain(await response.arrayBuffer());
      expect(text.includes('Document generat cu SSM Ușor')).toBe(prints);
    }
  );

  it("ticks „nu” for a worker who does not commute, and names a worker's place without one", async () => {
    const welder = {
      ...employeeRow,
      commute_minutes: 0,
      job_positions: { id: otherSheet!.positionId, name: otherSheet!.post },
    };
    mockUpstream(upstream({ '/rest/v1/employees': () => [welder] }));
    const text = plain(await (await apiRequest(`${copyPath}/word?exam=hiring`, {})).arrayBuffer());
    expect(text).toContain('NAVETĂ: da ☐, câte ore/zi? —; nu ☒');
    expect(text).toContain('la locul de muncă: Sediu social');
  });

  it('names the employer as it is today, not as document 14 printed it', async () => {
    mockUpstream(upstream());
    const response = await apiRequest(`${copyPath}/word?exam=hiring`, {});
    const text = plain(await response.arrayBuffer());
    expect(text).toContain('Subsemnatul/a Maria NOUA');
    expect(text).toContain('Turda, județul Cluj, Str. Nouă nr. 1');
    expect(text).toContain('0722 000 111');
    expect(text).not.toContain(client.representativeName);
  });

  it.each([
    ['exam=periodic', false],
    ['exam=periodic&withRequest=true', true],
    ['exam=workplace_change&withRequest=false', true],
  ])('for %s, the exam request is there: %s', async (query, requested) => {
    mockUpstream(upstream());
    const response = await apiRequest(`${copyPath}/pdf?${query}`, {}, withConverter);
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('application/pdf');
    const text = plain(convertDocx.mock.calls[0]![0]);
    expect(text.includes('solicit examen medical')).toBe(requested);
  });

  it.each([
    ['exam=periodic', 200],
    ['exam=periodic&withRequest=true', 409],
    ['exam=hiring', 409],
    ['exam=workplace_change&withRequest=false', 409],
  ])('without a CAEN code, for %s, answers %s', async (query, status) => {
    mockUpstream(upstream({ '/rest/v1/clients': () => [{ ...clientRow, caen_code: null }] }));
    const response = await apiRequest(`${copyPath}/word?${query}`, {});
    expect(response.status).toBe(status);
    if (status === 409) expect(await reasonOf(response)).toBe('client_caen_missing');
  });

  it('refuses without an exam, and with the first reason that stands', async () => {
    mockUpstream(upstream({ '/rest/v1/employees': () => [{ ...employeeRow, cnp: null }] }));
    expect((await apiRequest(`${copyPath}/word`, {})).status).toBe(400);
    expect(await reasonOf(await apiRequest(`${copyPath}/word?exam=periodic`, {}))).toBe(
      'employee_cnp_missing'
    );
  });
});

describe('GET …/risk-factor-sheet-copies', () => {
  const ana = { ...employeeRow, id: '7c9e6679-7425-40de-944b-e07fc1f90ae8', first_name: 'Ana' };
  const withoutCnp = { ...ana, cnp: null };
  const newcomer = { ...ana, job_positions: newPost };

  it('counts the copies and says who is left out and why', async () => {
    mockUpstream(upstream({ '/rest/v1/employees': () => [employeeRow, withoutCnp, newcomer] }));
    const response = await apiRequest(copiesPath, {});
    const left = { id: ana.id, lastName: 'Popescu', firstName: 'Ana' };
    expect(clientRiskSheetCopiesResponseSchema.parse(await response.json())).toEqual({
      reasons: [],
      requestReasons: [],
      issueDate: '2026-11-24',
      readyCount: 1,
      ionizingRadiation: false,
      leftOut: [
        {
          employee: left,
          jobPosition: employeeRow.job_positions,
          reasons: ['employee_cnp_missing'],
        },
        { employee: left, jobPosition: newPost, reasons: ['risk_sheet_post_not_issued'] },
      ],
    });
    const [employees] = callsTo('/rest/v1/employees');
    expect(Object.fromEntries(employees!.url.searchParams)).toMatchObject({
      client_id: `eq.${clientId}`,
      status: 'eq.active',
      archived_at: 'is.null',
    });
  });

  it('names nobody while the client has no issued document 14', async () => {
    mockUpstream(upstream({ '/rest/v1/client_documents': () => [] }));
    const response = await apiRequest(copiesPath, {});
    expect(await response.json()).toEqual({
      reasons: ['risk_sheets_not_issued'],
      requestReasons: [],
      issueDate: null,
      readyCount: 0,
      ionizingRadiation: false,
      leftOut: [],
    });
    expect(await reasonOf(await apiRequest(`${copiesPath}/pdf`, {}, withConverter))).toBe(
      'risk_sheets_not_issued'
    );
  });

  it('names nobody while the client has no phone to print', async () => {
    mockUpstream(upstream({ '/rest/v1/clients': () => [{ ...clientRow, contact_phone: null }] }));
    const response = await apiRequest(copiesPath, {});
    expect(await response.json()).toMatchObject({
      reasons: ['client_phone_missing'],
      readyCount: 0,
    });
    expect(await reasonOf(await apiRequest(`${copiesPath}/pdf`, {}, withConverter))).toBe(
      'client_phone_missing'
    );
  });

  it('prints the copies of everyone ready, in one PDF for the periodic exam', async () => {
    const workers = Array.from({ length: 51 }, (_, index) => ({
      ...employeeRow,
      first_name: `Ion ${index}`,
    }));
    mockUpstream(upstream({ '/rest/v1/employees': () => [...workers, withoutCnp] }));
    const response = await apiRequest(`${copiesPath}/pdf`, {}, withConverter);
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Disposition')).toContain(
      'filename="Fabrica Sigma SRL - fisele pentru medicina muncii.pdf"'
    );
    const texts = convertDocuments.mock.calls[0]![0].map(plain);
    expect(texts.map((text) => text.match(/LUCRĂTORULUI: POPESCU Ion/g)?.length)).toEqual([50, 1]);
    expect(texts.join('')).not.toContain('solicit examen medical');
    expect(callsTo('/rest/v1/document_templates')).toHaveLength(1);
    expect(callsTo(`/storage/v1/object/sign/${templatePath}`)).toHaveLength(2);
  });

  it("prints each worker's own post", async () => {
    const other = {
      ...ana,
      last_name: 'Rusu',
      job_positions: { id: otherSheet!.positionId, name: otherSheet!.post },
    };
    mockUpstream(upstream({ '/rest/v1/employees': () => [employeeRow, other] }));
    await apiRequest(`${copiesPath}/pdf`, {}, withConverter);
    const [first, second] = plain(convertDocx.mock.calls[0]![0]).split('RUSU Ana');
    expect(first).toContain(sheet!.operations);
    expect(first).not.toContain(otherSheet!.operations);
    expect(second).toContain(otherSheet!.operations);
    expect(second).not.toContain(sheet!.operations);
  });

  it('prints the periodic copies without a CAEN code, and refuses them with the requests', async () => {
    mockUpstream(upstream({ '/rest/v1/clients': () => [{ ...clientRow, caen_code: null }] }));
    expect(await (await apiRequest(copiesPath, {})).json()).toMatchObject({
      reasons: [],
      requestReasons: ['client_caen_missing'],
      readyCount: 1,
    });
    expect((await apiRequest(`${copiesPath}/pdf`, {}, withConverter)).status).toBe(200);
    expect(
      await reasonOf(await apiRequest(`${copiesPath}/pdf?withRequest=true`, {}, withConverter))
    ).toBe('client_caen_missing');
  });

  it('refuses a file with nobody in it', async () => {
    mockUpstream(upstream({ '/rest/v1/employees': () => [withoutCnp] }));
    expect(await reasonOf(await apiRequest(`${copiesPath}/pdf`, {}, withConverter))).toBe(
      'no_risk_sheet_copies'
    );
  });
});
