const storageKey = 'capture-pseudonym';

interface Pseudonym {
  id: string;
  owner: string;
}

let current: Pseudonym | null = null;

function stored(): Pseudonym | null {
  try {
    return JSON.parse(sessionStorage.getItem(storageKey) ?? 'null') as Pseudonym | null;
  } catch {
    return null;
  }
}

// Enough to notice, after a reload, that the account or participation changed. Sixteen bits salted
// with the pseudonym match far too many accounts to name one, so storage holds no account id.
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
  const kept = current ?? stored();
  if (kept && kept.owner === ownerMark(kept.id, scope)) {
    current = kept;
    return kept.id;
  }
  if (typeof crypto.randomUUID !== 'function') return null;
  const id = crypto.randomUUID();
  current = { id, owner: ownerMark(id, scope) };
  try {
    sessionStorage.setItem(storageKey, JSON.stringify(current));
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
