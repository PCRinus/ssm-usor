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
          path: files[0]!.path,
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
  expect(result.incomplete).toBe(true);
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
