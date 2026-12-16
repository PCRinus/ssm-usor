import type { ItmReport } from '@ssm-usor/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { adminClient } from '../../lib/admin-db';
import type { DataClient } from '../../lib/db';
import { ApiError } from '../../lib/errors';
import { sha256 } from '../../lib/hash';
import {
  callsTo,
  databaseError,
  routeUpstream,
  stubFetch,
  testEnv,
  testSecretKey,
  type UpstreamRoutes,
} from '../../test/upstream';
import {
  applyItmReportSignature,
  readItmReportSigning,
  readSignedItmReport,
  startItmReportSigning,
  type StartSigningDeps,
} from './signing';

const renderForSigning = vi.hoisted(() => vi.fn());
vi.mock('./render', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./render')>()),
  renderItmReportForSigning: renderForSigning,
}));
vi.mock('./compute', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./compute')>()),
  toItmReportDocument: (report: unknown) => report,
}));

const env = testEnv({ SUPABASE_SECRET_KEY: testSecretKey });
const db = adminClient(env) as unknown as DataClient;
const organizationId = '3b1d6d2a-1d4e-4d7b-9a40-8e3a7c1b2f10';
const ownerId = '0f7c8d96-479c-47b3-b49e-01f4555a0221';
const holderId = 'a1111111-1111-4111-8111-111111111111';
const headId = 'b2222222-2222-4222-8222-222222222222';
const signingId = 'c3333333-3333-4333-8333-333333333333';
const semester = { year: 2026, half: 2 } as const;
const folder = `${organizationId}/itm-reports/2026-2/`;

const members = [
  { user_id: holderId, full_name: 'Maria Popescu', email: 'maria@safety.example' },
  { user_id: headId, full_name: 'Ion Ionescu', email: 'ion@safety.example' },
];

const bytes = (text: string) => new TextEncoder().encode(text);

const files = {
  readDocument: vi.fn<(path: string) => Promise<Uint8Array>>(),
  writeDocument: vi.fn<(path: string, bytes: Uint8Array) => Promise<void>>(),
  removeDocument: vi.fn<(path: string) => Promise<void>>(),
  readTemplate: vi.fn<(path: string) => Promise<Uint8Array>>(),
};

const signer = {
  prepareSheet: vi.fn(),
  addSignatureFields: vi.fn(),
  fillFields: vi.fn(),
  beginSignature: vi.fn(),
  finishSignature: vi.fn(),
  validate: vi.fn(),
  stampPages: vi.fn(),
};

const mock = (routes: UpstreamRoutes) =>
  routeUpstream(routes, {
    '/rest/v1/rpc/organization_member_list': () => members,
    '/rest/v1/organizations': () => [
      { legal_representative_name: 'Maria Popescu', head_of_service_user_id: headId },
    ],
  });

stubFetch();

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  for (const each of [...Object.values(files), ...Object.values(signer), renderForSigning]) {
    each.mockReset();
  }
  files.writeDocument.mockResolvedValue(undefined);
  files.removeDocument.mockResolvedValue(undefined);
  renderForSigning.mockResolvedValue(bytes('%PDF fields').buffer);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('startItmReportSigning', () => {
  const report = { reportNumber: '12', signing: null } as unknown as ItmReport;
  const enqueue = vi.fn();
  beforeEach(() => {
    enqueue.mockClear();
  });
  const deps = (): StartSigningDeps => ({
    enqueue,
    db,
    admin: adminClient(env),
    files,
    services: { readWordTemplate: vi.fn(), pdf: null },
    signer,
  });
  const start = (confirmed: ('legal_representative' | 'head_of_service')[]) =>
    startItmReportSigning(deps(), {
      organizationId,
      startedBy: ownerId,
      semester,
      updatedAt: '2027-01-05T10:00:00.000000+00:00',
      report,
      confirmed,
    });

  it('stores the PDF under the semester and requests each confirmed slot of its member', async () => {
    const versionId = '989daab4-45f2-4c33-8c09-53f906536522';
    mock({
      '/rest/v1/rpc/start_itm_report_signing': () => ({
        committed: true,
        backup_version_id: versionId,
      }),
    });

    await start(['legal_representative', 'head_of_service']);

    expect(renderForSigning.mock.calls[0]![0]).toBe(report);
    const [path, pdf] = files.writeDocument.mock.calls[0]!;
    expect(path).toMatch(new RegExp(`^${folder}[0-9a-f-]{36}-v1\\.pdf$`));
    expect(new TextDecoder().decode(pdf)).toBe('%PDF fields');
    const [rpc] = callsTo('/rest/v1/rpc/start_itm_report_signing');
    expect(rpc!.secret).toBe(true);
    expect(rpc!.body).toEqual({
      p_organization_id: organizationId,
      p_started_by: ownerId,
      p_year: 2026,
      p_half: 2,
      p_updated_at: '2027-01-05T10:00:00.000000+00:00',
      p_frozen: { reportNumber: '12' },
      p_signing_id: path.slice(folder.length, -7),
      p_storage_path: path,
      p_size_bytes: pdf.byteLength,
      p_digest: await sha256('%PDF fields'),
      p_requests: [
        { slot: 'legal_representative', signer_account_id: holderId },
        { slot: 'head_of_service', signer_account_id: headId },
      ],
    });
    expect(files.removeDocument).not.toHaveBeenCalled();
    expect(enqueue).toHaveBeenCalledExactlyOnceWith(versionId);
  });

  it('never discards a frozen PDF after a lost response, even if a retry is refused', async () => {
    let calls = 0;
    mock({
      '/rest/v1/rpc/start_itm_report_signing': () =>
        ++calls === 1
          ? new Response(null, { status: 504 })
          : databaseError('ITM04', 'itm_report_changed'),
    });
    await expect(start(['head_of_service'])).rejects.toMatchObject({
      reason: 'itm_report_changed',
    });
    const attempts = callsTo('/rest/v1/rpc/start_itm_report_signing');
    expect(attempts).toHaveLength(2);
    expect(attempts[1]!.body).toEqual(attempts[0]!.body);
    expect(files.writeDocument).toHaveBeenCalledOnce();
    expect(files.removeDocument).not.toHaveBeenCalled();
    expect(enqueue).not.toHaveBeenCalled();
  });

  it('refuses a confirmed slot nobody matches, before drawing anything', async () => {
    mock({
      '/rest/v1/organizations': () => [
        { legal_representative_name: 'Elena Dumitru', head_of_service_user_id: headId },
      ],
    });

    const refusal = await start(['legal_representative']).catch((error: unknown) => error);

    expect(refusal).toMatchObject({ reason: 'itm_report_slot_unmatched' });
    expect(renderForSigning).not.toHaveBeenCalled();
    expect(files.writeDocument).not.toHaveBeenCalled();
  });

  it('removes the stored PDF when the database refuses the start', async () => {
    mock({
      '/rest/v1/rpc/start_itm_report_signing': () =>
        databaseError('ITM04', 'itm_report_changed', 400),
    });

    const refusal = await start(['head_of_service']).catch((error: unknown) => error);

    expect(refusal).toMatchObject({ reason: 'itm_report_changed' });
    expect(files.removeDocument).toHaveBeenCalledWith(files.writeDocument.mock.calls[0]![0]);
  });

  it('starts nothing without the signing service', async () => {
    mock({});

    const refusal = await startItmReportSigning(
      { ...deps(), signer: null },
      {
        organizationId,
        startedBy: ownerId,
        semester,
        updatedAt: null,
        report,
        confirmed: ['head_of_service'],
      }
    ).catch((error: unknown) => error);

    expect(refusal).toMatchObject({ reason: 'signer_unavailable' });
    expect(callsTo('/rest/v1/rpc/start_itm_report_signing')).toHaveLength(0);
  });
});

describe('readItmReportSigning', () => {
  it('leaves a slot without a live request to paper, and is complete when nothing is pending', async () => {
    mock({
      '/rest/v1/itm_report_signings': () => [
        {
          id: signingId,
          round: 1,
          started_at: '2027-01-08T09:00:00+00:00',
          signature_requests: [
            { slot: 'head_of_service', state: 'signed', signer_account_id: headId },
            { slot: 'legal_representative', state: 'void', signer_account_id: holderId },
          ],
          itm_report_signatures: [
            {
              slot: 'head_of_service',
              signer_account_id: headId,
              signer_name: 'Ion Ionescu',
              signed_at: '2027-01-09T10:00:00+00:00',
            },
          ],
        },
      ],
    });

    const signing = await readItmReportSigning(db, organizationId, semester);

    expect(signing).toEqual({
      round: 1,
      startedAt: '2027-01-08T09:00:00.000Z',
      complete: true,
      slots: [
        { slot: 'legal_representative', state: 'paper', signer: null, signedAt: null },
        {
          slot: 'head_of_service',
          state: 'signed',
          signer: { accountId: headId, name: 'Ion Ionescu' },
          signedAt: '2027-01-09T10:00:00.000Z',
        },
      ],
    });
    expect(callsTo('/rest/v1/rpc/organization_member_list')).toHaveLength(0);
  });
});

describe('applyItmReportSignature', () => {
  const round = async (overrides: Record<string, unknown> = {}) => ({
    id: signingId,
    organization_id: organizationId,
    year: 2026,
    half: 2,
    version: 1,
    storage_path: `${folder}first-v1.pdf`,
    digest: await sha256('%PDF fields'),
    certified_at: null,
    voided_at: null,
    ...overrides,
  });
  const sign = vi.fn(async () => new ArrayBuffer(8));
  const finalize = vi.fn(async () => true);
  const apply = () =>
    applyItmReportSignature(
      {
        admin: adminClient(env),
        sheets: {
          files,
          pdf: null,
          signer,
          now: () => new Date('2027-01-09T10:00:00Z'),
        },
      },
      signingId,
      'head_of_service',
      { certificatePem: 'CERT', chainPem: ['CA'], name: 'Ion Ionescu' },
      sign,
      finalize
    );

  beforeEach(() => {
    files.readDocument.mockResolvedValue(bytes('%PDF fields'));
    signer.beginSignature.mockResolvedValue({
      toSign: new ArrayBuffer(4),
      prepared: new ArrayBuffer(4),
      sessionToken: 't',
    });
    signer.finishSignature.mockResolvedValue(bytes('%PDF signed').buffer);
  });

  it("signs the slot's field, certifying the first signature, as the round's next version", async () => {
    const first = await round();
    mock({
      'GET /rest/v1/itm_report_signings': () => [first],
    });

    const result = await apply();

    expect(signer.beginSignature.mock.calls[0]![1]).toMatchObject({
      field: 'itm_sig_head_of_service',
      certify: true,
      lockFields: [],
      reason: 'Raportul semestrial către ITM: Conducătorul serviciului extern',
      appearanceLines: ['Ion Ionescu', 'semnat electronic', '09.01.2027'],
    });
    const [next] = files.writeDocument.mock.calls[0]!;
    expect(next).toMatch(new RegExp(`^${folder}${signingId}-v2-[0-9a-f]{8}\\.pdf$`));
    expect(finalize).toHaveBeenCalledWith({
      documentId: signingId,
      version: 1,
      path: next,
      sizeBytes: 11,
      digestBefore: first.digest,
      digestAfter: await sha256('%PDF signed'),
      signedAt: new Date('2027-01-09T10:00:00Z'),
    });
    expect(callsTo('/rest/v1/itm_report_signings', 'PATCH')).toHaveLength(0);
    expect(result).toMatchObject({
      digestBefore: first.digest,
      digestAfter: await sha256('%PDF signed'),
      version: 2,
    });
  });

  it('only approves a later signature, leaving the certification as it was', async () => {
    const later = await round({ certified_at: '2027-01-09T09:00:00+00:00' });
    mock({
      'GET /rest/v1/itm_report_signings': () => [later],
    });

    await apply();

    expect(signer.beginSignature.mock.calls[0]![1]).toMatchObject({ certify: false });
    expect(finalize).toHaveBeenCalledTimes(1);
  });

  it('signs nothing on a round voided since the request was issued', async () => {
    mock({
      'GET /rest/v1/itm_report_signings': async () => [
        await round({ voided_at: '2027-01-09T08:00:00+00:00' }),
      ],
    });

    const refusal = await apply().catch((error: unknown) => error);

    expect(refusal).toMatchObject({ reason: 'request_not_pending' });
    expect(signer.beginSignature).not.toHaveBeenCalled();
  });
});

describe('readSignedItmReport', () => {
  it('answers 404 when no round is under way', async () => {
    mock({ '/rest/v1/itm_report_signings': () => [] });

    const refusal = await readSignedItmReport(db, files, organizationId, semester).catch(
      (error: unknown) => error
    );

    expect(refusal).toBeInstanceOf(ApiError);
    expect(refusal).toMatchObject({ code: 'not_found', reason: 'itm_report_not_signing' });
  });

  it('refuses a file that does not match its digest', async () => {
    mock({
      '/rest/v1/itm_report_signings': async () => [
        { storage_path: `${folder}a.pdf`, digest: await sha256('%PDF other') },
      ],
    });
    files.readDocument.mockResolvedValue(bytes('%PDF signed'));

    const refusal = await readSignedItmReport(db, files, organizationId, semester).catch(
      (error: unknown) => error
    );

    expect(refusal).toMatchObject({ code: 'internal_error' });
  });

  it("reads the live round's current version", async () => {
    mock({
      '/rest/v1/itm_report_signings': async () => [
        { storage_path: `${folder}a-v3.pdf`, digest: await sha256('%PDF signed') },
      ],
    });
    files.readDocument.mockResolvedValue(bytes('%PDF signed'));

    const pdf = await readSignedItmReport(db, files, organizationId, semester);

    expect(new TextDecoder().decode(pdf)).toBe('%PDF signed');
    expect(files.readDocument).toHaveBeenCalledWith(`${folder}a-v3.pdf`);
    const query = callsTo('/rest/v1/itm_report_signings')[0]!.url.searchParams;
    expect(Object.fromEntries(query)).toMatchObject({
      organization_id: `eq.${organizationId}`,
      year: 'eq.2026',
      half: 'eq.2',
      voided_at: 'is.null',
    });
  });
});
