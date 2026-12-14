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
          path: file.path,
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
          path: files.length > 1 ? files[0]!.path : 'altered',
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
        path: file.path,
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
              path: file.path,
              kind: 'decision',
              companyName: 'Alfa SRL',
              companyCui: '12345674',
              domain: null,
              carriesClientData: true,
              purposes: [],
            }
          : {
              path: file.path,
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
  path: string,
  companyName: string | null,
  companyCui: string | null,
  filled = true
) => ({
  path,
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
      files: files.map(({ path }, i) =>
        i === named ? passage(path, 'Beta SA', '11122232', i === 1) : passage(path, null, null)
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
      passage(files[0]!.path, alfa.legalName, alfa.cui, false),
      passage(files[1]!.path, provider.name, provider.cui),
    ],
  }));
  expect(result.sorting.company).toEqual({ name: alfa.legalName, cui: alfa.cui });
  expect(result.files[0]!.text.length).toBeGreaterThan(0);
  expect(result.files[0]!.excluded).toBeUndefined();
});
it('retries only missing passages and retains the original response for the others', async () => {
  const requests: string[][] = [];
  const result = await discoverEvidence(pair, { provider }, async (files) => {
    requests.push(files.map((file) => file.path));
    return { files: [passage(files[0]!.path, null, null)] };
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
    return { files: files.slice(1).map((file) => passage(file.path, null, null)) };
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
          passage(files[0]!.path, 'Protect SSM S.R.L.', '88888881', false),
          { ...passage(files[1]!.path, null, null), purposes: ['risks'] },
        ],
      })
    );
    expect(result.sorting.files[0]?.outcome).toBe(cui ? 'other_company' : 'read');
    expect(result.files[0]?.purposes).toEqual(cui ? [] : ['risks']);
    expect(Boolean(result.files[0]?.text)).toBe(!cui);
  }
);
