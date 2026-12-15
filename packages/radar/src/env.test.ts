import { describe, expect, it } from 'vitest';

import { nonProdRef, resolveTarget } from './env';

describe('Radar import target', () => {
  const target = (name: string | undefined, url: string, key = 'sb_secret_test') =>
    resolveTarget(name, { cwd: '.', env: { SUPABASE_URL: url, SUPABASE_SECRET_KEY: key } });
  const production = 'https://auth.ssmusor.ro';
  const nonProd = `https://${nonProdRef}.supabase.co`;

  it('requires an explicit production destination and the exact production origin', () => {
    expect(target('production', production).url).toBe(production);
    expect(target(undefined, nonProd).url).toBe(nonProd);
    expect(() => target(undefined, production)).toThrow();
    for (const url of [
      nonProd,
      production + '.example',
      production + '/path',
      'http://auth.ssmusor.ro',
    ])
      expect(() => target('production', url)).toThrow();
    expect(() => target('production', production, '')).toThrow();
  });
});
