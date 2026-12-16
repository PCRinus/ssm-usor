import { describe, expect, it } from 'vitest';

import { noExistingRecords, toClientPayload } from '../../../src/modules/imports/payload';
import { compareSections } from './compare';
import { clientSections, confirmedClient, readClient } from './results';
import {
  clientProposal,
  clientReading,
  workplaceName,
  workplaceQuote,
  workshopReading,
} from './test/fixtures';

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

describe('workplace source evidence', () => {
  const file = workshopReading().workplaces[0]!.file;
  const texts = new Map([[file, workplaceQuote]]);
  const expected = confirmedClient(clientProposal(workshopReading()), null);
  const reading = () => readClient(clientProposal(workshopReading('Atelier Arin')));

  it('keeps strict counts and compares units again without forgiving the name', () => {
    const got = reading();
    const { evidenceComparison, ...strict } = compareSections(expected, got, texts);
    expect(strict).toEqual(compareSections(expected, got));
    expect(strict.sections.fireEquipment).toEqual({ found: 0, missed: 5, extra: 5, wrong: 0 });
    expect(strict.unresolvedWorkplaceLinks).toEqual({
      fireEquipment: { rows: 2, fields: strict.sections.fireEquipment },
      fireInstallations: { rows: 2, fields: strict.sections.fireInstallations },
    });
    expect(evidenceComparison?.differences).toEqual([
      {
        section: 'workplaces',
        row: 0,
        field: 'name',
        outcome: 'wrong',
        expected: workplaceName,
        got: 'Atelier Arin',
      },
    ]);
    expect(evidenceComparison?.unresolvedWorkplaceLinks).toEqual({});
    expect(evidenceComparison?.sections.fireEquipment?.found).toBe(5);
    expect(evidenceComparison?.sections.fireInstallations?.found).toBe(2);
    expect(JSON.stringify({ strict, evidenceComparison })).not.toContain('albastră');
  });

  it('isolates unresolved links from wrong content at matched sites and preserves established pairs', () => {
    const build = (fresh: boolean) => {
      const reading = workshopReading(fresh ? 'Atelier Arin' : workplaceName);
      const office = clientReading().workplaces[0]!;
      if (fresh) reading.workplaces.unshift(office);
      else reading.workplaces.push(office);
      if (!fresh)
        reading.fireEquipment.push({ ...reading.fireEquipment[0]!, workplace: office.name });
      const sections = readClient(clientProposal(reading));
      sections.responsiblePersons = [
        {
          identities: ['alina pop'],
          group: null,
          workplaceIndex: fresh ? 1 : 0,
          values: {
            full_name: 'Alina Pop',
            workplace: reading.workplaces[fresh ? 1 : 0]!.name,
            role: fresh ? 'A' : 'B',
          },
        },
      ];
      return sections;
    };
    const result = compareSections(build(false), build(true), texts);
    expect(result.sections.fireEquipment?.missed).toBe(10);
    expect(result.unresolvedWorkplaceLinks.fireEquipment?.fields.missed).toBe(5);
    expect(result.unresolvedWorkplaceLinks.responsiblePersons).toMatchObject({
      rows: 1,
      fields: { wrong: 1 },
    });
    expect(result.evidenceComparison?.pairs).toEqual([{ expectedRow: 0, readRow: 1 }]);
    expect(result.evidenceComparison?.sections.fireEquipment).toMatchObject({
      found: 5,
      missed: 5,
    });
    expect(result.evidenceComparison?.fields['responsiblePersons.workplace']?.found).toBe(1);
    expect(result.evidenceComparison?.fields['responsiblePersons.role']?.wrong).toBe(1);
  });

  it('keeps missing equipment separate at a known site and after a diagnostic pairing', () => {
    for (const name of [workplaceName, 'Atelier Arin']) {
      const fresh = workshopReading(name);
      fresh.fireEquipment = [];
      const strict = compareSections(expected, readClient(clientProposal(fresh)), texts);
      const scored = strict.evidenceComparison ?? strict;
      expect(scored.sections.fireEquipment?.missed).toBe(5);
      expect(scored.unresolvedWorkplaceLinks).toEqual({});
    }
  });

  it('accepts the VAT prefix for identity while still scoring the CUI value', () => {
    const got = reading();
    got.client![0]!.values.cui = 'RO12345674';
    const result = compareSections(expected, got, texts);
    expect(result.evidenceComparison?.fields['client.cui']?.wrong).toBe(1);
    expect(result.evidenceComparison?.fields['workplaces.name']?.wrong).toBe(1);
  });

  it.each(['', '87654321'])('requires the same nonempty CUI, received "%s"', (cui) => {
    const got = reading();
    got.client![0]!.values.cui = cui;
    expect(compareSections(expected, got, texts).evidenceComparison).toBeUndefined();
  });

  it.each(['addressLine', 'locality', 'countyCode', 'isRegisteredOffice'] as const)(
    'rejects conflicting %s',
    (field) => {
      const a = clientProposal(workshopReading());
      const b = clientProposal(workshopReading('Atelier Arin'));
      if (field === 'isRegisteredOffice') b.workplaces[0]!.isRegisteredOffice = true;
      else {
        a.workplaces[0]![field] = 'TM';
        b.workplaces[0]![field] = 'CJ';
      }
      expect(
        compareSections(readClient(a), readClient(b), texts).evidenceComparison
      ).toBeUndefined();
    }
  );

  it.each(['unticked', 'foreign'] as const)(
    'checks shared passages even when the competing site is %s',
    (excluded) => {
      const quote = workplaceName + ' – Depozit Beta Grup';
      const build = (name: string) => {
        const proposal = clientProposal(workshopReading(name));
        proposal.workplaces[0]!.sources = [{ file, quote }];
        return proposal;
      };
      const a = build(workplaceName);
      const b = build('Depozit Beta Grup');
      if (excluded === 'unticked') {
        a.workplaces.push({ ...b.workplaces[0]!, id: 'another' });
      } else {
        b.workplaces.push({ ...a.workplaces[0]!, id: 'another', otherCompanyName: 'Beta SRL' });
      }
      const left = confirmedClient(
        a,
        excluded === 'unticked' ? { fields: {}, items: { another: { included: false } } } : null
      );
      const right = readClient(b);
      expect(left.workplaces).toHaveLength(1);
      expect(right.workplaces).toHaveLength(1);
      const result = compareSections(left, right, new Map([[file, quote]]));
      expect(result.sections.fireEquipment).toMatchObject({ missed: 5, extra: 5 });
      expect(result.evidenceComparison).toBeUndefined();
    }
  );

  it.each(['citation', 'name', 'street'])(
    'rejects a competing %s from an excluded workplace',
    (reason) => {
      const a = clientProposal(workshopReading());
      const excluded = {
        ...clientProposal().workplaces[0]!,
        id: 'another',
        otherCompanyName: 'Beta SRL',
      };
      if (reason === 'citation') excluded.sources = [{ file, quote: workplaceQuote }];
      if (reason === 'name') excluded.name = 'Secția albastră';
      if (reason === 'street') a.workplaces[0]!.addressLine = excluded.addressLine;
      a.workplaces.push(excluded);
      const left = readClient(a);
      expect(left.workplaces).toHaveLength(1);
      expect(compareSections(left, reading(), texts).evidenceComparison).toBeUndefined();
    }
  );

  it('rejects a reviewed rename and looks up evidence by id after an exclusion', () => {
    const saved = workshopReading();
    saved.workplaces.unshift(clientReading().workplaces[0]!);
    const proposal = clientProposal(saved);
    const [office, workshop] = proposal.workplaces;
    const items = { [office!.id]: { included: false } };
    const kept = confirmedClient(proposal, { fields: {}, items });
    expect(compareSections(kept, reading(), texts).evidenceComparison?.pairs).toHaveLength(1);

    const changed = confirmedClient(proposal, {
      fields: {},
      items: {
        ...items,
        [workshop!.id]: { values: { name: 'Tehnică dentară Arin' } },
      },
    });
    expect(compareSections(changed, reading(), texts).evidenceComparison).toBeUndefined();
  });

  it.each([
    ['different file', 'other.docx', workplaceQuote, workplaceQuote],
    ['different spelling', file, workplaceQuote.toUpperCase(), workplaceQuote],
    ['absent passage', file, workplaceQuote, 'alt text'],
    ['repeated passage', file, workplaceQuote, workplaceQuote + '\n' + workplaceQuote],
  ])('rejects a %s', (_, path, quote, text) => {
    const got = reading();
    got.workplaces![0]!.workplaceEvidence!.sources = [{ file: path, quote }];
    expect(
      compareSections(
        expected,
        got,
        new Map([
          [file, text],
          [path, text],
        ])
      ).evidenceComparison
    ).toBeUndefined();
  });

  it.each(['Atelier Arin', 'Decizia producătorului privind gestiunea echipamentelor'])(
    'rejects a short or unrelated citation: %s',
    (quote) => {
      const result = (name: string) => {
        const fresh = workshopReading(name);
        fresh.workplaces[0]!.quote = quote;
        return readClient(clientProposal(fresh));
      };
      expect(
        compareSections(result(workplaceName), result('Atelier Arin'), new Map([[file, quote]]))
          .evidenceComparison
      ).toBeUndefined();
    }
  );

  it.each([true, false])(
    'rejects a quote reused even on an already paired site (expected side %s)',
    (left) => {
      const result = (name: string, collision: boolean) => {
        const fresh = workshopReading(name);
        const office = clientReading().workplaces[0]!;
        if (collision) office.quote = workplaceQuote;
        fresh.workplaces.push(office);
        return readClient(clientProposal(fresh));
      };
      expect(
        compareSections(result(workplaceName, left), result('Atelier Arin', !left), texts)
          .evidenceComparison
      ).toBeUndefined();
    }
  );

  it.each(['name', 'addressLine'] as const)(
    'rejects a collision with another site by %s',
    (field) => {
      const a = clientProposal(workshopReading());
      const b = clientProposal(workshopReading('Atelier Arin'));
      const other = clientProposal().workplaces[0]!;
      if (field === 'name') other.name = workplaceName;
      else a.workplaces[0]!.addressLine = other.addressLine;
      a.workplaces.push({ ...other, id: 'another' });
      b.workplaces.push({ ...other, id: 'another' });
      expect(
        compareSections(readClient(a), readClient(b), texts).evidenceComparison
      ).toBeUndefined();
    }
  );

  it('rejects a passage naming another site even when only one site cites it', () => {
    const a = clientProposal(workshopReading());
    a.workplaces.push({
      ...clientProposal().workplaces[0]!,
      id: 'another',
      name: 'Secția albastră',
    });
    expect(compareSections(readClient(a), reading(), texts).evidenceComparison).toBeUndefined();
  });

  it('rejects competing citations instead of taking the first one', () => {
    const a = clientProposal(workshopReading());
    const b = clientProposal(workshopReading('Atelier Arin'));
    const quote = 'Atelier de confecții textile Brândușa';
    a.workplaces[0]!.sources.push({ file, quote });
    b.workplaces.push({
      ...b.workplaces[0]!,
      id: 'another',
      name: quote,
      sources: [{ file, quote }],
    });
    const files = new Map([[file, workplaceQuote + '\n' + quote]]);
    expect(compareSections(readClient(a), readClient(b), files).evidenceComparison).toBeUndefined();
  });
});
