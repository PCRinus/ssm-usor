const storageKey = 'capture-pseudonym';

interface Pseudonym {
  scope: string;
  id: string;
}

let current: Pseudonym | null = null;

function stored(): Pseudonym | null {
  try {
    return JSON.parse(sessionStorage.getItem(storageKey) ?? 'null') as Pseudonym | null;
  } catch {
    return null;
  }
}

// Random, not a hash of the account: a hash could be recomputed and matched to the person. Call it
// only once capture is allowed, since no identifier may exist before that (ADR 056).
export function sessionPseudonym(accountId: string, participationId = '') {
  const scope = `${accountId}/${participationId}`;
  const kept = current ?? stored();
  if (kept?.scope === scope) {
    current = kept;
    return kept.id;
  }
  current = { scope, id: crypto.randomUUID() };
  try {
    sessionStorage.setItem(storageKey, JSON.stringify(current));
  } catch {
    // Storage refused by the browser: the pseudonym then lasts until the page is reloaded.
  }
  return current.id;
}

export function forgetSessionPseudonym() {
  current = null;
  try {
    sessionStorage.removeItem(storageKey);
  } catch {
    // Nothing was stored where storage is refused.
  }
}
