import {
  type DiscordEmbed,
  type DiscordMessage,
  discordPayloads,
  noPreview,
} from '@ssm-usor/discord';

import { type StepCost, totalCost } from '../report';
import type { Classified } from './classify';
import { sourceNames, windowStart } from './items';
import type { SourceReport } from './sources';

export type Digest = {
  today: string;
  reports: SourceReport[];
  results: Classified[];
  steps: StepCost[];
};

const dollars = (amount: number) => `$${amount.toFixed(4)}`;

function sourceLine(report: SourceReport) {
  const name = sourceNames[report.source];
  if (report.status === 'skipped') return `- ${name}: skipped, ${report.note}`;
  if (report.status === 'failed') return `- **${name}: failed**, ${report.note}`;
  return `- ${name}: ${report.read} read, ${report.inWindow} in the window${report.note ? ` (${report.note})` : ''}`;
}

type Judged = Extract<Classified, { verdict: unknown }>;
type Unjudged = Extract<Classified, { unclassified: string }>;

const relevantOf = (results: Classified[]) =>
  results.filter((result): result is Judged => 'verdict' in result && result.verdict.relevant);

const unclassifiedOf = (results: Classified[]) =>
  results.filter((result): result is Unjudged => 'unclassified' in result);

function embed(
  result: Classified,
  reason: string,
  document: string | null,
  color: number
): DiscordEmbed {
  const { item } = result;
  const from = item.from ? `${sourceNames[item.source]}, ${item.from}` : sourceNames[item.source];
  return {
    title: item.title,
    url: item.url,
    description: [
      `${item.date} · ${from}`,
      reason,
      document && document !== item.url ? `Document oficial: ${noPreview(document)}` : null,
    ]
      .filter(Boolean)
      .join('\n'),
    color,
  };
}

export function digestMessage(digest: Digest): DiscordMessage {
  const relevant = relevantOf(digest.results);
  const unclassified = unclassifiedOf(digest.results);
  const calls = digest.steps.length;
  const lines = [
    `**Blog news, ${windowStart(digest.today)} to ${digest.today}**: ${relevant.length} of ${digest.results.length} items matter to an external service. Pick the ones worth a post and add them to the backlog.`,
    '',
    ...digest.reports.map(sourceLine),
  ];
  if (unclassified.length > 0) {
    lines.push('', `${unclassified.length} item(s) could not be classified and are listed last.`);
  }
  lines.push(
    '',
    `Cost ${dollars(totalCost(digest.steps))}${calls > 0 ? ` (${digest.steps[0]!.model}, ${calls} call${calls === 1 ? '' : 's'})` : ''}.`
  );
  return {
    content: lines.join('\n'),
    embeds: [
      ...relevant.map((result) =>
        embed(result, result.verdict.reason, result.verdict.officialDocument, 0x16a34a)
      ),
      ...unclassified.map((result) =>
        embed(
          result,
          `Not classified: ${result.unclassified}`,
          result.item.official ?? null,
          0x9ca3af
        )
      ),
    ],
  };
}

export function digestText(message: DiscordMessage) {
  const payloads = discordPayloads(message);
  return payloads
    .map((payload, index) => {
      const parts = [`--- Discord message ${index + 1} of ${payloads.length}`];
      if (payload.content) parts.push(payload.content);
      for (const each of payload.embeds ?? []) {
        parts.push('', `## ${each.title ?? ''}`, each.url ?? '', each.description ?? '');
      }
      return parts.join('\n');
    })
    .join('\n\n');
}
