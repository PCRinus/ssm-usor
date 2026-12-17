const storageKey = 'capture-pseudonym';

interface Pseudonym {
  id: string;
  owner: string;
}

let current: (Pseudonym & { scope: string }) | null = null;

function stored(): Pseudonym | null {
  try {
    return JSON.parse(sessionStorage.getItem(storageKey) ?? 'null') as Pseudonym | null;
  } catch {
    return null;
  }
}

// Enough to notice, after a reload, that the account or participation changed, without the account
// id in storage. Only someone who reads the tab's storage and already holds a list of account ids
// could test them against it.
function ownerMark(id: string, scope: string) {
  let hash = 0x811c9dc5;
  for (const character of `${id}/${scope}`) {
    hash = Math.imul(hash ^ character.charCodeAt(0), 0x01000193);
  }
  return ((hash ^ (hash >>> 16)) & 0xffff).toString(16);
}

// Random, not a hash of the account: a hash could be recomputed and matched to the person. Call it
// only once capture is allowed, since no identifier may exist before that (ADR 056). Null where the
// browser offers no randomUUID, as on a page not served over HTTPS; capture then stays off.
export function sessionPseudonym(accountId: string, participationId = ''): string | null {
  const scope = `${accountId}/${participationId}`;
  if (current?.scope === scope) return current.id;
  // Only a reloaded page relies on the mark, which two accounts can share: the page that made the
  // pseudonym knows whose it is.
  const kept = current ? null : stored();
  if (kept && kept.owner === ownerMark(kept.id, scope)) {
    current = { ...kept, scope };
    return kept.id;
  }
  if (typeof crypto.randomUUID !== 'function') return null;
  const id = crypto.randomUUID();
  const owner = ownerMark(id, scope);
  current = { id, owner, scope };
  try {
    sessionStorage.setItem(storageKey, JSON.stringify({ id, owner } satisfies Pseudonym));
  } catch {
    // Storage refused by the browser: the pseudonym then lasts until the page is reloaded.
  }
  return id;
}

export function forgetSessionPseudonym() {
  current = null;
  try {
    sessionStorage.removeItem(storageKey);
  } catch {
    // Nothing was stored where storage is refused.
  }
}
