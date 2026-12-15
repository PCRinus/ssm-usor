import { describe, expect, it } from 'vitest';

import type { AnafLookup, AnafRecord } from './anaf';
import { ingest, refreshFromAnaf, type RunContext } from './pipeline';
import { createMemoryStore } from './store';
import { organizationRow, signalRow } from './supabase-store';
import type { Organization, OrganizationDetails, Signal } from './types';

const details = (
  cui: string,
  overrides: Partial<OrganizationDetails> = {}
): OrganizationDetails => ({
  cui,
  name: `EXEMPLU ${cui} SRL`,
  legalForm: 'SRL',
  caenCode: '4120',
  countyCode: 'SV',
  locality: 'Suceava',
  addressLine: 'Str. Exemplu, nr. 1',
  ...overrides,
});

const record = (cui: string, overrides: Partial<AnafRecord> = {}): AnafRecord => ({
  cui,
  details: details(cui),
  exclusion: null,
  phone: null,
  registeredOn: '2015-03-02',
  ...overrides,
});

const signal = (cui: string, sourceRef: string, overrides: Partial<Signal> = {}): Signal => ({
  cui,
  kind: 'angajeaza',
  strength: 1,
  happenedOn: '2026-12-01',
  expiresOn: '2027-01-31',
  facts: {
    occupation: 'dulgher',
    openPositions: 1,
    workLocality: null,
    workCountyCode: null,
    offerId: Number(sourceRef),
  },
  source: 'anofm',
  sourceRef,
  sourceUrl: null,
  ...overrides,
});

function setup(records: AnafRecord[]) {
  const store = createMemoryStore();
  const asked: string[][] = [];
  const anaf: AnafLookup = async (cuis) => {
    asked.push([...cuis]);
    return new Map(
      records.filter((entry) => cuis.includes(entry.cui)).map((entry) => [entry.cui, entry])
    );
  };
  const context: RunContext = { store, anaf, today: '2026-12-06', log: () => {} };
  return { store, context, asked };
}

describe('ingest', () => {
  it('stores a signal only with its organisation, and drops the excluded and the unknown', async () => {
    const { store, context } = setup([
      record('90000014', { phone: '0230000000' }),
      record('90000022', { exclusion: 'sole_trader' }),
      record('90000030', { exclusion: 'struck_off' }),
      record('90000049', { details: null }),
    ]);
    store.saveLocalities([
      { countyCode: 'SV', name: 'Suceava', nameKey: 'suceava', lat: 47.65, lon: 26.25 },
    ]);
    const report = await ingest(
      context,
      [
        signal('90000014', '1'),
        signal('90000014', '2'),
        signal('90000022', '3'),
        signal('90000030', '4'),
        signal('90000049', '5'),
        signal('90000057', '6'),
      ],
      new Map([['90000057', { name: 'Popescu Exemplu PFA' }]])
    );
    expect(report).toMatchObject({
      signalsRead: 6,
      signalsSaved: 2,
      organizationsAdded: 1,
      excluded: { sole_trader: 2, struck_off: 1, unresolved: 1, inactive: 0, invalid: 0 },
    });
    expect(store.organizationList()[0]).toMatchObject({
      cui: '90000014',
      phone: { value: '0230000000', source: 'anaf' },
      position: { lat: 47.65, lon: 26.25, precision: 'locality' },
    });
  });

  it('asks ANAF only about organisations not stored yet, and keeps first sight of a signal', async () => {
    const { store, context, asked } = setup([record('90000014')]);
    await ingest(context, [signal('90000014', '1')], new Map());
    const first = store.signals()[0]!.firstSeenAt;
    await ingest(context, [signal('90000014', '1')], new Map());
    expect(asked).toEqual([['90000014'], []]);
    expect(store.signals()[0]!.firstSeenAt).toBe(first);
  });

  it('holds back a registration until ANAF confirms the firm even with a complete ONRC seat', async () => {
    const { store, context } = setup([]);
    const firm = details('90000014');
    const report = await ingest(
      context,
      [
        signal(firm.cui, 'J1', {
          kind: 'firma_noua',
          source: 'onrc',
          facts: { registeredOn: '2026-11-20', caenCode: null },
        }),
      ],
      new Map([[firm.cui, { name: firm.name, details: firm }]])
    );
    expect(report.excluded.unresolved).toBe(1);
    expect(store.signals()).toEqual([]);
  });

  it("prefers the register's own seat and website, and takes ANAF's CAEN code for a new firm", async () => {
    const { store, context } = setup([record('90000014')]);
    await ingest(
      context,
      [
        signal('90000014', 'J1', {
          kind: 'firma_noua',
          source: 'onrc',
          facts: { registeredOn: '2026-11-20', caenCode: null },
        }),
      ],
      new Map([
        [
          '90000014',
          {
            name: 'BRUTĂRIA EXEMPLU SRL',
            details: details('90000014', {
              name: 'BRUTĂRIA EXEMPLU SRL',
              locality: 'Ilișești',
              caenCode: null,
            }),
            website: 'http://exemplu.ro',
          },
        ],
      ])
    );
    expect(store.organizationList()[0]).toMatchObject({
      name: 'BRUTĂRIA EXEMPLU SRL',
      locality: 'Ilișești',
      caenCode: '4120',
      website: { value: 'http://exemplu.ro', source: 'onrc' },
    });
    expect(store.signals()[0]!.facts).toEqual({ registeredOn: '2026-11-20', caenCode: '4120' });
  });

  it('finds a locality the register still spells with î inside a word', async () => {
    const { store, context } = setup([
      record('90000014', {
        details: details('90000014', { countyCode: 'MS', locality: 'Sîngeorgiu de Mureș' }),
      }),
    ]);
    store.saveLocalities([
      {
        countyCode: 'MS',
        name: 'Sângeorgiu de Mureș',
        nameKey: 'sangeorgiu de mures',
        lat: 46.57,
        lon: 24.6,
      },
    ]);
    await ingest(context, [signal('90000014', '1')], new Map());
    expect(store.organizationList()[0]).toMatchObject({
      locality: 'Sângeorgiu de Mureș',
      position: { precision: 'locality' },
    });
  });
});

describe('the ANAF refresh and the sweep', () => {
  it('refreshes registered mobiles, keeps a matched business number and withdraws a missing ANAF number', async () => {
    const { store, context } = setup([
      record('90000014', { phone: '+40721000000' }),
      record('90000022'),
      record('90000030'),
    ]);
    await ingest(
      context,
      [signal('90000014', '1'), signal('90000022', '2'), signal('90000030', '3')],
      new Map()
    );
    expect(store.organizationList()[0]?.phone).toEqual({ source: 'anaf', value: '+40721000000' });
    const listed = { source: 'overture', value: '0230 000 000' } as const;
    await store.saveOrganizations([{ ...store.organizationList()[2]!, phone: listed }]);
    const later = setup([
      record('90000014'),
      record('90000022', { phone: '+40721000001' }),
      record('90000030', { phone: '+40721000002' }),
    ]);
    await refreshFromAnaf({ ...later.context, store }, 3);
    expect(store.organizationList().map((o) => o.phone)).toEqual([
      null,
      { source: 'anaf', value: '+40721000001' },
      listed,
    ]);
  });

  it('withdraws an ANAF mobile even when the new address cannot be stored', async () => {
    const cui = '90000014';
    const { store, context } = setup([record(cui, { phone: '+40721000000' })]);
    await ingest(context, [signal(cui, '1')], new Map());
    const previous = store.organizationList()[0]!;
    const later = setup([record(cui, { details: details(cui, { locality: 'X'.repeat(121) }) })]);
    const report = await refreshFromAnaf({ ...later.context, store }, 1);
    expect(report.updated).toBe(1);
    expect(store.organizationList()[0]).toMatchObject({ locality: previous.locality, phone: null });
  });

  it('removes a firm struck off since, with its signals, and withdraws a phone ANAF no longer lists', async () => {
    const { store, context } = setup([
      record('90000014'),
      record('90000022', { phone: '0230000000' }),
    ]);
    await ingest(context, [signal('90000014', '1'), signal('90000022', '2')], new Map());
    const later = setup([
      record('90000014', { exclusion: 'struck_off' }),
      record('90000022', { phone: null }),
    ]);
    const report = await refreshFromAnaf({ ...later.context, store }, 10);
    expect(report).toMatchObject({ checked: 2, updated: 1, removed: { struck_off: 1 } });
    expect(
      store.organizationList().map((organization) => [organization.cui, organization.phone])
    ).toEqual([['90000022', null]]);
    expect(store.signals().map((entry) => entry.sourceRef)).toEqual(['2']);
  });

  it('drops signals a day past their end, then organisations left without one', async () => {
    const { store, context } = setup([record('90000014'), record('90000022')]);
    await ingest(
      context,
      [
        signal('90000014', '1', { expiresOn: '2026-12-05' }),
        signal('90000022', '2', { expiresOn: '2026-12-04' }),
      ],
      new Map()
    );
    expect(await store.sweep('2026-12-06')).toEqual({ signals: 1, organizations: 1 });
    expect(store.organizationList().map((organization) => organization.cui)).toEqual(['90000014']);
  });
});

describe('database rows', () => {
  it('writes every column of an organisation, a contact always with its source', () => {
    const organization: Organization = {
      ...details('90000014'),
      phone: { value: '0230000000', source: 'anaf' },
      email: null,
      website: { value: 'http://exemplu.ro', source: 'onrc' },
      position: { lat: 47.6, lon: 26.2, precision: 'locality' },
    };
    expect(organizationRow(organization, '2026-12-06T10:00:00Z')).toEqual({
      cui: '90000014',
      name: 'EXEMPLU 90000014 SRL',
      legal_form: 'SRL',
      caen_code: '4120',
      county_code: 'SV',
      locality: 'Suceava',
      address_line: 'Str. Exemplu, nr. 1',
      lat: 47.6,
      lon: 26.2,
      position_precision: 'locality',
      website: 'http://exemplu.ro',
      website_source: 'onrc',
      phone: '0230000000',
      phone_source: 'anaf',
      email: null,
      email_source: null,
      updated_at: '2026-12-06T10:00:00Z',
    });
  });

  it('never sends first_seen_at for a signal', () => {
    const row = signalRow(signal('90000014', '1'), '2026-12-06T10:00:00Z');
    expect(row).not.toHaveProperty('first_seen_at');
    expect(row).toMatchObject({
      source: 'anofm',
      source_ref: '1',
      last_seen_at: '2026-12-06T10:00:00Z',
    });
  });
});
