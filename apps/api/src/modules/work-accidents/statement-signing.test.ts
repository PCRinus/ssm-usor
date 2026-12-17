import { workAccidentStatementFieldNames as fields } from '@ssm-usor/contracts';
import type { Context } from 'hono';
import { PDFDocument } from 'pdf-lib';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { ApiEnv } from '../../lib/env';
import { ApiError } from '../../lib/errors';
import { sha256 } from '../../lib/hash';
import { signField } from '../../lib/pdf-signing';
import {
  callsTo,
  databaseError,
  routeUpstream,
  stubFetch,
  testEnv,
  testSecretKey,
  type UpstreamRoutes,
} from '../../test/upstream';
import type { createSigningIdentities } from '../signing/identities';
import { loadedStatement } from './statement.fixture';
import { drawStatement, loadStatement, statementContext } from './statement-document';
import { signStatement, statementDigest } from './statement-signing';

const publication = '/rest/v1/rpc/finalize_statement_signature';
const committed = { committed: true, backup_version_id: null, attested_backup_version_id: null };
const objectId = crypto.randomUUID();
const attestedObjectId = crypto.randomUUID();
const files = {
  readStatementObject: vi.fn<(path: string) => Promise<Uint8Array>>(),
  writeStatementObject: vi.fn<(path: string, bytes: Uint8Array, type: string) => Promise<string>>(),
  removeStatementObjects: vi.fn<(paths: string[]) => Promise<void>>(),
};
const signer = {
  prepareSheet: vi.fn(async (pdf: ArrayBuffer) => pdf),
  fillFields: vi.fn<(pdf: ArrayBuffer, values: Record<string, string>) => Promise<ArrayBuffer>>(
    async (pdf) => pdf
  ),
  beginSignature: vi.fn(),
  finishSignature: vi.fn(),
};
const pdf = { convertForm: vi.fn<(docx: Uint8Array) => Promise<Uint8Array>>() };

vi.mock('../../lib/files', async (original) => ({
  ...(await original<typeof import('../../lib/files')>()),
  adminFileStore: () => files,
}));
vi.mock('../../lib/pdf-signing', async (original) => ({
  ...(await original<typeof import('../../lib/pdf-signing')>()),
  pdfSigningServices: () => ({
    files: { readTemplate: vi.fn() },
    pdf,
    signer,
    now: () => new Date(),
  }),
  signField: vi.fn(async (_signer: unknown, bytes: Uint8Array, options: { field: string }) =>
    new TextEncoder().encode(`${options.field} over ${bytes.length} bytes`)
  ),
}));
vi.mock('./statement-document', async (original) => ({
  ...(await original<typeof import('./statement-document')>()),
  loadStatement: vi.fn(),
  drawStatement: vi.fn(),
}));

stubFetch();

const c = {
  env: testEnv({ SUPABASE_SECRET_KEY: testSecretKey }),
  get: () => undefined,
} as unknown as Context<ApiEnv>;
const identities = {
  chainPem: ['CA'],
  identityFor: async () => ({ certificatePem: 'CERT', certificateSerial: '0a1b' }),
  signWithIdentity: async () => new ArrayBuffer(64),
} as unknown as Awaited<ReturnType<typeof createSigningIdentities>>;
const session = {
  id: '5e5e5e5e-0000-4000-8000-000000000001',
  accountId: '0f7c8d96-479c-47b3-b49e-01f4555a0221',
  place: 'portal' as const,
  participantId: null,
  channel: 'email' as const,
  address: 'ioana.patrascu@example.test',
  codeSentAt: new Date(),
  expiresAt: new Date(Date.now() + 600_000),
  attempts: 0,
  verifiedAt: new Date(),
  clientIp: null,
  userAgent: null,
};

async function formPdf(fieldNames: string[]) {
  const document = await PDFDocument.create();
  document.addPage();
  const form = document.getForm();
  for (const name of fieldNames) form.createTextField(name);
  return document.save();
}

const reasonOf = (promise: Promise<unknown>) =>
  promise.then(
    () => null,
    (error: unknown) => (error instanceof ApiError ? error.reason : error)
  );

const fileName = (path: string) => path.split('/').at(-1);

afterEach(() => vi.useRealTimers());

beforeEach(async () => {
  vi.clearAllMocks();
  files.writeStatementObject.mockImplementation(async (path) =>
    path.includes('/attested-original-') ? attestedObjectId : objectId
  );
  files.removeStatementObjects.mockResolvedValue(undefined);
  pdf.convertForm.mockResolvedValue(await formPdf([fields.declarant, fields.attestation]));
  vi.mocked(drawStatement).mockImplementation(async (_admin, _read, context) => ({
    docx: new Uint8Array([1]),
    digest: await sha256(new TextEncoder().encode(JSON.stringify(context))),
  }));
});

function upstream(routes: UpstreamRoutes) {
  routeUpstream({
    '/rest/v1/clients': () => [{ archived_at: null }],
    '/rest/v1/employee_signing_agreements': () => [
      {
        state: 'signed_electronically',
        text_version: 2,
        storage_path: 'agreement.pdf',
        employee_signed_at: '2026-12-01T09:00:00Z',
        employer_signed_at: '2026-12-02T09:00:00Z',
        employee_signing_agreement_renewals: null,
      },
    ],
    ...routes,
  });
}

describe('the declarant’s signature', () => {
  const declarant = { statementId: loadedStatement().id, party: 'declarant' as const };

  it('refuses to draw a CI statement for signing without a series', async () => {
    vi.mocked(loadStatement).mockResolvedValue(loadedStatement({ id_document_series: ' ' }));
    expect(await reasonOf(statementDigest(c, { ...declarant, signerName: 'Ioana Pătrașcu' }))).toBe(
      'statement_fields_missing'
    );
    expect(drawStatement).not.toHaveBeenCalled();
  });

  it('keeps a possibly committed statement when the database gateway times out', async () => {
    vi.mocked(loadStatement).mockResolvedValue(loadedStatement());
    upstream({
      [publication]: () => new Response(null, { status: 504 }),
    });
    const signerName = 'Ioana Pătrașcu';
    const digest = await statementDigest(c, { ...declarant, signerName });
    await expect(
      signStatement(c, identities, {
        ...declarant,
        signerName,
        accountName: signerName,
        digest,
        session,
        clientIp: null,
        userAgent: null,
      })
    ).rejects.toThrow();
    expect(files.writeStatementObject).toHaveBeenCalledOnce();
    expect(files.removeStatementObjects).not.toHaveBeenCalled();
  });

  it('names each attempt’s file apart, so a failed attempt leaves nothing in the way', async () => {
    vi.mocked(loadStatement).mockResolvedValue(loadedStatement());
    let attempts = 0;
    upstream({
      [publication]: () => {
        attempts += 1;
        return attempts === 1 ? databaseError('57014', 'canceling statement') : committed;
      },
    });
    const digest = await statementDigest(c, { ...declarant, signerName: 'Ioana Pătrașcu' });
    const input = {
      ...declarant,
      signerName: 'Ioana Pătrașcu',
      accountName: 'Ioana Pătrașcu',
      digest,
      session,
      clientIp: null,
      userAgent: null,
    };

    await expect(signStatement(c, identities, input)).rejects.toThrow();
    const [failed] = files.writeStatementObject.mock.calls[0]!;
    expect(fileName(failed)).toMatch(/^signed-[0-9a-f]{8}\.pdf$/);
    expect(files.removeStatementObjects).toHaveBeenCalledWith([failed]);

    await signStatement(c, identities, input);
    const [retried] = files.writeStatementObject.mock.calls[1]!;
    expect(fileName(retried)).toMatch(/^signed-[0-9a-f]{8}\.pdf$/);
    expect(retried).not.toBe(failed);
    const evidence = callsTo(publication, 'POST');
    const bytes = files.writeStatementObject.mock.calls[1]![1];
    expect(evidence[1]!.body).toMatchObject({
      p_session_digest: digest,
      p_evidence: {
        storage_path: retried,
        object_id: objectId,
        size_bytes: bytes.byteLength,
        digest_after: await sha256(bytes),
        attested_original_size_bytes: null,
        attested_original_object_id: null,
      },
    });
  });

  it('refuses to draw a statement with an annex 14 box left blank', async () => {
    vi.mocked(loadStatement).mockResolvedValue(loadedStatement({ parent_one_first_name: null }));
    upstream({});

    expect(await reasonOf(statementDigest(c, { ...declarant, signerName: 'Ioana Pătrașcu' }))).toBe(
      'statement_fields_missing'
    );
    expect(drawStatement).not.toHaveBeenCalled();
  });
});

describe('filing a statement signed in the portal', () => {
  const filing = { statementId: loadedStatement().id, party: 'commission_member' as const };
  const signed = loadedStatement({ state: 'signed', form: 'commission' });

  async function signedOriginal(routes: UpstreamRoutes = {}) {
    const bytes = await formPdf([fields.declarant, fields.attestation, fields.attestationDate]);
    const digestAfter = await sha256(bytes);
    vi.mocked(loadStatement).mockResolvedValue(signed);
    upstream({
      'GET /rest/v1/work_accident_statement_signatures': () => [
        {
          printed_data: statementContext(loadedStatement()),
          signed_at: '2026-12-05T09:00:00Z',
          digest_after: digestAfter,
          storage_path: `${signed.storage_prefix}/signed-0a1b2c3d.pdf`,
        },
      ],
      [publication]: () => committed,
      ...routes,
    });
    files.readStatementObject.mockResolvedValue(bytes);
  }

  async function fileStatement(context = c) {
    const signerName = 'Daniela Popescu';
    const digest = await statementDigest(context, { ...filing, signerName });
    return signStatement(context, identities, {
      ...filing,
      signerName,
      accountName: signerName,
      digest,
      session: { ...session, place: 'app' },
      clientIp: null,
      userAgent: null,
    });
  }

  it.each(['production', 'non-prod'] as const)(
    'retries both PDFs together and sends only committed version IDs in %s',
    async (environment) => {
      const copy = crypto.randomUUID();
      const attestation = crypto.randomUUID();
      const send = vi.fn().mockRejectedValue(new Error('queue unavailable'));
      let attempts = 0;
      await signedOriginal({
        [publication]: () =>
          ++attempts === 1
            ? new Response(null, { status: 504 })
            : { committed: true, backup_version_id: copy, attested_backup_version_id: attestation },
      });
      const context = {
        env: { ...c.env, ENVIRONMENT: environment, FILE_BACKUPS: { send } },
        get: (name: string) => (name === 'user' ? { id: session.accountId } : undefined),
      } as unknown as Context<ApiEnv>;
      await fileStatement(context);
      const writes = callsTo(publication, 'POST');
      expect(writes).toHaveLength(2);
      expect(writes[1]!.body).toEqual(writes[0]!.body);
      expect(writes[1]!.headers.get('x-audit-actor')).toBe(session.accountId);
      expect(files.writeStatementObject).toHaveBeenCalledTimes(2);
      const [copyPath, copyBytes] = files.writeStatementObject.mock.calls[0]!;
      const [originalPath, originalBytes] = files.writeStatementObject.mock.calls[1]!;
      expect(writes[0]!.body).toMatchObject({
        p_evidence: {
          storage_path: copyPath,
          object_id: objectId,
          size_bytes: copyBytes.byteLength,
          digest_after: await sha256(copyBytes),
          attested_original_path: originalPath,
          attested_original_object_id: attestedObjectId,
          attested_original_size_bytes: originalBytes.byteLength,
          attested_original_digest: await sha256(originalBytes),
        },
      });
      expect(files.removeStatementObjects).not.toHaveBeenCalled();
      expect(send.mock.calls).toEqual(
        environment === 'production' ? [[{ versionId: copy }], [{ versionId: attestation }]] : []
      );
    }
  );

  it('keeps both files if a rejection follows an inconclusive request', async () => {
    let calls = 0;
    await signedOriginal({
      [publication]: () =>
        ++calls === 1
          ? new Response(null, { status: 504 })
          : databaseError('WAS03', 'statement_not_awaiting'),
    });
    expect(await reasonOf(fileStatement())).toBe('statement_not_awaiting');
    expect(calls).toBe(2);
    expect(files.removeStatementObjects).not.toHaveBeenCalled();
  });

  it.each([
    ['WAS08', 'statement_form_outdated'],
    ['WAS09', 'statement_changed'],
    ['WAS03', 'statement_not_awaiting'],
  ])('discards only the rejected filing attempt on %s', async (code, reason) => {
    await signedOriginal({ [publication]: () => databaseError(code, reason) });
    expect(await reasonOf(fileStatement())).toBe(reason);
    expect(files.removeStatementObjects).toHaveBeenCalledWith(
      files.writeStatementObject.mock.calls.map(([path]) => path)
    );
  });

  it('discards just its own copy when the attestation upload fails', async () => {
    await signedOriginal();
    files.writeStatementObject
      .mockResolvedValueOnce(objectId)
      .mockRejectedValueOnce(new Error('duplicate'));
    await expect(fileStatement()).rejects.toThrow('duplicate');
    expect(files.removeStatementObjects).toHaveBeenCalledWith([
      files.writeStatementObject.mock.calls[0]![0],
    ]);
    expect(callsTo(publication, 'POST')).toHaveLength(0);
  });

  it.each([
    ['2026-12-05T21:59:59Z', '2026-12-05', '05.12.2026', '2026-12-05T22:00:01Z'],
    ['2026-12-05T22:00:01Z', '2026-12-06', '06.12.2026', '2026-12-05T22:00:03Z'],
    ['2026-12-06T00:00:01Z', '2026-12-06', '06.12.2026', '2026-12-06T00:00:03Z'],
  ])(
    'dates both documents in Bucharest when filing starts at %s',
    async (filedAt, day, printed, renderedAt) => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date(filedAt));
      await signedOriginal();
      const digest = await statementDigest(c, { ...filing, signerName: 'Daniela Popescu' });
      pdf.convertForm.mockImplementationOnce(async () => {
        vi.setSystemTime(new Date(renderedAt));
        return formPdf([fields.member]);
      });

      await signStatement(c, identities, {
        ...filing,
        signerName: 'Daniela Popescu',
        accountName: 'Daniela Popescu',
        digest,
        session: { ...session, place: 'app' as const },
        clientIp: null,
        userAgent: null,
      });

      expect(signer.fillFields).toHaveBeenCalledWith(expect.anything(), {
        [fields.attestationDate]: printed,
      });
      const attestation = vi
        .mocked(signField)
        .mock.calls.findIndex(([, , options]) => options.field === fields.attestation);
      expect(signer.fillFields.mock.invocationCallOrder[0]!).toBeLessThan(
        vi.mocked(signField).mock.invocationCallOrder[attestation]!
      );
      const copy = vi.mocked(drawStatement).mock.calls.at(-1)![2];
      expect(copy.statement!.takenOn).toBe(day);
      const written = files.writeStatementObject.mock.calls.map(([path]) => fileName(path));
      expect(written).toEqual([
        expect.stringMatching(/^typed-copy-[0-9a-f]{8}\.pdf$/),
        expect.stringMatching(/^attested-original-[0-9a-f]{8}\.pdf$/),
      ]);
    }
  );

  it('files a minor-route statement as statement_taker and refuses an outdated form', async () => {
    const base = loadedStatement();
    const minorSigned = loadedStatement({
      state: 'signed',
      form: 'minor',
      work_accident_cases: { ...base.work_accident_cases, suggested_route: 'minor' },
    });
    const bytes = await formPdf([fields.declarant, fields.attestation, fields.attestationDate]);
    const digestAfter = await sha256(bytes);
    vi.mocked(loadStatement).mockResolvedValue(minorSigned);
    upstream({
      'GET /rest/v1/work_accident_statement_signatures': () => [
        {
          printed_data: statementContext(minorSigned),
          signed_at: '2026-12-05T09:00:00Z',
          digest_after: digestAfter,
          storage_path: `${minorSigned.storage_prefix}/signed-0a1b2c3d.pdf`,
        },
      ],
      [publication]: () => committed,
    });
    files.readStatementObject.mockResolvedValue(bytes);
    pdf.convertForm.mockResolvedValue(await formPdf([fields.member]));

    const digest = await statementDigest(c, {
      statementId: minorSigned.id,
      party: 'statement_taker',
      signerName: 'Daniela Popescu',
    });
    await signStatement(c, identities, {
      statementId: minorSigned.id,
      party: 'statement_taker',
      signerName: 'Daniela Popescu',
      accountName: 'Daniela Popescu',
      digest,
      session: { ...session, place: 'app' as const },
      clientIp: null,
      userAgent: null,
    });
    const [evidence] = callsTo(publication, 'POST');
    expect(evidence!.body).toMatchObject({
      p_evidence: { party: 'statement_taker', document: 'typed_copy' },
    });

    const outdated = loadedStatement({
      state: 'signed',
      form: 'minor',
      work_accident_cases: { ...base.work_accident_cases, suggested_route: 'commission' },
    });
    vi.mocked(loadStatement).mockResolvedValue(outdated);
    expect(
      await reasonOf(
        statementDigest(c, {
          statementId: outdated.id,
          party: 'commission_member',
          signerName: 'Daniela Popescu',
        })
      )
    ).toBe('statement_form_outdated');
  });
});

describe('the art. 134 declaration', () => {
  const declaration = loadedStatement({
    role: 'medical_declaration',
    parent_one_first_name: null,
    id_document_type: null,
  });
  const declarant = { statementId: declaration.id, party: 'declarant' as const };

  it('keeps the form and Bucharest date from the code request when signed after midnight', async () => {
    vi.mocked(loadStatement).mockResolvedValue(declaration);
    pdf.convertForm.mockResolvedValue(await formPdf([fields.declarant]));
    upstream({ [publication]: () => committed });
    const codeSentAt = new Date('2026-12-08T21:58:00Z');
    const signedAt = new Date('2026-12-08T22:01:00Z');
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(codeSentAt);
    const digest = await statementDigest(
      c,
      { ...declarant, signerName: 'Ioana Pătrașcu' },
      codeSentAt
    );
    vi.setSystemTime(signedAt);

    await signStatement(c, identities, {
      ...declarant,
      signerName: 'Ioana Pătrașcu',
      accountName: 'Ioana Pătrașcu',
      digest,
      session: { ...session, codeSentAt, verifiedAt: signedAt },
      clientIp: null,
      userAgent: null,
    });

    const types = vi.mocked(drawStatement).mock.calls.map(([, , , type]) => type);
    expect(new Set(types)).toEqual(new Set(['accident_medical_declaration']));
    expect(signer.prepareSheet).toHaveBeenCalledWith(expect.anything(), [fields.declarant]);
    const [evidence] = callsTo(publication, 'POST');
    const printed = (
      evidence!.body as { p_evidence: { printed_data: { statement: Record<string, unknown> } } }
    ).p_evidence.printed_data.statement;
    expect(printed.declarant).toMatchObject({
      lastName: 'Pătrașcu',
      cnp: null,
      domicile: null,
      identityDocument: null,
      fatherFirstName: null,
    });
    expect(printed.takenOn).toBe('2026-12-08');
    expect(evidence!.body).toMatchObject({ p_evidence: { signed_at: signedAt.toISOString() } });
  });

  it('is never filed by a commission member', async () => {
    vi.mocked(loadStatement).mockResolvedValue({ ...declaration, state: 'signed' });
    upstream({});

    expect(
      await reasonOf(
        statementDigest(c, {
          statementId: declaration.id,
          party: 'commission_member',
          signerName: 'Daniela Popescu',
        })
      )
    ).toBe('statement_not_awaiting');
    expect(drawStatement).not.toHaveBeenCalled();
  });
});
