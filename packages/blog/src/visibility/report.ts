import { type DiscordEmbed, type DiscordMessage, discordPayloads } from '@ssm-usor/discord';

import {
  engineLabels,
  type SearchClient,
  type SearchEngineId,
  type SearchObservation,
} from './engines';
import type { VisibilityQuery } from './queries';

export const brandDomain = 'ssmusor.ro';

export interface RunObservation {
  cited: boolean;
  mentioned: boolean;
  domains: string[];
  costUsd: number;
  error?: string;
}

export interface EngineSummary {
  engine: SearchEngineId;
  runs: number;
  succeeded: number;
  cited: number;
  mentioned: number;
  errors: string[];
}

export interface QueryReport {
  query: VisibilityQuery;
  byEngine: EngineSummary[];
  topDomains: { domain: string; count: number }[];
}

export interface VisibilityReport {
  date: string;
  runsPerQuery: number;
  engines: SearchEngineId[];
  queries: QueryReport[];
  totalCalls: number;
  succeededCalls: number;
  citedCalls: number;
  mentionedCalls: number;
  totalCostUsd: number;
  topDomains: { domain: string; count: number }[];
}

function stripDiacritics(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();
}

export function isBrandCited(domains: string[], domain = brandDomain): boolean {
  const target = domain.toLowerCase();
  return domains.some((each) => each === target || each.endsWith(`.${target}`));
}

export function isBrandMentioned(answer: string): boolean {
  const normalized = stripDiacritics(answer);
  return normalized.includes('ssmusor.ro') || /\bssm\s+usor\b/.test(normalized);
}

export function analyzeObservation(observation: SearchObservation): RunObservation {
  return {
    cited: isBrandCited(observation.citedDomains),
    mentioned: isBrandMentioned(observation.answer),
    domains: observation.citedDomains,
    costUsd: observation.costUsd,
  };
}

function topCounts(
  counts: Map<string, number>,
  limit: number
): { domain: string; count: number }[] {
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([domain, count]) => ({ domain, count }));
}

export async function runVisibilityCheck(
  client: SearchClient,
  queries: VisibilityQuery[],
  {
    date,
    runs = 2,
    onProgress,
  }: { date: string; runs?: number; onProgress?: (line: string) => void }
): Promise<VisibilityReport> {
  const overallDomains = new Map<string, number>();
  const queryReports: QueryReport[] = [];
  let totalCalls = 0;
  let succeededCalls = 0;
  let citedCalls = 0;
  let mentionedCalls = 0;
  let totalCostUsd = 0;

  for (const entry of queries) {
    const queryDomains = new Map<string, number>();
    const byEngine: EngineSummary[] = [];

    for (const engine of client.engines) {
      let succeeded = 0;
      let cited = 0;
      let mentioned = 0;
      const errors: string[] = [];

      for (let run = 0; run < runs; run++) {
        totalCalls++;
        try {
          const observation = await client.ask(engine, entry.query);
          const analyzed = analyzeObservation(observation);
          succeeded++;
          succeededCalls++;
          totalCostUsd += analyzed.costUsd;
          if (analyzed.cited) {
            cited++;
            citedCalls++;
          }
          if (analyzed.mentioned) {
            mentioned++;
            mentionedCalls++;
          }
          for (const domain of analyzed.domains) {
            queryDomains.set(domain, (queryDomains.get(domain) ?? 0) + 1);
            overallDomains.set(domain, (overallDomains.get(domain) ?? 0) + 1);
          }
        } catch (error) {
          const detail = error instanceof Error ? error.message : String(error);
          errors.push(detail);
        }
      }

      onProgress?.(
        `${entry.id} · ${engine}: cited ${cited}/${succeeded}, mentioned ${mentioned}/${succeeded}${errors.length ? ` (${errors.length} failed: ${errors[0]})` : ''}`
      );
      byEngine.push({ engine, runs, succeeded, cited, mentioned, errors });
    }

    queryReports.push({
      query: entry,
      byEngine,
      topDomains: topCounts(queryDomains, 5),
    });
  }

  return {
    date,
    runsPerQuery: runs,
    engines: client.engines,
    queries: queryReports,
    totalCalls,
    succeededCalls,
    citedCalls,
    mentionedCalls,
    totalCostUsd,
    topDomains: topCounts(overallDomains, 10),
  };
}

const dollars = (amount: number) => `$${amount.toFixed(3)}`;

const shortEngine: Record<SearchEngineId, string> = {
  openai: 'OpenAI',
  claude: 'Claude',
  google: 'Google',
  perplexity: 'Perplexity',
};

function engineStat(summary: EngineSummary): string {
  if (summary.succeeded === 0) return `${shortEngine[summary.engine]}: err`;
  const parts = [`${summary.cited}/${summary.succeeded}`];
  if (summary.mentioned > summary.cited) parts.push(`m:${summary.mentioned}`);
  return `${shortEngine[summary.engine]} ${parts.join(' ')}`;
}

const groupLabels: Record<VisibilityQuery['group'], string> = {
  product: 'Produs',
  tool: 'Instrument gratuit',
  blog: 'Blog / legislație',
};

export function visibilityMessage(report: VisibilityReport): DiscordMessage {
  const rate =
    report.succeededCalls > 0
      ? `${report.citedCalls}/${report.succeededCalls} cited, ${report.mentionedCalls}/${report.succeededCalls} mentioned`
      : '0 calls succeeded';

  const engineTotals = report.engines.map((engine) => {
    const rows = report.queries.flatMap((q) => q.byEngine.filter((e) => e.engine === engine));
    const cited = rows.reduce((sum, r) => sum + r.cited, 0);
    const mentioned = rows.reduce((sum, r) => sum + r.mentioned, 0);
    const ok = rows.reduce((sum, r) => sum + r.succeeded, 0);
    const errs = rows.reduce((sum, r) => sum + r.errors.length, 0);
    return `- ${engineLabels[engine]}: **${cited}/${ok}** cited, **${mentioned}/${ok}** mentioned${errs ? ` (${errs} failed)` : ''}`;
  });

  const contentLines = [
    `🔎 **AI & Search visibility (${report.date})** — \`${brandDomain}\`: **${rate}** (${report.queries.length} queries × ${report.runsPerQuery} runs)`,
    '',
    ...engineTotals,
    '',
    report.topDomains.length > 0
      ? `Top cited domains: ${report.topDomains.map((d) => `\`${d.domain}\` (${d.count})`).join(', ')}`
      : 'No external domains were cited.',
    `Estimated cost: ${dollars(report.totalCostUsd)} (Cloudflare AI Gateway Unified Billing).`,
  ];

  const groups: VisibilityQuery['group'][] = ['product', 'tool', 'blog'];
  const embeds: DiscordEmbed[] = [];
  for (const group of groups) {
    const items = report.queries.filter((q) => q.query.group === group);
    if (items.length === 0) continue;
    const anyHit = items.some((q) => q.byEngine.some((e) => e.cited > 0 || e.mentioned > 0));
    embeds.push({
      title: groupLabels[group],
      color: anyHit ? 0x16a34a : 0x64748b,
      fields: items.map((item) => {
        const stats = item.byEngine.map(engineStat).join(' · ');
        const domains = item.topDomains.length
          ? `Top: ${item.topDomains.map((d) => `${d.domain} (${d.count})`).join(', ')}`
          : 'No citations';
        return {
          name: item.query.query,
          value: `${stats}\n${domains}`,
        };
      }),
    });
  }

  return { content: contentLines.join('\n'), embeds };
}

export function visibilityText(message: DiscordMessage): string {
  const payloads = discordPayloads(message);
  return payloads
    .map((payload, index) => {
      const parts = [`--- Discord message ${index + 1} of ${payloads.length}`];
      if (payload.content) parts.push(payload.content);
      for (const embed of payload.embeds ?? []) {
        parts.push('', `## ${embed.title ?? ''}`);
        for (const field of embed.fields ?? []) {
          parts.push(`- ${field.name}\n  ${field.value.replaceAll('\n', '\n  ')}`);
        }
      }
      return parts.join('\n');
    })
    .join('\n\n');
}
