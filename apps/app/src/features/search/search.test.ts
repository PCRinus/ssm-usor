import { afterEach, describe, expect, it, vi } from 'vitest';

import { matchHelp } from './help-search';
import { matchStaticItems } from './match';
import { buildPagesRegistry, resolvePageRef } from './pages-registry';
import { readRecentItems, saveRecentItems, withRecentItem } from './recents';

const clientId = '11111111-1111-4111-8111-111111111111';
const employeeId = '22222222-2222-4222-8222-222222222222';

const destinations = (pages: ReturnType<typeof buildPagesRegistry>) =>
  pages.map((page) => page.link.to);

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe('buildPagesRegistry', () => {
  it('leaves owner-only pages to owners and feature pages to plans that have them', () => {
    const specialist = destinations(
      buildPagesRegistry({ isOwner: false, features: { offers: true, radar: true } })
    );
    expect(specialist).toEqual(
      expect.arrayContaining(['/dashboard', '/clienti', '/organizatie/echipa'])
    );
    expect(specialist).not.toContain('/oferte');
    expect(specialist).not.toContain('/radar');
    expect(specialist).not.toContain('/organizatie/raport-itm');
    expect(specialist).not.toContain('/organizatie/export-date');

    const owner = destinations(
      buildPagesRegistry({ isOwner: true, features: { offers: true, radar: false } })
    );
    expect(owner).toEqual(
      expect.arrayContaining(['/oferte', '/organizatie/raport-itm', '/organizatie/export-date'])
    );
    expect(owner).not.toContain('/radar');
    expect(
      destinations(buildPagesRegistry({ isOwner: true, features: { offers: true, radar: true } }))
    ).toContain('/radar');
    expect(destinations(buildPagesRegistry({ isOwner: true, features: undefined }))).not.toContain(
      '/radar'
    );
  });

  it("adds a client's sections only on that client's pages, leading to that client", () => {
    expect(
      buildPagesRegistry({ isOwner: true, features: undefined }).some((page) =>
        page.link.to.startsWith('/clienti/$clientId')
      )
    ).toBe(false);

    const specialist = buildPagesRegistry({
      isOwner: false,
      features: undefined,
      client: { id: clientId, name: 'Hotel Carpați SRL' },
    });
    const workplaces = specialist.find((page) => page.label === 'Puncte de lucru');
    expect(workplaces?.link).toEqual({
      to: '/clienti/$clientId/detalii',
      params: { clientId },
      hash: 'puncte-de-lucru',
    });
    expect(workplaces?.context).toBe('Hotel Carpați SRL');
    expect(destinations(specialist)).not.toContain('/clienti/$clientId/contract');

    expect(
      destinations(
        buildPagesRegistry({ isOwner: true, features: undefined, client: { id: clientId } })
      )
    ).toContain('/clienti/$clientId/contract');
  });

  it("adds a worker's tabs only on that worker's pages", () => {
    const onClient = buildPagesRegistry({
      isOwner: true,
      features: undefined,
      client: { id: clientId },
    });
    expect(onClient.some((page) => page.ref.scope === 'worker')).toBe(false);

    const tabs = buildPagesRegistry({
      isOwner: true,
      features: undefined,
      client: { id: clientId },
      worker: { clientId, id: employeeId, name: 'Popescu Ion' },
    }).filter((page) => page.ref.scope === 'worker');
    expect(tabs.map((page) => page.label)).toEqual([
      'Date',
      'Instruire SSM',
      'Instruire SU',
      'Documente',
      'Portal',
    ]);
    expect(tabs[0]?.link).toEqual({
      to: '/clienti/$clientId/angajati/$employeeId',
      params: { clientId, employeeId },
    });
  });
});

describe('matchStaticItems', () => {
  const pages = buildPagesRegistry({
    isOwner: true,
    features: { offers: true, radar: true },
    client: { id: clientId, name: 'Hotel Carpați SRL' },
  });
  const labels = (query: string) => matchStaticItems(pages, query, 20).map((page) => page.label);

  it('ignores diacritics and case, and matches the written synonyms', () => {
    expect(labels('INSTRUCTIUNI')).toContain('Instrucțiuni proprii');
    expect(labels('setari')).toEqual(['Setări']);
    expect(labels('invitatii')).toContain('Portal și semnături');
    expect(labels('facturi')).toEqual(['Abonament']);
    expect(labels('colegi')).toEqual(['Echipă']);
  });

  it('requires every term to match', () => {
    expect(labels('documente su')).toContain('Documente SU de actualizat');
    expect(labels('documente su')).not.toContain('Documente SSM de actualizat');
    expect(labels('facturi colegi')).toEqual([]);
  });

  it("does not match a page by its second line, such as the client's name", () => {
    expect(labels('carpati')).toEqual([]);
  });

  it('matches one or two letters only at the start of a word', () => {
    const table = [{ label: 'Tabelul echipei' }];
    expect(matchStaticItems(table, 'ab', 5)).toEqual([]);
    expect(matchStaticItems(table, 'ech', 5)).toEqual(table);
    expect(matchStaticItems(table, 'abe', 5)).toEqual(table);
  });

  it('puts a label that starts with the term first and keeps to the limit', () => {
    expect(labels('ab')[0]).toBe('Abilitări');
    expect(matchStaticItems(pages, 'a', 5)).toHaveLength(5);
    expect(labels(' -- ')).toEqual([]);
  });
});

describe('matchHelp', () => {
  it('finds articles with no topics and headings, each with its address', () => {
    vi.stubEnv('VITE_HELP_URL', 'https://ajutor.example.ro/');
    expect(matchHelp('crearea contului')).toContainEqual({
      id: 'help:/primii-pasi/crearea-contului/',
      label: 'Crearea contului și a organizației',
      context: undefined,
      href: 'https://ajutor.example.ro/primii-pasi/crearea-contului/',
    });
    const cnp = matchHelp('cnp');
    expect(cnp.length).toBeGreaterThan(0);
    expect(cnp[0]?.href).toMatch(/^https:\/\/ajutor\.example\.ro\/.+#/);
  });

  it('finds nothing when the build has no help site', () => {
    vi.stubEnv('VITE_HELP_URL', undefined);
    vi.stubEnv('DEV', false);
    expect(matchHelp('cnp')).toEqual([]);
  });
});

describe('recent items', () => {
  const userId = 'user-1';
  const client = (id: string) => ({ kind: 'client' as const, id, title: id, subtitle: '' });

  it('keep the last five, newest first, without repeats', () => {
    let items = ['a', 'b', 'c', 'd', 'e', 'f'].reduce(
      (list, id) => withRecentItem(list, client(id)),
      [] as ReturnType<typeof withRecentItem>
    );
    expect(items.map((item) => item.kind === 'client' && item.id)).toEqual([
      'f',
      'e',
      'd',
      'c',
      'b',
    ]);
    items = withRecentItem(items, client('c'));
    saveRecentItems(userId, items);
    expect(readRecentItems(userId).map((item) => item.kind === 'client' && item.id)).toEqual([
      'c',
      'f',
      'e',
      'd',
      'b',
    ]);
    expect(readRecentItems('someone-else')).toEqual([]);
  });

  it('read as empty and save without throwing when storage fails', () => {
    localStorage.setItem('ssm-usor:search-recent:user-1', '{not json');
    expect(readRecentItems(userId)).toEqual([]);
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(readRecentItems(userId)).toEqual([]);
    expect(() => saveRecentItems(userId, [client('a')])).not.toThrow();
  });

  it('lose the privacy choices while an admin acts as a member', () => {
    const ref = { scope: 'settings', section: 'confidentialitate' } as const;
    const access = { isOwner: true, features: undefined };
    const labels = (impersonating: boolean) =>
      buildPagesRegistry({ ...access, impersonating }).map((page) => page.label);
    expect(labels(false)).toContain('Confidențialitate');
    expect(labels(true)).not.toContain('Confidențialitate');
    expect(resolvePageRef(ref, access)?.label).toBe('Confidențialitate');
    expect(resolvePageRef(ref, { ...access, impersonating: true })).toBeUndefined();
  });

  it('find a recent page again only while the member may still see it', () => {
    expect(
      resolvePageRef({ scope: 'app', to: '/oferte' }, { isOwner: false, features: undefined })
    ).toBeUndefined();
    expect(
      resolvePageRef({ scope: 'app', to: '/oferte' }, { isOwner: true, features: undefined })?.label
    ).toBe('Oferte');
    expect(
      resolvePageRef(
        { scope: 'client', clientId, clientName: 'Hotel Carpați SRL', section: 'contract' },
        { isOwner: false, features: undefined }
      )
    ).toBeUndefined();
    expect(
      resolvePageRef(
        { scope: 'client', clientId, clientName: 'Hotel Carpați SRL', section: 'documents' },
        { isOwner: false, features: undefined }
      )
    ).toMatchObject({ label: 'Documentație SSM', context: 'Hotel Carpați SRL' });
    expect(
      resolvePageRef({ scope: 'app', to: '/nu-exista' }, { isOwner: true, features: undefined })
    ).toBeUndefined();
  });
});
