import { describe, expect, it } from 'vitest';

import { discoverEvidence } from './discovery';
import { provider } from './test/fixtures';

describe('client evidence', () => {
  it('routes late filled rows and both libraries independently of a generic opening', async () => {
    const text =
      'Reguli generale de lucru.\n'.repeat(8000) + '| Post | Frecvență |\n| Ambalator | 3 luni |';
    const result = await discoverEvidence(
      [{ path: 'formular.docx', text }],
      { provider },
      async (files) => ({
        files: files.map((file) => ({
          passageId: file.passageId,
          clientBlocks: [],
          kind: 'generic_text',
          companyName: null,
          companyCui: null,
          domain: null,
          carriesClientData: file.text.includes('Ambalator'),
          purposes: file.text.includes('Ambalator') ? ['risks', 'instructions_ssm'] : [],
        })),
      })
    );
    expect(result.sorting.files[0]?.outcome).toBe('read');
    const evidence = result.files[0]!;
    expect(evidence.purposes).toEqual(['risks', 'instructions_ssm']);
    expect(evidence.coverage).toBe('examined');
    expect(evidence.text).toContain('| Post | Frecvență |\n| Ambalator | 3 luni |');
    expect(evidence.text.length).toBeLessThan(30000);
  });
});

it('does not call an omitted passage empty or examined', async () => {
  const result = await discoverEvidence(
    [{ path: 'formular.docx', text: 'a'.repeat(16000) }],
    { provider },
    async (files) => ({
      files: [
        {
          passageId: files.length > 1 ? files[0]!.passageId : 'altered',
          clientBlocks: [],
          kind: 'cover',
          carriesClientData: false,
          domain: null,
          companyName: null,
          companyCui: null,
          purposes: [],
        },
      ],
    })
  );
  expect(result.incomplete).toBe('missing');
  expect(result.files[0]?.coverage).toBe('partial');
});

it('carries the table heading to a later row and keeps the selected ranges in source coordinates', async () => {
  const text =
    'Dotări pentru magazin\n| Articol | Număr |\n' +
    '|   |   |\n'.repeat(2500) +
    '| Stingător | 8 |';
  const result = await discoverEvidence(
    [{ path: 'formular.docx', text }],
    { provider },
    async (files) => ({
      files: files.map((file) => ({
        passageId: file.passageId,
        clientBlocks: [],
        kind: 'blank_form',
        domain: null,
        companyName: null,
        companyCui: null,
        purposes: [],
        carriesClientData: file.text.includes('Stingător') && file.text.includes('Număr'),
      })),
    })
  );
  expect(result.files[0]?.text).toContain('| Articol | Număr |');
  expect(result.files[0]?.text).toContain('| Stingător | 8 |');
});

it('keeps the target passage when a different company opens a mixed file', async () => {
  const text =
    'Copie străină\n' + 'a'.repeat(11980) + '\nAltă anexă\n' + 'b'.repeat(2000) + 'Post declarat';
  const result = await discoverEvidence(
    [{ path: 'mixt.docx', text }],
    { provider, client: { legalName: 'Alfa SRL', cui: '12345674' } },
    async (files) => ({
      files: files.map((file) =>
        file.text.includes('Post declarat')
          ? {
              passageId: file.passageId,
              clientBlocks: [],
              kind: 'decision',
              companyName: 'Alfa SRL',
              companyCui: '12345674',
              domain: null,
              carriesClientData: true,
              purposes: [],
            }
          : {
              passageId: file.passageId,
              clientBlocks: [],
              kind: 'risk_assessment',
              companyName: 'Beta SA',
              companyCui: '11122232',
              domain: null,
              carriesClientData: true,
              purposes: ['risks'],
            }
      ),
    })
  );
  expect(result.sorting.files[0]?.outcome).toBe('read');
  expect(result.files[0]?.text).toContain('Post declarat');
  expect(result.files[0]?.text).not.toContain('Copie străină');
  expect(result.files[0]?.purposes).not.toContain('risks');
});

const alfa = { legalName: 'Alfa SRL', cui: '12345674' };
const pair = [{ path: 'dosar.docx', text: 'a'.repeat(16000) }];
const passage = (
  passageId: string,
  companyName: string | null,
  companyCui: string | null,
  filled = true
) => ({
  passageId,
  clientBlocks: [],
  companyName,
  companyCui,
  kind: filled ? ('decision' as const) : ('cover' as const),
  domain: null,
  carriesClientData: filled,
  purposes: [],
});

it.each([0, 1])(
  'preserves the only employer on passage %i regardless of the data-bearing passage',
  async (named) => {
    const result = await discoverEvidence(pair, { provider, client: alfa }, async (files) => ({
      files: files.map(({ passageId }, i) =>
        i === named
          ? passage(passageId, 'Beta SA', '11122232', i === 1)
          : passage(passageId, null, null)
      ),
    }));
    expect(result.sorting.files[0]).toMatchObject({
      outcome: 'other_company',
      company: { name: 'Beta SA', cui: '11122232' },
    });
  }
);
it('keeps the client cover and does not exclude provider-labelled evidence', async () => {
  const result = await discoverEvidence(pair, { provider }, async (files) => ({
    files: [
      passage(files[0]!.passageId, alfa.legalName, alfa.cui, false),
      passage(files[1]!.passageId, provider.name, provider.cui),
    ],
  }));
  expect(result.sorting.company).toEqual({ name: alfa.legalName, cui: alfa.cui });
  expect(result.files[0]!.text.length).toBeGreaterThan(0);
  expect(result.files[0]!.excluded).toBeUndefined();
});
it('retries only missing passages and retains the original response for the others', async () => {
  const requests: string[][] = [];
  const result = await discoverEvidence(pair, { provider }, async (files) => {
    requests.push(files.map((file) => file.passageId));
    return { files: [passage(files[0]!.passageId, null, null)] };
  });
  expect(requests[1]).toEqual([requests[0]![1]]);
  expect(result.incomplete).toBeNull();
  expect(result.files[0]?.coverage).toBe('examined');
  expect(result.files[0]?.text).toBe(pair[0]!.text);
});

it('bounds retries within the discovery budget and marks untouched evidence unexamined', async () => {
  const input = Array.from({ length: 150 }, (_, i) => ({
    path: i + '.docx',
    text: 'a'.repeat(24000),
  }));
  let calls = 0;
  const result = await discoverEvidence(input, { provider }, async (files) => {
    calls++;
    return { files: files.slice(1).map((file) => passage(file.passageId, null, null)) };
  });
  expect(calls).toBe(24);
  expect(result.incomplete).toBe('budget');
  expect(result.files.at(-1)?.coverage).toBe('unexamined');
});

it.each(['', '76543210'])(
  'uses a matching provider name only when both CUIs cannot be compared (provider CUI: %s)',
  async (cui) => {
    const result = await discoverEvidence(
      pair,
      { provider: { name: 'Protect SSM SRL', cui, people: [] }, client: alfa },
      async (files) => ({
        files: [
          passage(files[0]!.passageId, 'Protect SSM S.R.L.', '88888881', false),
          { ...passage(files[1]!.passageId, null, null), purposes: ['risks'] },
        ],
      })
    );
    expect(result.sorting.files[0]?.outcome).toBe(cui ? 'other_company' : 'read');
    expect(result.files[0]?.purposes).toEqual(cui ? [] : ['risks']);
    expect(Boolean(result.files[0]?.text)).toBe(!cui);
  }
);

it('matches only unique passage IDs, even with ambiguous filenames and a reordered retry', async () => {
  const names = ['Fișe/Șef 1.docx', 'Fise/Sef 1.docx', 'Fișe/S\u0326ef 1.docx'];
  const calls: string[][] = [];
  const result = await discoverEvidence(
    names.map((path) => ({ path, text: 'Document' })),
    { provider },
    async (files) => {
      const ids = files.map((f) => f.passageId);
      calls.push(ids);
      const answer = (i: number, read: boolean) => passage(ids[i]!, null, null, read);
      return {
        files:
          calls.length === 1
            ? [answer(1, true), answer(0, true), answer(0, false), passage('P999', null, null)]
            : [answer(1, false), answer(0, true)],
      };
    }
  );
  expect(calls).toEqual([
    ['P1', 'P2', 'P3'],
    ['P1', 'P3'],
  ]);
  expect(result.incomplete).toBeNull();
  expect(result.sorting.files.map((f) => [f.path, f.outcome])).toEqual([
    [names[0], 'read'],
    [names[1], 'read'],
    [names[2], 'set_aside'],
  ]);
});

it('sends only selected client blocks from a long manual, with original offsets and library routing', async () => {
  const text =
    'Reguli de folosire.\n'.repeat(270) + 'Postul de ambalator.\n' + 'Alte reguli.\n'.repeat(400);
  const file = { path: 'ȘEF – lucru.docx', text };
  const res = await discoverEvidence([file], { provider }, async ([part]) => {
    const id = [...part!.text.split('Postul de ambalator')[0]!.matchAll(/^\[(B\d+)\]/gm)].at(
      -1
    )?.[1];
    return {
      files: [
        {
          ...passage(part!.passageId, null, null),
          kind: 'own_instructions',
          domain: 'ssm',
          clientBlocks: [id!],
        },
      ],
    };
  });
  const found = res.files[0]!;
  expect(found.text).toContain('Postul de ambalator.');
  expect(found.text.length).toBeLessThan(3500);
  expect(found.text).toBe(text.slice(found.ranges[0]!.start, found.ranges[0]!.end));
  expect(found.purposes).toEqual(['instructions_ssm']);
  expect(found.triage?.path).toBe(file.path);
});

it('sends partially legible text for extraction even when sorting doubts the filled fields', async () => {
  const input = [{ path: 'incomplet.docx', text: 'Depozit Est\nLoc de adunare: [ilizibil]' }];
  const result = await discoverEvidence(input, { provider }, async ([p]) => ({
    files: [
      { ...passage(p!.passageId, null, null, false), kind: 'other', purposes: ['illegible'] },
    ],
  }));
  expect(result.files[0]?.coverage).toBe('partial');
  expect(result.files[0]?.text).toBe(input[0]!.text);
  expect(result.sorting.files[0]?.outcome).toBe('read');
});

it('keeps dense or ambiguously labelled passages intact', async () => {
  const text = '| Echipament | Cantitate |\n'.repeat(280);
  const result = await discoverEvidence(
    [{ path: 'Listă.docx', text }],
    { provider },
    async ([f]) => ({
      files: [{ ...passage(f!.passageId, null, null), clientBlocks: ['B1', 'B99'] }],
    })
  );
  expect(result.files[0]?.text).toBe(text);
});

it('does not pull an excluded company back in through block context', async () => {
  const text =
    'A'.repeat(11900) +
    'SECRET\n' +
    'Introducere.\n'.repeat(15) +
    'Clientul este Alfa SRL\n' +
    'Activitate.\n'.repeat(800);
  const res = await discoverEvidence(
    [{ path: 'firmă.docx', text }],
    { provider, client: alfa },
    async (files) => ({
      files: files.map((f, i) =>
        i === 0
          ? passage(f.passageId, 'Beta SA', '11122232')
          : { ...passage(f.passageId, alfa.legalName, alfa.cui), clientBlocks: ['B1'] }
      ),
    })
  );
  expect(res.files[0]?.text).toContain('Clientul este Alfa');
  expect(res.files[0]?.text).not.toContain('SECRET');
  expect(res.files[0]?.text.length).toBeLessThan(3500);
});

it('includes the heading when only a late block in a table carries a client fact', async () => {
  const text =
    'Dotări pentru depozit\n| Articol | Număr |\n' +
    '|   |   |\n'.repeat(650) +
    '| Stingător | 8 |';
  const result = await discoverEvidence(
    [{ path: 'Listă.docx', text }],
    { provider },
    async ([f]) => {
      const block = [...f!.text.matchAll(/^\[(B\d+)\]/gm)].at(-1)![1]!;
      return {
        files: [
          {
            ...passage(f!.passageId, null, null),
            kind: 'own_instructions',
            domain: 'ssm',
            clientBlocks: [block],
          },
        ],
      };
    }
  );
  expect(result.files[0]?.text).toContain('Dotări pentru depozit\n| Articol | Număr |');
  expect(result.files[0]?.text).toContain('| Stingător | 8 |');
  expect(result.files[0]?.text.length).toBeLessThan(text.length);
});

it('retains the whole client table even when discovery names only one post in an earlier block', async () => {
  const rows =
    '| Post | Echipament | Cantitate |\n| Ambalator | Mănuși | 2 |\n| Manipulant | Bocanci | 1 |';
  const text = 'Dotări individuale\n' + 'Reguli.\n'.repeat(2100) + rows;
  const result = await discoverEvidence(
    [{ path: 'Listă.docx', text }],
    { provider },
    async (files) => ({
      files: files.map((f, i) => ({
        ...passage(f.passageId, null, null, i === 0),
        kind: 'other',
        clientBlocks: ['B1'],
      })),
    })
  );
  expect(result.files[0]?.text).toContain(rows);
});

it('does not reintroduce a foreign register when retaining a client table', async () => {
  const other = '| Post | Echipament |\n| Străin | Cască |\n';
  const own = '| Post | Echipament |\n| Ambalator | Mănuși |\n';
  const text = other + 'a'.repeat(11950) + '\n' + own;
  const result = await discoverEvidence(
    [{ path: 'Dosar.docx', text }],
    { provider, client: alfa },
    async (files) => ({
      files: files.map((f, i) =>
        i === 0
          ? passage(f.passageId, 'Beta SA', '11122232')
          : passage(f.passageId, alfa.legalName, alfa.cui)
      ),
    })
  );
  expect(result.files[0]?.text).toContain(own);
  expect(result.files[0]?.text).not.toContain('Cască');
});

it('classifies a decision behind an illegible cover and keeps its equipment table', async () => {
  const rows = '| Post | EIP | Nr |\n| Sudor | mănuși | 2 |';
  const text =
    '#&% garbled ocr ~~\n'.repeat(700) +
    'DECIZIE privind EIP pentru postul Sudor\n' +
    'Text explicativ al deciziei.\n'.repeat(200) +
    rows;
  const result = await discoverEvidence(
    [{ path: 'decizie.pdf', text }],
    { provider },
    async (files) => ({
      files: files.map((f, i) =>
        i === 0
          ? { ...passage(f.passageId, null, null, false), purposes: ['illegible'] }
          : { ...passage(f.passageId, alfa.legalName, alfa.cui), clientBlocks: ['B1'] }
      ),
    })
  );
  expect(result.files[0]?.coverage).toBe('partial');
  expect(result.files[0]?.triage?.kind).toBe('decision');
  expect(result.files[0]?.text).toContain(rows);
});

it('accepts ID decoration without matching a filename or accepting a duplicate', async () => {
  const text = 'Text general.\n'.repeat(610);
  let calls = 0;
  const result = await discoverEvidence([{ path: 'P1', text }], { provider }, async ([f]) => {
    calls++;
    const wrapped = {
      ...passage(' === FILE: ' + f!.passageId + ' === ', null, null),
      clientBlocks: ['[B2]'],
    };
    return { files: calls === 1 ? [wrapped, passage(f!.passageId, null, null, false)] : [wrapped] };
  });
  expect(calls).toBe(2);
  expect(result.incomplete).toBeNull();
  expect(result.files[0]?.text.length).toBeGreaterThan(0);
  expect(result.files[0]?.text.length).toBeLessThan(3500);
});

describe('employer names repeated from the path', () => {
  const client = { legalName: 'Arin Atelier Textil SRL', cui: '12345674' };
  const path = 'Dosare/ARIN/Instrucțiuni.docx';
  const page = (start: string) => start.padEnd(11999, ' ') + '\n';
  const cover = page(client.legalName);
  const own = 'Art. 9. Ultima parte a instrucțiunii.';
  const label = 'Arin';

  it('keeps the employer across batches when later passages repeat only a folder word', async () => {
    const input = [
      ...Array.from({ length: 46 }, (_, i) => ({ path: `cover-${i}.docx`, text: 'Copertă' })),
      {
        path,
        text: cover + page('Art. 1. Se citește fișa.') + page(own) + 'Art. 10. Se verifică fișa.',
      },
    ];
    let batches = 0;
    const result = await discoverEvidence(input, { provider }, async (files) => {
      batches++;
      return {
        files: files.map((f) =>
          f.path !== path
            ? passage(f.passageId, null, null, false)
            : {
                ...passage(
                  f.passageId,
                  batches === 1 ? client.legalName : label,
                  null,
                  batches !== 1
                ),
                purposes: batches === 1 ? [] : ['instructions_ssm'],
              }
        ),
      };
    });
    expect(batches).toBe(2);
    expect(result.sorting.company?.name).toBe(client.legalName);
    expect(result.files.at(-1)?.excluded).toBeUndefined();
    expect(result.files.at(-1)?.text).toContain(own);
    expect(result.files.at(-1)?.purposes).toEqual(['instructions_ssm']);
  });

  it.each([
    ['a different CUI', label, '11122232', own],
    ['a name printed in the passage', label, null, label + '\n' + own],
    ['a different company', 'Arin SA', null, own],
    ['an unrelated word', 'Mesteacăn', null, own],
  ] as const)('still excludes %s and its unnamed continuation', async (_, name, cui, body) => {
    const text = cover + page(body) + 'Copie străină';
    const result = await discoverEvidence(
      [{ path, text }],
      { provider, client },
      async (files) => ({
        files: files.map((f, i) =>
          passage(f.passageId, [client.legalName, name, null][i]!, i === 1 ? cui : null)
        ),
      })
    );
    expect(result.files[0]?.excluded).toHaveLength(2);
    expect(result.files[0]?.text).not.toContain('Copie străină');
  });

  it.each([
    ['a full name only inferred by the sorter', path, page('Copertă')],
    ['a partial path token', 'Dosare/Arinul/Document.docx', cover],
  ])('does not infer continuity from %s', async (_, source, first) => {
    const result = await discoverEvidence(
      [{ path: source, text: first + own }],
      { provider, client },
      async ([a, b]) => ({
        files: [passage(a!.passageId, client.legalName, null), passage(b!.passageId, label, null)],
      })
    );
    expect(result.files[0]?.excluded).toHaveLength(1);
  });

  it('keeps a sister company’s section excluded until the client is identified again', async () => {
    const target = { legalName: 'Arin SRL', cui: '11122232' };
    const text = page(target.legalName) + cover + page('Continuare străină') + 'Din nou la client';
    const result = await discoverEvidence(
      [{ path, text }],
      { provider, client: target },
      async ([a, b, c, d]) => ({
        files: [
          passage(a!.passageId, target.legalName, target.cui),
          passage(b!.passageId, client.legalName, client.cui),
          passage(c!.passageId, label, null),
          passage(d!.passageId, null, target.cui),
        ],
      })
    );
    expect(result.files[0]?.excluded).toHaveLength(2);
    expect(result.files[0]?.text).not.toContain('Continuare străină');
    expect(result.files[0]?.text).toContain('Din nou la client');
  });

  it.each([null, label, client.legalName])(
    'restores the printed employer after a foreign section when its CUI returns with label %s',
    async (middle) => {
      const text = cover + page('Beta SRL') + page(client.cui) + own;
      const result = await discoverEvidence(
        [{ path, text }],
        { provider, client },
        async ([a, b, c, d]) => ({
          files: [
            passage(a!.passageId, client.legalName, client.cui),
            passage(b!.passageId, 'Beta SRL', '11122232'),
            passage(c!.passageId, middle, client.cui),
            passage(d!.passageId, label, null),
          ],
        })
      );
      expect(result.files[0]?.excluded).toEqual([{ start: 12000, end: 24000 }]);
      expect(result.files[0]?.text).toContain(own);
    }
  );

  it.each([null, client.legalName])(
    'resumes a foreign section by CUI with label %s only in the file that printed its name',
    async (middle) => {
      const target = { legalName: 'Arin SRL', cui: '11122232' };
      const tail = page(client.cui) + own;
      const result = await discoverEvidence(
        [
          { path, text: cover + page(target.legalName) + tail },
          { path: 'Arin/Anexă.docx', text: tail },
        ],
        { provider, client: target },
        async ([a, b, c, d, e, f]) => ({
          files: [
            passage(a!.passageId, client.legalName, client.cui),
            passage(b!.passageId, target.legalName, target.cui),
            passage(c!.passageId, middle, client.cui),
            passage(d!.passageId, label, null),
            passage(e!.passageId, middle, client.cui),
            passage(f!.passageId, label, null),
          ],
        })
      );
      expect(result.files[0]?.text).not.toContain(own);
      expect(result.files[0]?.text).toContain(target.legalName);
      expect(result.files[1]?.text).toContain(own);
    }
  );

  it.each([null, label])(
    'keeps the printed name across a matching CUI with label %s',
    async (middle) => {
      const result = await discoverEvidence(
        [
          { path, text: cover + page(client.cui) + own },
          { path: 'Decizie.docx', text: client.legalName },
        ],
        { provider },
        async ([a, b, c, d]) => ({
          files: [
            passage(a!.passageId, client.legalName, client.cui, false),
            passage(b!.passageId, middle, client.cui),
            passage(c!.passageId, label, null),
            passage(d!.passageId, client.legalName, null),
          ],
        })
      );
      expect(result.sorting.files[1]?.outcome).toBe('read');
      expect(result.files[0]?.triage?.companyName).toBe(client.legalName);
      expect(result.sorting.company).toEqual({ name: client.legalName, cui: client.cui });
      expect(result.files[0]?.excluded).toBeUndefined();
      expect(result.files[0]?.text).toContain(own);
    }
  );

  it('does not re-open an excluded section or carry an employer across files', async () => {
    const result = await discoverEvidence(
      [
        { path, text: cover + page('Beta SRL') + 'Continuare străină' },
        { path: 'Arin/Anexă.docx', text: 'Fără nume' },
      ],
      { provider, client },
      async (files) => ({
        files: files.map((f, i) =>
          passage(f.passageId, [client.legalName, 'Beta SRL', label, label][i]!, null)
        ),
      })
    );
    expect(result.files[0]?.excluded).toHaveLength(2);
    expect(result.files[0]?.text).not.toContain('Continuare străină');
    expect(result.files[1]?.excluded).toHaveLength(1);
  });

  it('retains the established client after an unnamed passage but not when the word is in the overlapping context', async () => {
    for (const context of ['', label]) {
      const mid = '.'.repeat(11980) + context + '\n';
      const result = await discoverEvidence(
        [{ path, text: cover + mid + own }],
        { provider, client },
        async (files) => ({
          files: files.map((f, i) =>
            passage(f.passageId, [client.legalName, null, label][i]!, null)
          ),
        })
      );
      expect(Boolean(result.files[0]?.excluded)).toBe(Boolean(context));
    }
  });
});

describe('concurrent discovery batches', () => {
  // ~102k chars produces 9 marked passages (~112k chars), so each file fills exactly one batch.
  const oneBatchBody = 'x'.repeat(102_000);

  it('runs independent batches in parallel up to the concurrency cap and keeps deterministic order', async () => {
    const input = Array.from({ length: 6 }, (_, i) => ({
      path: `doc-${i}.docx`,
      text: `Document ${i} Alfa SRL\n${oneBatchBody}`,
    }));
    let active = 0;
    let peak = 0;
    const moreByBatch = new Map<number, boolean>();
    const result = await discoverEvidence(input, { provider }, async (files, more) => {
      const batchNum = Number(files[0]!.path.match(/\d+/)![0]);
      moreByBatch.set(batchNum, more);
      active += 1;
      peak = Math.max(peak, active);
      await new Promise((resolve) => setTimeout(resolve, (6 - batchNum) * 5));
      active -= 1;
      return {
        files: files.map((file) => ({
          ...passage(file.passageId, 'Alfa SRL', '12345674'),
          purposes: file.path === 'doc-5.docx' ? ['risks'] : [],
        })),
      };
    });

    expect(peak).toBeGreaterThan(1);
    expect(peak).toBeLessThanOrEqual(4);
    expect(Array.from({ length: 6 }, (_, i) => moreByBatch.get(i))).toEqual([
      true,
      true,
      true,
      true,
      true,
      false,
    ]);
    expect(result.incomplete).toBeNull();
    expect(result.files.map((file) => file.path)).toEqual(input.map((file) => file.path));
    expect(result.files[5]?.purposes).toEqual(['risks']);
  });

  it('settles in-flight sibling batches and starts no retries after a sibling fails', async () => {
    const input = Array.from({ length: 6 }, (_, i) => ({
      path: `doc-${i}.docx`,
      text: `Document ${i} Alfa SRL\n${oneBatchBody}`,
    }));
    const settled: number[] = [];
    const started: number[] = [];
    let retryCalls = 0;

    await expect(
      discoverEvidence(input, { provider }, async (files) => {
        if (files.length === 1) {
          retryCalls += 1;
          return { files: files.map((file) => passage(file.passageId, 'Alfa SRL', '12345674')) };
        }
        const batchNum = Number(files[0]!.path.match(/\d+/)![0]);
        started.push(batchNum);
        if (batchNum === 0) {
          await new Promise((resolve) => setTimeout(resolve, 5));
          throw new Error('gateway down');
        }
        await new Promise((resolve) => setTimeout(resolve, 25));
        settled.push(batchNum);
        return {
          files: files.slice(1).map((file) => passage(file.passageId, 'Alfa SRL', '12345674')),
        };
      })
    ).rejects.toThrow('gateway down');

    expect(settled.sort((a, b) => a - b)).toEqual([1, 2, 3]);
    expect(started).toEqual([0, 1, 2, 3]);
    expect(retryCalls).toBe(0);
  });

  it('allocates omission retries deterministically in passage order regardless of response timing', async () => {
    const input = Array.from({ length: 22 }, (_, i) => ({
      path: `doc-${i}.docx`,
      text: `Document ${i} Alfa SRL\n${oneBatchBody}`,
    }));

    const runWithDelays = async (delayForBatch: (batchNum: number) => number) => {
      const retriedIds: string[][] = [];
      const result = await discoverEvidence(input, { provider }, async (files) => {
        const batchNum = Number(files[0]!.path.match(/\d+/)![0]);
        if (files.length === 1) {
          retriedIds.push(files.map((file) => file.passageId));
          return { files: [passage(files[0]!.passageId, 'Alfa SRL', '12345674')] };
        }
        await new Promise((resolve) => setTimeout(resolve, delayForBatch(batchNum)));
        const omitFirst = batchNum < 6;
        return {
          files: (omitFirst ? files.slice(1) : files).map((file) =>
            passage(file.passageId, 'Alfa SRL', '12345674')
          ),
        };
      });
      return { retriedIds: retriedIds.sort(), result };
    };

    const fastFirst = await runWithDelays((batchNum) => batchNum);
    const slowFirst = await runWithDelays((batchNum) => 22 - batchNum);

    expect(fastFirst.retriedIds).toEqual(slowFirst.retriedIds);
    expect(fastFirst.retriedIds).toHaveLength(2);
    expect(fastFirst.result).toEqual(slowFirst.result);
    expect(fastFirst.result.incomplete).toBe('budget');
    expect(fastFirst.result.files[0]?.coverage).toBe('examined');
    expect(fastFirst.result.files[1]?.coverage).toBe('examined');
    expect(fastFirst.result.files[2]?.coverage).toBe('partial');
  });

  it('stops materializing passages beyond the discovery batch budget', async () => {
    const touched: number[] = [];
    const input = Array.from({ length: 40 }, (_, i) => {
      const file = { path: `doc-${i}.docx`, text: '' };
      Object.defineProperty(file, 'text', {
        enumerable: true,
        get() {
          touched.push(i);
          return `Document ${i}\n${oneBatchBody}`;
        },
      });
      return file;
    });

    let calls = 0;
    let maxTouchedBeforeAsk: number | null = null;
    const result = await discoverEvidence(input, { provider }, async (files) => {
      maxTouchedBeforeAsk ??= Math.max(...touched);
      calls += 1;
      return { files: files.map((file) => passage(file.passageId, 'Alfa SRL', '12345674')) };
    });

    expect(calls).toBe(24);
    expect(result.incomplete).toBe('budget');
    expect(result.files[23]?.coverage).toBe('examined');
    expect(result.files[24]?.coverage).toBe('unexamined');
    expect(result.files[39]?.coverage).toBe('unexamined');
    expect(maxTouchedBeforeAsk).toBeLessThanOrEqual(24);
  });
});
