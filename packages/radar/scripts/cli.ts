import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import process from 'node:process';
import { parseArgs } from 'node:util';

import { createAnafLookup } from '../src/anaf';
import { bucharestDate } from '../src/dates';
import { balanceSheetLimit } from '../src/employers';
import { checkProductionCheckout, resolveTarget } from '../src/env';
import { createHttpClient } from '../src/http';
import type { RunContext } from '../src/pipeline';
import {
  type OvertureExtract,
  type Report,
  runAnafRefresh,
  runAnofm,
  runInstitutii,
  runMf,
  runOnrc,
  runOvertureLocalities,
  runOverturePlaces,
  runSeap,
  type SourceDeps,
  type SourceName,
  sourceNames,
} from '../src/sources';
import { createMemoryStore, type MemoryStore, type RadarStore } from '../src/store';
import { connectSupabase, createSupabaseStore } from '../src/supabase-store';

const usage = `pnpm radar:import <sources...> [--env local|non-prod|production] [--dry-run]

Sources: ${sourceNames.join(', ')}.
  anofm       ANOFM's open job offers (daily)
  anaf        re-reads the organisations ANAF was asked about longest ago (daily)
  overture    Overture's places (contacts, positions) and locality centres (monthly)
  onrc        ONRC's newest firms snapshot: firms registered in the last 90 days
  mf          the Ministry of Finance's balance sheets: headcount growth
  seap        SEAP's direct purchases of SSM and SU services
  institutii  e-mail addresses of communes, towns and counties
onrc, mf, seap and institutii read data.gov.ro, which answers only from a home connection.

Options:
  --env local|non-prod|production   production requires SUPABASE_URL and SUPABASE_SECRET_KEY
  --dry-run              read everything, write nothing; reports what would be written
  --limit <n>            pass at most n signals per source (a trial run)
  --anaf-refresh <n>     organisations the anaf source re-reads (default 2000)
  --balance-sheets <n>   employers whose headcount anofm asks ANAF for (default ${balanceSheetLimit})
  --sample <n>           in a dry run, print n produced rows per source (default 3)
  --cache-dir <path>     where downloads are kept (default the system's temporary folder)
  --dump <file>          in a dry run, write every organisation and signal as JSON lines
  --no-sweep             skip dropping expired signals and organisations left without one`;

const order: SourceName[] = ['onrc', 'anofm', 'mf', 'seap', 'anaf', 'institutii'];

function mask(value: string | undefined | null) {
  if (!value) return null;
  return value.length <= 4 ? '…' : `${value.slice(0, 3)}…${value.slice(-2)}`;
}

function samples(store: MemoryStore, source: string, size: number) {
  const organizations = new Map(store.organizationList().map((row) => [row.cui, row]));
  return store
    .signals()
    .filter((signal) => signal.source === source)
    .slice(0, size)
    .map((signal) => {
      const organization = organizations.get(signal.cui);
      return {
        cui: signal.cui,
        name: organization?.name,
        legalForm: organization?.legalForm,
        county: organization?.countyCode,
        locality: organization?.locality,
        position: organization?.position?.precision ?? null,
        phone: organization?.phone
          ? `${mask(organization.phone.value)} (${organization.phone.source})`
          : null,
        email: organization?.email
          ? `${mask(organization.email.value)} (${organization.email.source})`
          : null,
        website: organization?.website?.value ?? null,
        kind: signal.kind,
        strength: signal.strength,
        happenedOn: signal.happenedOn,
        expiresOn: signal.expiresOn,
        facts: signal.facts,
      };
    });
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      env: { type: 'string' },
      'dry-run': { type: 'boolean', default: false },
      limit: { type: 'string' },
      'anaf-refresh': { type: 'string', default: '2000' },
      'balance-sheets': { type: 'string', default: String(balanceSheetLimit) },
      sample: { type: 'string', default: '3' },
      'cache-dir': { type: 'string' },
      'no-sweep': { type: 'boolean', default: false },
      dump: { type: 'string' },
      help: { type: 'boolean', default: false },
    },
  });
  if (values.help || positionals.length === 0) {
    console.log(usage);
    process.exitCode = values.help ? 0 : 1;
    return;
  }
  const unknown = positionals.filter((name) => !(sourceNames as readonly string[]).includes(name));
  if (unknown.length) throw new Error(`Unknown source ${unknown.join(', ')}.\n\n${usage}`);
  const requested = new Set(positionals as SourceName[]);

  const cwd = process.env.INIT_CWD ?? process.cwd();
  const dryRun = values['dry-run'];
  const memory = dryRun ? createMemoryStore() : null;
  let store: RadarStore;
  if (memory) store = memory;
  else {
    const target = resolveTarget(values.env, { cwd, env: process.env });
    if (values.env === 'production') checkProductionCheckout();
    console.log(`Writing to ${target.label}.`);
    store = createSupabaseStore(connectSupabase(target.url, target.secretKey));
  }

  const today = bucharestDate();
  const http = createHttpClient();
  const log = (line: string) => console.log(`  ${line}`);
  const context: RunContext = { store, anaf: createAnafLookup(http, { today, log }), today, log };
  const deps: SourceDeps = {
    http,
    cacheDir: values['cache-dir']
      ? resolve(cwd, values['cache-dir'])
      : join(tmpdir(), 'ssm-usor-radar'),
    limit: values.limit === undefined ? null : Number(values.limit),
    anafRefreshLimit: Number(values['anaf-refresh']),
    balanceSheetLimit: Number(values['balance-sheets']),
    onrcFile: null,
  };

  const reports: Record<string, Report | { failed: string }> = {};
  let failed = false;
  async function step(name: string, run: () => Promise<Report>) {
    const started = Date.now();
    console.log(`${name}…`);
    try {
      const report = await run();
      reports[name] = { ...report, seconds: Math.round((Date.now() - started) / 1000) };
    } catch (error) {
      failed = true;
      reports[name] = { failed: error instanceof Error ? error.message : String(error) };
    }
    console.log(`${name}: ${JSON.stringify(reports[name], null, 2)}`);
  }

  let extract: OvertureExtract | null = null;
  if (requested.has('overture'))
    await step('overture (localities)', async () => {
      const result = await runOvertureLocalities(context, deps);
      extract = result.extract;
      return result.report;
    });
  const runners: Record<Exclude<SourceName, 'overture'>, () => Promise<Report>> = {
    onrc: () => runOnrc(context, deps),
    anofm: () => runAnofm(context, deps),
    mf: () => runMf(context, deps),
    seap: () => runSeap(context, deps),
    anaf: () => runAnafRefresh(context, deps),
    institutii: () => runInstitutii(context, deps),
  };
  for (const name of order)
    if (requested.has(name)) await step(name, runners[name as keyof typeof runners]);
  const placesFrom: OvertureExtract | null = extract;
  if (placesFrom) await step('overture (places)', () => runOverturePlaces(context, placesFrom));
  if (!values['no-sweep']) await step('sweep', async () => ({ ...(await store.sweep(today)) }));

  if (memory) {
    const size = Number(values.sample);
    const organizations = memory.organizationList();
    console.log(
      `\nDry run: nothing was written. The run would leave ${organizations.length} organisations and ${memory.signals().length} signals.`
    );
    const bySource = (field: 'phone' | 'email' | 'website') => {
      const counts: Record<string, number> = {};
      for (const organization of organizations) {
        const source = organization[field]?.source ?? 'none';
        counts[source] = (counts[source] ?? 0) + 1;
      }
      return counts;
    };
    console.log(
      `Contacts: ${JSON.stringify({ phone: bySource('phone'), email: bySource('email'), website: bySource('website') })}`
    );
    if (values.dump) {
      const lines = [
        ...organizations.map((organization) => JSON.stringify({ organization })),
        ...memory.signals().map((signal) => JSON.stringify({ signal })),
      ];
      writeFileSync(resolve(cwd, values.dump), `${lines.join('\n')}\n`, { mode: 0o600 });
    }
    for (const source of ['anofm', 'onrc', 'mf', 'seap'])
      if (memory.signals().some((signal) => signal.source === source))
        console.log(
          `Sample (${source}):\n${JSON.stringify(samples(memory, source, size), null, 2)}`
        );
  }
  if (failed) process.exitCode = 1;
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
