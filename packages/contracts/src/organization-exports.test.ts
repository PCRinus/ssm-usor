import { describe, expect, it } from 'vitest';

import {
  createOrganizationExportRequestSchema,
  currentOrganizationExportResponseSchema,
  defaultOrganizationExportKinds,
  organizationExportDownloadSchema,
  organizationExportKindLabels,
  organizationExportKinds,
  organizationExportSchema,
} from './organization-exports';

const exportId = '11111111-1111-4111-8111-111111111111';
const requestedAt = '2026-12-20T12:00:00Z';

describe('organizationExportKinds', () => {
  it('lists the nine kinds in order with their Romanian labels', () => {
    expect(organizationExportKinds.map((kind) => organizationExportKindLabels[kind])).toEqual([
      'Documentația clienților',
      'Lucrătorii',
      'Fișierele încărcate',
      'Accidentele de muncă',
      'Rapoartele ITM',
      'Biblioteca ta',
      'Planurile de evacuare',
      'Facturile',
      'Ofertele',
    ]);
  });

  it('ticks every kind except offers by default', () => {
    expect(defaultOrganizationExportKinds).toEqual(
      organizationExportKinds.filter((kind) => kind !== 'offers')
    );
    expect(defaultOrganizationExportKinds).not.toContain('offers');
  });
});

describe('createOrganizationExportRequestSchema', () => {
  it('defaults includeArchived to false when omitted', () => {
    const parsed = createOrganizationExportRequestSchema.parse({
      kinds: [...defaultOrganizationExportKinds],
    });
    expect(parsed).toEqual({
      kinds: [...defaultOrganizationExportKinds],
      includeArchived: false,
    });
  });

  it('accepts includeArchived true and a single kind', () => {
    const parsed = createOrganizationExportRequestSchema.parse({
      kinds: ['offers'],
      includeArchived: true,
    });
    expect(parsed).toEqual({ kinds: ['offers'], includeArchived: true });
  });

  it('requires at least one kind', () => {
    expect(createOrganizationExportRequestSchema.safeParse({ kinds: [] }).success).toBe(false);
  });

  it('rejects duplicate or unknown kinds', () => {
    expect(
      createOrganizationExportRequestSchema.safeParse({
        kinds: ['employees', 'employees'],
      }).success
    ).toBe(false);
    expect(
      createOrganizationExportRequestSchema.safeParse({
        kinds: ['unknown_kind'],
      }).success
    ).toBe(false);
  });
});

describe('organizationExportSchema', () => {
  const base = {
    id: exportId,
    choice: { kinds: ['client_documentation', 'employees'], includeArchived: false },
    requestedByName: 'Maria Popescu',
    requestedByMe: false,
    requestedAt,
  };

  it('accepts preparing, ready, and failed exports', () => {
    expect(organizationExportSchema.safeParse({ ...base, state: 'preparing' }).success).toBe(true);
    expect(organizationExportSchema.safeParse({ ...base, state: 'failed' }).success).toBe(true);
    expect(
      organizationExportSchema.safeParse({
        ...base,
        state: 'ready',
        readyAt: '2026-12-20T12:15:00Z',
        expiresAt: '2026-12-27T12:15:00Z',
        sizeBytes: 5_368_709_120,
        replacementFailed: false,
      }).success
    ).toBe(true);
  });

  it('rejects expired state and ready exports missing metadata', () => {
    expect(organizationExportSchema.safeParse({ ...base, state: 'expired' }).success).toBe(false);
    expect(organizationExportSchema.safeParse({ ...base, state: 'ready' }).success).toBe(false);
    expect(
      organizationExportSchema.safeParse({
        ...base,
        state: 'ready',
        readyAt: '2026-12-20T12:15:00Z',
        expiresAt: '2026-12-27T12:15:00Z',
        sizeBytes: -1,
      }).success
    ).toBe(false);
  });

  it('allows null in the current-export response', () => {
    expect(currentOrganizationExportResponseSchema.parse({ archive: null })).toEqual({
      archive: null,
    });
  });
});

describe('organizationExportDownloadSchema', () => {
  it('accepts a signed URL and file name and rejects invalid inputs', () => {
    expect(
      organizationExportDownloadSchema.safeParse({
        url: 'https://storage.example/signed/archive.zip',
        fileName: 'Protect SSM - arhivă 20.12.2026.zip',
      }).success
    ).toBe(true);
    expect(
      organizationExportDownloadSchema.safeParse({
        url: 'not-a-url',
        fileName: 'archive.zip',
      }).success
    ).toBe(false);
    expect(
      organizationExportDownloadSchema.safeParse({
        url: 'https://storage.example/signed/archive.zip',
        fileName: '',
      }).success
    ).toBe(false);
  });
});
