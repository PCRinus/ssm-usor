const kinds = {
  lege: 'Legea',
  hg: 'H.G.',
  oug: 'O.U.G.',
  og: 'O.G.',
  omai: 'O.M.A.I.',
} as const;

/** The legislation monitor's act ids, such as `hg-1425-2006`. */
export const actIdPattern = new RegExp(`^(${Object.keys(kinds).join('|')})-([1-9]\\d*)-(\\d{4})$`);

export function actName(id: string): string {
  const match = actIdPattern.exec(id);
  if (!match) throw new Error(`Unknown act id: ${id}`);
  const [, kind, number, year] = match;
  return `${kinds[kind as keyof typeof kinds]} nr. ${number}/${year}`;
}

export function actUrl(portalId: number): string {
  return `https://legislatie.just.ro/Public/DetaliiDocument/${portalId}`;
}
