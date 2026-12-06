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

// Without --env, the workflow's environment names the project. Radar runs on non-prod only until
// production is switched on (ADR 049), so any other project is refused.
function environmentTarget(env: NodeJS.ProcessEnv): Target {
  const parsed = z
    .object({ SUPABASE_URL: z.url(), SUPABASE_SECRET_KEY: z.string().min(1) })
    .safeParse(env);
  if (!parsed.success)
    throw new Error('Pass --env local|non-prod, or set SUPABASE_URL and SUPABASE_SECRET_KEY.');
  if (new URL(parsed.data.SUPABASE_URL).hostname !== `${nonProdRef}.supabase.co`)
    throw new Error('SUPABASE_URL does not point at non-prod; nothing was written.');
  return {
    label: new URL(parsed.data.SUPABASE_URL).hostname,
    url: parsed.data.SUPABASE_URL,
    secretKey: parsed.data.SUPABASE_SECRET_KEY,
  };
}

export function resolveTarget(
  name: string | undefined,
  options: { cwd: string; env: NodeJS.ProcessEnv }
): Target {
  if (name === 'local') return localTarget(options.cwd);
  if (name === 'non-prod') return nonProdTarget(options.cwd);
  if (name === undefined) return environmentTarget(options.env);
  throw new Error(`Unknown --env ${name}; use local or non-prod.`);
}
