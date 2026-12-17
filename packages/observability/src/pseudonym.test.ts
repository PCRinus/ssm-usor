import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const account = 'aaaaaaaa-0000-4000-8000-000000000001';
const otherAccount = 'bbbbbbbb-0000-4000-8000-000000000001';

// A fresh module is what a reloaded page has: the tab's storage without the memory.
async function loadPage() {
  vi.resetModules();
  return import('./pseudonym');
}

beforeEach(() => sessionStorage.clear());
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('session pseudonym', () => {
  it('is a random id that carries nothing of the account', async () => {
    const { sessionPseudonym } = await loadPage();
    const id = sessionPseudonym(account);
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    expect(id).not.toBe(account);
    expect(JSON.stringify({ ...sessionStorage })).not.toContain(account);
  });

  it('is missing where the browser has no random ids', async () => {
    const { sessionPseudonym } = await loadPage();
    vi.stubGlobal('crypto', {});
    expect(sessionPseudonym(account)).toBeNull();
    expect(sessionStorage).toHaveLength(0);
  });

  it('stays the same through the session and a reload', async () => {
    const first = (await loadPage()).sessionPseudonym(account, 'participation-one');
    const { sessionPseudonym } = await loadPage();
    expect(sessionPseudonym(account, 'participation-one')).toBe(first);
    expect(sessionPseudonym(account, 'participation-one')).toBe(first);
  });

  it('changes with the account and the participation, and does not come back', async () => {
    const { sessionPseudonym } = await loadPage();
    const ids = [
      sessionPseudonym(account, 'participation-one'),
      sessionPseudonym(account, 'participation-two'),
      sessionPseudonym(otherAccount, 'participation-two'),
      sessionPseudonym(account, 'participation-one'),
    ];
    expect(new Set(ids).size).toBe(4);
  });

  it('is not linked to the next one once forgotten', async () => {
    const { forgetSessionPseudonym, sessionPseudonym } = await loadPage();
    const first = sessionPseudonym(account);
    forgetSessionPseudonym();
    expect(sessionStorage).toHaveLength(0);
    expect(sessionPseudonym(account)).not.toBe(first);
  });

  it('changes after a reload when the account did', async () => {
    const first = (await loadPage()).sessionPseudonym(account);
    expect((await loadPage()).sessionPseudonym(otherAccount)).not.toBe(first);
  });

  it('holds for the page where the browser refuses storage', async () => {
    const refuse = () => {
      throw new DOMException('Denied', 'SecurityError');
    };
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(refuse);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(refuse);
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(refuse);
    const { forgetSessionPseudonym, sessionPseudonym } = await loadPage();
    const first = sessionPseudonym(account);
    expect(sessionPseudonym(account)).toBe(first);
    forgetSessionPseudonym();
    expect(sessionPseudonym(account)).not.toBe(first);
  });
});
