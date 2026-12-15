import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

import { z } from 'zod';

export const nonProdRef = 'vzgwbdxmimbcqftltmmo';

export interface Target {
  label: string;
  url: string;
  secretKey: string;
}

export function readDevVars(text: string) {
  const vars: Record<string, string> = {};
  for (const line of text.split('\n')) {
    const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/u.exec(line);
    if (match) vars[match[1]!] = match[2]!.replace(/^["']|["']$/gu, '');
  }
  return vars;
}

// The keys are read here so that whoever runs the import, an agent included, never sees them. A
// worktree has no apps/api/.dev.vars; it lives in the main checkout.
function nonProdTarget(cwd: string): Target {
  const common = execFileSync('git', ['rev-parse', '--git-common-dir'], { cwd, encoding: 'utf8' });
  const root = dirname(resolve(cwd, common.trim()));
  const vars = readDevVars(readFileSync(join(root, 'apps/api/.dev.vars'), 'utf8'));
  const url = vars.SUPABASE_URL;
  const secretKey = vars.SUPABASE_SECRET_KEY;
  if (!url || !secretKey)
    throw new Error('apps/api/.dev.vars lacks SUPABASE_URL or SUPABASE_SECRET_KEY.');
  if (new URL(url).hostname !== `${nonProdRef}.supabase.co`)
    throw new Error('apps/api/.dev.vars does not point at non-prod; nothing was written.');
  return { label: 'non-prod', url, secretKey };
}

function localTarget(cwd: string): Target {
  let output: string;
  try {
    output = execFileSync('supabase', ['status', '--output', 'json'], {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: 30_000,
    });
  } catch {
    throw new Error('Could not read the local Supabase settings; is the local stack running?');
  }
  const status = z
    .object({
      API_URL: z
        .url()
        .refine((value) => ['127.0.0.1', 'localhost'].includes(new URL(value).hostname)),
      SECRET_KEY: z.string().startsWith('sb_secret_'),
    })
    .parse(JSON.parse(output));
  return { label: 'local', url: status.API_URL, secretKey: status.SECRET_KEY };
}

const origins = {
  'non-prod': `https://${nonProdRef}.supabase.co`,
  production: 'https://auth.ssmusor.ro',
};

function environmentTarget(name: keyof typeof origins, env: NodeJS.ProcessEnv): Target {
  const url = origins[name];
  if (env.SUPABASE_URL !== url || !env.SUPABASE_SECRET_KEY?.startsWith('sb_secret_'))
    throw new Error(`Expected SUPABASE_URL=${url} and a Supabase secret key for ${name}.`);
  return { label: `${name} (${url})`, url, secretKey: env.SUPABASE_SECRET_KEY };
}

export function checkProductionCheckout() {
  const cwd = new URL('../', import.meta.url);
  const read = (command: string, args: string[]) =>
    execFileSync(command, args, { cwd, encoding: 'utf8' }).trim();
  const sha =
    process.env.GITHUB_ACTIONS === 'true'
      ? process.env.RADAR_PRODUCTION_COMMIT
      : read('bash', ['scripts/production-commit.sh']);
  if (!sha || !/^[0-9a-f]{40}$/u.test(sha))
    throw new Error('Cannot identify the deployed production commit.');
  if (read('git', ['rev-parse', 'HEAD']) !== sha)
    throw new Error(`Production Radar imports must run from the deployed commit ${sha}.`);
  if (read('git', ['status', '--porcelain', '--', '.', '../contracts']))
    throw new Error('Production Radar imports require a clean importer and contracts checkout.');
}

export function resolveTarget(
  name: string | undefined,
  options: { cwd: string; env: NodeJS.ProcessEnv }
): Target {
  if (name === 'local') return localTarget(options.cwd);
  if (name === 'non-prod') return nonProdTarget(options.cwd);
  if (name === 'production' || name === undefined)
    return environmentTarget(name ?? 'non-prod', options.env);
  throw new Error(`Unknown --env ${name}; use local, non-prod or production.`);
}
