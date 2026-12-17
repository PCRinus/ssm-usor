import { describe, expect, it } from 'vitest';

import {
  fileBackupManifestSchema,
  fileBackupMessageSchema,
  fileBackupRetirementSchema,
} from './backups';

const organizationId = '11111111-0000-4000-8000-000000000001';
const client = 'c1c1c1c1-0000-4000-8000-000000000001';
const file = 'f1f1f1f1-0000-4000-8000-000000000001';
const versionId = '9a9a9a9a-0000-4000-8000-000000000001';
const sourceId = '12345678-0000-4000-8000-000000000001';
const statement = `${client}/work-accidents/${file}/statements/${sourceId}`;
const manifest = {
  organizationId,
  versionId,
  sourceId,
  fileRole: 'signed-sheet',
  revision: 2,
  bucket: 'documents',
  path: `${organizationId}/signed-sheets/${client}/${file}/ssm-1/v2-abcde123.pdf`,
  sha256: 'a'.repeat(64),
  sizeBytes: 12345,
  contentType: 'application/pdf',
  committedAt: '2026-12-16T08:30:00Z',
};

describe('file backup messages', () => {
  it('only carries the committed version ID', () => {
    expect(fileBackupMessageSchema.parse({ versionId })).toEqual({ versionId });
    expect(fileBackupMessageSchema.safeParse({ versionId, path: manifest.path }).success).toBe(
      false
    );
    expect(fileBackupMessageSchema.safeParse({ versionId, organizationId }).success).toBe(false);
    expect(fileBackupMessageSchema.safeParse({ versionId: 'latest' }).success).toBe(false);
  });
});

describe('file backup manifests', () => {
  it('preserves the ledger identity across a JSON round trip', () => {
    expect(fileBackupManifestSchema.parse(JSON.parse(JSON.stringify(manifest)))).toEqual(manifest);
  });

  it('keeps the identity of a draft when the storage naming convention changes', () => {
    const draft = {
      ...manifest,
      fileRole: 'draft-word',
      path: `${organizationId}/${client}/${file}/${versionId}.docx`,
    };
    expect(fileBackupManifestSchema.parse(draft)).toEqual(draft);
  });

  it('limits each agreement to the employee and employer signatures', () => {
    const agreement = {
      ...manifest,
      fileRole: 'signing-agreement',
      path: `${organizationId}/signing-agreements/${client}/${file}/v1-abcde123.pdf`,
      revision: 1,
    };
    expect(fileBackupManifestSchema.parse(agreement)).toEqual(agreement);
    expect(fileBackupManifestSchema.safeParse({ ...agreement, revision: 3 }).success).toBe(false);
  });

  it('can recover the frozen ITM report named by the first signature digest', () => {
    const frozen = {
      ...manifest,
      fileRole: 'itm-report',
      revision: 1,
      path: `${organizationId}/itm-reports/2026-2/${file}-v1.pdf`,
    };
    expect(fileBackupManifestSchema.parse(frozen)).toEqual(frozen);
  });

  it.each([
    ['documents', 'test-sheet', `test-sheets/${client}/${file}/${sourceId}/v2-abcde123.pdf`],
    ['documents', 'signing-agreement', `signing-agreements/${client}/${file}/v2-abcde123.pdf`],
    ['documents', 'itm-report', `itm-reports/2026-2/${sourceId}-v2-abcde123.pdf`],
    [
      'documents',
      'evacuation-plan',
      `${client}/evacuation-plans/${file}/${sourceId}/${versionId}.pdf`,
    ],
    ['documents', 'draft-word', `${client}/${file}/1.docx`],
    ['documents', 'draft-pdf', `${client}/${file}/1.pdf`],
    ['documents', 'issued-word', `${client}/${file}/1.docx`],
    ['documents', 'issued-pdf', `${client}/${file}/1.pdf`],
    ['documents', 'signed-copy', `${client}/${file}/1.signed.pdf`],
    ['client-files', 'client-file', `${client}/${sourceId}.pdf`],
    ['client-files', 'accident-evidence', `${client}/work-accidents/${file}/${sourceId}`],
    ['billing-invoices', 'invoice', 'TEST-42.pdf'],
    ...['signed', 'typed-copy', 'attested-original'].map((role) => [
      'work-accident-statements',
      role,
      `${statement}/${role}-abcde123.pdf`,
    ]),
  ])('accepts %s / %s', (bucket, fileRole, path) => {
    const record = {
      ...manifest,
      bucket,
      fileRole,
      revision: bucket === 'billing-invoices' || bucket === 'client-files' ? 1 : 2,
      sourceId: fileRole === 'invoice' ? 'in_42' : sourceId,
      path: organizationId + '/' + path,
    };
    expect(fileBackupManifestSchema.parse(record)).toEqual(record);
  });

  const paper = {
    ...manifest,
    bucket: 'work-accident-statements',
    fileRole: 'paper-original',
    revision: 1,
    contentType: 'image/jpeg',
    path: `${organizationId}/${statement}/paper-original-0123456789abcdef0123456789abcdef`,
  };

  it('accepts a single paper original at its immutable upload path', () => {
    expect(fileBackupManifestSchema.parse(paper)).toEqual(paper);
  });

  it.each([
    { revision: 2 },
    { sourceId: file },
    { contentType: 'image/svg+xml' },
    { sizeBytes: 26214401 },
    { path: `${organizationId}/${statement}/id-photo` },
    { path: `${organizationId}/${statement}/paper-original` },
    { path: `${paper.path}/id-photo` },
    { path: paper.path.slice(0, -1) },
    { path: paper.path + '.pdf' },
  ])('rejects invalid paper original metadata %o', (changes) => {
    expect(fileBackupManifestSchema.safeParse({ ...paper, ...changes }).success).toBe(false);
  });

  it.each([
    'id-photo',
    'other.pdf',
    '../paper-original',
    'id-photo/signed-abcde123.pdf',
    'typed-copy-abcde123.pdf',
  ])('excludes statement attachment %s from signed originals', (name) => {
    expect(
      fileBackupManifestSchema.safeParse({
        ...manifest,
        bucket: 'work-accident-statements',
        fileRole: 'signed',
        path: `${organizationId}/${statement}/${name}`,
      }).success
    ).toBe(false);
  });

  it.each([
    { organizationId: client },
    { bucket: 'imports' },
    { bucket: 'import-copies' },
    { bucket: 'document-templates' },
    { bucket: 'instruction-modules' },
    { bucket: 'client-files' },
    { sourceId: 'latest' },
    { fileRole: 'other' },
    { fileRole: 'invoice' },
    {
      bucket: 'work-accident-statements',
      fileRole: 'id-photo',
      path: `${organizationId}/${statement}/id-photo`,
    },
    {
      bucket: 'client-files',
      fileRole: 'client-file',
      path: `${organizationId}/${client}/${sourceId}.pdf`,
    },
    {
      bucket: 'billing-invoices',
      fileRole: 'invoice',
      sourceId: 'in_42',
      path: organizationId + '/TEST-42.pdf',
    },
    { revision: 0 },
    { path: organizationId },
    { path: organizationId + '/folder/' },
    { path: organizationId + '/folder/other.pdf?token=secret' },
    { path: organizationId + '/../other.pdf' },
    { path: organizationId + '/%2e%2e/other.pdf' },
    { path: organizationId + '//other.pdf' },
    { sha256: 'bad' },
    { sha256: 'x'.repeat(64) },
    { sizeBytes: 0 },
    { contentType: ' ' },
    { committedAt: 'yesterday' },
    { signedUrl: 'https://example.test' },
    { retiredAt: manifest.committedAt },
  ])('refuses invalid or unexpected source metadata %o', (change) => {
    expect(fileBackupManifestSchema.safeParse({ ...manifest, ...change }).success).toBe(false);
  });
});

describe('file retirement', () => {
  it.each(['replaced', 'deleted'])('identifies only the %s version of a reused path', (reason) => {
    const draft = {
      ...manifest,
      fileRole: 'draft-word',
      path: `${organizationId}/${client}/${file}/1.docx`,
    };
    const next = { ...draft, revision: 3, versionId: '9a9a9a9a-0000-4000-8000-000000000002' };
    const inventory = [next, draft].map((entry) => fileBackupManifestSchema.parse(entry));
    const event = fileBackupRetirementSchema.parse({
      organizationId,
      versionId,
      reason,
      retiredAt: '2026-12-17T00:00:00Z',
    });
    expect(
      inventory.filter(
        (entry) =>
          entry.organizationId === event.organizationId && entry.versionId === event.versionId
      )
    ).toEqual([draft]);
    expect(fileBackupRetirementSchema.safeParse({ ...event, path: draft.path }).success).toBe(
      false
    );
  });
});
