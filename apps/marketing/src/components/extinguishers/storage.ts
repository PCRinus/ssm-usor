const prefix = 'ssmusor:stingatoare:v1:';

export function loadDraft(tab: string): FormData | null {
  try {
    const raw = window.sessionStorage.getItem(prefix + tab);
    if (!raw) return null;
    const entries: unknown = JSON.parse(raw);
    if (!Array.isArray(entries) || entries.length > 350) return null;
    const data = new FormData();
    for (const entry of entries) {
      if (!Array.isArray(entry) || entry.length !== 2 || entry.some((x) => typeof x !== 'string'))
        return null;
      data.append(entry[0], entry[1]);
    }
    return data;
  } catch {
    return null;
  }
}

export function saveDraft(tab: string, data: FormData) {
  try {
    window.sessionStorage.setItem(prefix + tab, JSON.stringify([...data]));
  } catch {
    return false;
  }
  return true;
}
