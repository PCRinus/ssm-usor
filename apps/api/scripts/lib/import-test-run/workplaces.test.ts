import { describe, expect, it } from 'vitest';

import { noExistingRecords, toClientPayload } from '../../../src/modules/imports/payload';
import { compareSections } from './compare';
import { clientSections, confirmedClient, readClient } from './results';
import { clientProposal } from './test/fixtures';

function client(
  sites: [string, string | null][],
  equipment: [number, string][],
  installations: number[] = [],
  cui = '12345674',
  responsible?: number
) {
  const { payload } = toClientPayload({
    proposal: clientProposal(),
    changes: null,
    intoExistingClient: false,
    existing: noExistingRecords,
  });
  const key = (index: number) => `site-${index}`;
  return clientSections({
    ...payload,
    client: { cui },
    responsible_persons:
      responsible === undefined
        ? []
        : [{ full_name: 'Alina Pop', workplace_key: key(responsible) }],
    workplaces: sites.map(([name, address_line], i) => ({ key: key(i), name, address_line })),
    fire_equipment: equipment.map(([i, agent]) => ({
      workplace_key: key(i),
      kind: 'stingător',
      agent,
    })),
    fire_installations: installations.map((i) => ({ workplace_key: key(i), kind: 'alarmă' })),
  });
}

describe('workplace links in a client comparison', () => {
  it('counts a rename once across reordered workplaces, units and installations', () => {
    const expected = client(
      [
        ['Depozit', 'A'],
        ['Birou', 'B'],
      ],
      [
        [0, 'apă'],
        [0, 'pulbere'],
      ],
      [0]
    );
    const got = client(
      [
        ['Birou', 'B'],
        ['Magazie', 'A'],
      ],
      [
        [1, 'pulbere'],
        [1, 'apă'],
      ],
      [1]
    );
    const result = compareSections(expected, got);
    expect(result.differences).toEqual([
      expect.objectContaining({ section: 'workplaces', field: 'name', outcome: 'wrong' }),
    ]);
    expect(result.sections.fireEquipment?.found).toBe(6);
    expect(result.sections.fireInstallations?.found).toBe(2);
  });

  it.each([
    ['B', 'A'],
    ['C', 'A'],
  ])(
    'keeps uniquely named sites when their addresses change from A and B to %s and %s',
    (warehouse, office) => {
      const reading = (first: string, second: string) =>
        client(
          [
            ['Depozit', first],
            ['Birou', second],
          ],
          [
            [0, 'apă'],
            [1, 'pulbere'],
          ],
          [0],
          '12345674',
          0
        );
      const result = compareSections(reading('A', 'B'), reading(warehouse, office));
      expect(result.differences).toEqual([
        expect.objectContaining({
          section: 'workplaces',
          row: 0,
          field: 'address_line',
          outcome: 'wrong',
        }),
        expect.objectContaining({
          section: 'workplaces',
          row: 1,
          field: 'address_line',
          outcome: 'wrong',
        }),
      ]);
    }
  );

  it('does not follow a reused address when the named site and its units move separately', () => {
    const expected = client(
      [
        ['Depozit', 'A'],
        ['Birou', 'B'],
      ],
      [[0, 'apă']],
      [0]
    );
    const got = client(
      [
        ['Birou', 'A'],
        ['Depozit', 'B'],
      ],
      [[0, 'apă']],
      [0]
    );
    const result = compareSections(expected, got);
    expect(result.fields['workplaces.address_line']?.wrong).toBe(2);
    expect(result.sections.fireEquipment).toMatchObject({ missed: 3, extra: 3 });
    expect(result.sections.fireInstallations).toMatchObject({ missed: 2, extra: 2 });
  });

  it('scores a corrected address as a single wrong value', () => {
    const proposal = clientProposal();
    const id = proposal.workplaces[0]!.id;
    const changes = { fields: {}, items: { [id]: { values: { addressLine: 'Strada Nouă 2' } } } };
    const result = compareSections(confirmedClient(proposal, changes), readClient(proposal));
    expect(result.differences).toEqual([
      expect.objectContaining({ section: 'workplaces', field: 'address_line', outcome: 'wrong' }),
    ]);
  });

  it.each(['address_line', 'locality', 'county_code', 'is_registered_office'])(
    'keeps the units and responsible person at a unique workplace when %s changes',
    (field) => {
      const proposal = clientProposal();
      const { payload } = toClientPayload({
        proposal,
        changes: null,
        intoExistingClient: false,
        existing: noExistingRecords,
      });
      const site = payload.workplaces[0]!;
      const reading = (value: string | boolean) =>
        clientSections({
          ...payload,
          workplaces: [{ ...site, [field]: value }],
          fire_equipment: [{ workplace_key: site.key, kind: 'stingător' }],
          fire_installations: [{ workplace_key: site.key, kind: 'alarmă' }],
          responsible_persons: [{ full_name: 'Alina Pop', workplace_key: site.key }],
        });
      const office = field === 'is_registered_office';
      const result = compareSections(reading(office ? true : 'A'), reading(office ? false : 'B'));
      expect(result.differences).toEqual([
        expect.objectContaining({ section: 'workplaces', field, outcome: 'wrong' }),
      ]);
    }
  );

  it('keeps exact workplace links when the reading leaves the CUI empty', () => {
    const expected = client([['Atelier', 'A']], [[0, 'apă']], [0], '12345674', 0);
    const got = client([['Atelier', 'A']], [[0, 'apă']], [0], '', 0);
    expect(compareSections(expected, got).differences).toEqual([
      expect.objectContaining({ section: 'client', field: 'cui', outcome: 'missed' }),
    ]);
  });

  it('counts identical duplicated sites without pairing their equipment by order', () => {
    const sites: [string, string][] = [
      ['Atelier', 'A'],
      ['Atelier', 'A'],
    ];
    const result = compareSections(client(sites, [[0, 'apă']]), client(sites, [[1, 'apă']]));
    expect(result.sections.workplaces?.found).toBe(4);
    expect(result.sections.fireEquipment?.found).toBe(0);
  });

  it('keeps namesakes at different addresses apart even when their units switch places', () => {
    const sites: [string, string][] = [
      ['Birou', 'A'],
      ['Birou', 'B'],
    ];
    const expected = client(
      sites,
      [
        [0, 'apă'],
        [1, 'pulbere'],
      ],
      [0]
    );
    const got = client(
      [...sites].reverse(),
      [
        [0, 'apă'],
        [1, 'pulbere'],
      ],
      [0]
    );
    const result = compareSections(expected, got);
    expect(result.sections.workplaces?.found).toBe(4);
    expect(result.fields['fireEquipment.agent']?.wrong).toBe(2);
    expect(result.sections.fireInstallations).toMatchObject({ missed: 2, extra: 2 });
  });

  it('does not infer a rename at a shared address from the remaining row', () => {
    const expected = client(
      [
        ['Depozit', 'A'],
        ['Birou', 'A'],
      ],
      [[0, 'apă']]
    );
    const got = client(
      [
        ['Birou', 'A'],
        ['Magazie', 'A'],
      ],
      [[1, 'apă']]
    );
    expect(compareSections(expected, got).sections.fireEquipment).toMatchObject({
      missed: 3,
      extra: 3,
    });
  });

  it('leaves a rename without an address unresolved', () => {
    const expected = client([['Depozit', null]], [], [0]);
    const got = client([['Magazie', null]], [], [0]);
    expect(compareSections(expected, got).sections.fireInstallations?.found).toBe(0);
  });

  it('rejects duplicated names with no addresses and missing references', () => {
    const sites: [string, null][] = [
      ['Birou', null],
      ['Birou', null],
    ];
    const expected = client(sites, [[0, 'apă']], [3]);
    const got = client(sites, [[1, 'apă']], [3]);
    const result = compareSections(expected, got);
    expect(result.sections.fireEquipment?.found).toBe(0);
    expect(result.sections.fireInstallations?.found).toBe(0);
  });

  it('never pairs a site or its contents across employers', () => {
    const expected = client([['Depozit', 'A']], [[0, 'apă']], [0]);
    const got = client([['Depozit', 'A']], [[0, 'apă']], [0], '87654321');
    const result = compareSections(expected, got);
    expect(result.fields['client.cui']?.wrong).toBe(1);
    expect(result.sections.jobPositions?.missed).toBe(0);
    expect(result.sections.workplaces?.found).toBe(0);
    expect(result.sections.fireEquipment?.found).toBe(0);
    expect(result.sections.fireInstallations?.found).toBe(0);
  });

  it('checks a responsible person’s link independently of the person’s name', () => {
    const expected = client(
      [
        ['Birou', 'A'],
        ['Birou', 'B'],
      ],
      [],
      [],
      '12345674',
      0
    );
    const renamed = client(
      [
        ['Studio', 'A'],
        ['Birou', 'B'],
      ],
      [],
      [],
      'RO12345674',
      0
    );
    const moved = client(
      [
        ['Birou', 'A'],
        ['Birou', 'B'],
      ],
      [],
      [],
      '12345674',
      1
    );
    expect(compareSections(expected, renamed).fields['responsiblePersons.workplace']?.found).toBe(
      1
    );
    expect(compareSections(expected, moved).fields['responsiblePersons.workplace']?.wrong).toBe(1);
  });

  it('requires an employer identifier on both sides to carry a link across a rename', () => {
    const expected = client([['Depozit', 'A']], [], [0]);
    const got = client([['Magazie', 'A']], [], [0], '');
    expect(compareSections(expected, got).sections.fireInstallations?.found).toBe(0);
  });

  it('counts a missing unit once at a renamed site', () => {
    const expected = client(
      [['Depozit', 'A']],
      [
        [0, 'apă'],
        [0, 'apă'],
      ]
    );
    const got = client([['Magazie', 'A']], [[0, 'apă']]);
    expect(compareSections(expected, got).sections.fireEquipment).toEqual({
      found: 3,
      missed: 3,
      wrong: 0,
      extra: 0,
    });
  });
});
