import { describe, expect, it } from 'vitest';

import { actName, actUrl } from './acts';

describe('act names', () => {
  it('derives the name from the legislation id', () => {
    expect(actName('hg-1425-2006')).toBe('H.G. nr. 1425/2006');
    expect(actName('lege-319-2006')).toBe('Legea nr. 319/2006');
    expect(actName('oug-195-2002')).toBe('O.U.G. nr. 195/2002');
    expect(actName('og-1-2000')).toBe('O.G. nr. 1/2000');
    expect(actName('omai-163-2007')).toBe('O.M.A.I. nr. 163/2007');
  });

  it('refuses an id of an unknown kind', () => {
    expect(() => actName('ordin-5-2020')).toThrow();
  });

  it('links to the act on the legislation portal', () => {
    expect(actUrl(76337)).toBe('https://legislatie.just.ro/Public/DetaliiDocument/76337');
  });
});
