import { execFileSync } from 'node:child_process';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { checkProductionCheckout } from './env';

vi.mock('node:child_process', () => ({ execFileSync: vi.fn() }));

const read = vi.mocked(execFileSync);
const deployed = 'a'.repeat(40);
const current = 'b'.repeat(40);

afterEach(() => {
  vi.unstubAllEnvs();
  read.mockReset();
});

describe('production checkout', () => {
  it('accepts a clean checkout of the deployed tag even when main is ahead', () => {
    vi.stubEnv('GITHUB_ACTIONS', 'true');
    vi.stubEnv('GITHUB_SHA', current);
    vi.stubEnv('RADAR_PRODUCTION_COMMIT', deployed);
    read.mockReturnValueOnce(deployed).mockReturnValueOnce('');
    expect(() => checkProductionCheckout()).not.toThrow();
    expect(read).toHaveBeenCalledWith('git', ['rev-parse', 'HEAD'], expect.anything());
  });

  it.each([undefined, '', 'main', '2026.12.15.3'])('stops without a resolved SHA (%s)', (sha) => {
    vi.stubEnv('GITHUB_ACTIONS', 'true');
    vi.stubEnv('RADAR_PRODUCTION_COMMIT', sha);
    expect(() => checkProductionCheckout()).toThrow('Cannot identify');
    expect(read).not.toHaveBeenCalled();
  });

  it('refuses main ahead of production for a local import', () => {
    vi.stubEnv('GITHUB_ACTIONS', undefined);
    vi.stubEnv('RADAR_PRODUCTION_COMMIT', current);
    read.mockReturnValueOnce(deployed).mockReturnValueOnce(current);
    expect(() => checkProductionCheckout()).toThrow(deployed);
    expect(read).toHaveBeenCalledWith('bash', ['scripts/production-commit.sh'], expect.anything());
  });

  it('rejects local changes even on the production commit', () => {
    vi.stubEnv('GITHUB_ACTIONS', 'true');
    vi.stubEnv('RADAR_PRODUCTION_COMMIT', deployed);
    read.mockReturnValueOnce(deployed).mockReturnValueOnce(' M src/phones.ts');
    expect(() => checkProductionCheckout()).toThrow('clean importer');
  });
});
