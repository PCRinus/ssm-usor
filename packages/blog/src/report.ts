import { discordWebhook } from '@ssm-usor/discord';

import { type BacklogEntry } from './backlog';
import {
  type Correction,
  describeCorrection,
  describeFinding,
  type Draft,
  type Finding,
  limits,
  wordCount,
} from './checks';
import { type ModelId, reviewerModel, type Usage } from './gateway';
import { actName, type ActReading } from './law';
import { type Claim, datedClaims, flaggedClaims, type Review } from './review';

export type StepCost = {
  step: string;
  model: ModelId;
  usage: Usage;
  cost: number;
  seconds: number;
};

export type StylePass = { step: string; reasons: string[] };

export type PhotoReport =
  | { missing: string }
  | {
      source: string;
      id: string;
      pageUrl: string;
      author: string;
      alt: string;
      // The committed file's address on the branch; the source's own image URLs are not
      // hotlinked (Pixabay's terms, and for Unsplash ADR 047 step 9).
      preview: string | null;
      // Why the sources searched before this one gave no photo.
      fallback?: string;
      swapCommand: string;
      runnersUp: { id: string; pageUrl: string }[];
    };

export type DrawingsReport = {
  reason: string;
  kept: {
    n: number;
    alt: string;
    caption: string;
    after: string;
    look: string;
    claims: number;
    dated: Pick<Claim, 'claim' | 'article' | 'note'>[];
    language: { text: string; problem: string; suggestion: string }[];
    previews: { wide: string; narrow: string } | null;
  }[];
  dropped: { proposed: number; caption: string; reason: string }[];
};

export type ChainResult = {
  entry: BacklogEntry;
  readOn: string;
  readings: ActReading[];
  lawSeconds: number;
  draft: Draft;
  corrections: Correction[];
  findings: Finding[];
  review: Review;
  revised: boolean;
  steps: StepCost[];
  style?: StylePass[];
  factSheet?: string;
  photo?: PhotoReport;
  drawings?: DrawingsReport;
};

export const totalCost = (steps: StepCost[]) => steps.reduce((sum, step) => sum + step.cost, 0);

export const isFlagged = (result: ChainResult) =>
  flaggedClaims(result.review).length > 0 || result.findings.length > 0;

const cell = (text: string) =>
  text
    .replace(/\|/g, '\\|')
    .replace(/\s*\n\s*/g, ' ')
    .trim() || '–';

const dollars = (amount: number) => `$${amount.toFixed(4)}`;

export function verdictLine(result: ChainResult) {
  const flagged = flaggedClaims(result.review).length;
  const dated = datedClaims(result.review).length;
  const claims = result.review.claims.length;
  const supported = claims - flagged - dated;
  const checks = result.findings.length;
  const claimsSummary =
    flagged === 0
      ? dated === 0
        ? `all ${claims} claims supported by the law`
        : `${supported} supported, ${dated} dated`
      : dated === 0
        ? `${flagged} of ${claims} claims flagged`
        : `${flagged} of ${claims} claims flagged, ${dated} dated`;
  const parts = [
    claimsSummary,
    checks === 0 ? 'mechanical checks passed' : `${checks} mechanical check(s) failed`,
  ];
  if (result.review.language.length > 0) {
    parts.push(`${result.review.language.length} language note(s)`);
  }
  if (result.revised) parts.push('revised once');
  return parts.join('; ');
}

export function pullRequestTitle(result: ChainResult) {
  return `feat(blog): ${result.draft.title}`;
}

export function pullRequestBody(result: ChainResult) {
  const { entry, draft, review } = result;
  const flagged = flaggedClaims(review);
  const lines: string[] = [];

  lines.push(
    `A draft post for the blog (ADR 047), \`${entry.slug}\`, on \`${entry.topics.join(', ')}\`, for the search "${entry.phrase}". Merging it publishes it.`,
    ''
  );
  if (result.photo && 'missing' in result.photo) {
    lines.push(`**Fără fotografie:** ${result.photo.missing.replace(/\.$/, '')}.`, '');
  }

  if (flagged.length > 0 || result.findings.length > 0) {
    lines.push('## Still flagged', '');
    lines.push(
      result.revised
        ? 'The writer revised the post once with the review; these remain. Fix them on this branch, or close the pull request.'
        : 'These need a fix on this branch before merging.',
      ''
    );
    for (const claim of flagged) {
      lines.push(
        `- **${claim.verdict}**${claim.article ? ` (${claim.article})` : ''}: „${claim.claim}”${claim.note ? `. ${claim.note}` : ''}`
      );
    }
    for (const finding of result.findings) lines.push(`- ${describeFinding(finding)}`);
    lines.push('');
  }

  lines.push('## Search preview', '');
  lines.push(
    `**${draft.title}** (${[...draft.title].length}/${limits.title})`,
    `ssmusor.ro/blog/${entry.slug}/`,
    `${draft.description} (${[...draft.description].length}/${limits.description})`,
    '',
    `Lede: ${draft.lede || '–'} (${[...draft.lede].length}/${limits.lede})`,
    '',
    `${wordCount(draft.body)} words.`,
    ''
  );

  if (result.photo && !('missing' in result.photo)) {
    const photo = result.photo;
    lines.push('## Photo', '');
    if (photo.preview) lines.push(`![${photo.alt}](${photo.preview})`, '');
    lines.push(
      `[${photo.source} ${photo.id}](${photo.pageUrl}), „Foto: ${photo.author}, ${photo.source}”. Alt: „${photo.alt}”.`,
      ''
    );
    if (photo.fallback) {
      lines.push(`${photo.source} was searched because ${photo.fallback.replace(/\.$/, '')}.`, '');
    }
    if (photo.runnersUp.length > 0) {
      lines.push(
        `Runners-up: ${photo.runnersUp.map((each) => `[${each.id}](${each.pageUrl})`).join(', ')}. To swap, run from the repository root:`,
        '',
        '```sh',
        photo.swapCommand,
        '```',
        ''
      );
    }
  }

  if (result.drawings) lines.push(...drawingsSection(result.drawings));

  const reviewer = result.steps.find((step) => step.step === 'review')?.model ?? reviewerModel;
  lines.push('## Review', '');
  lines.push(
    `${reviewer} checked every claim against the law's text as read on ${result.readOn}: ${verdictLine(result)}.`,
    ''
  );
  lines.push('| # | Claim | Verdict | Article |', '| - | ----- | ------- | ------- |');
  review.claims.forEach((claim, index) => {
    lines.push(
      `| ${index + 1} | ${cell(claim.claim)} | ${claim.verdict} | ${cell(claim.article)} |`
    );
  });
  lines.push('');
  const dated = datedClaims(review);
  const drawingDated = (result.drawings?.kept ?? []).flatMap((drawing) =>
    drawing.dated.map((claim) => ({ drawing: drawing.n, ...claim }))
  );
  if (dated.length > 0 || drawingDated.length > 0) {
    lines.push('Dated references to check:', '');
    for (const claim of dated) {
      lines.push(
        `- ${claim.article ? `(${claim.article}) ` : ''}„${claim.claim}”${claim.note ? `: ${claim.note}` : ''}`
      );
    }
    for (const claim of drawingDated) {
      lines.push(
        `- Drawing ${claim.drawing}${claim.article ? ` (${claim.article})` : ''}: „${claim.claim}”${claim.note ? `: ${claim.note}` : ''}`
      );
    }
    lines.push('');
  }
  if (review.language.length > 0) {
    lines.push('Romanian:', '');
    for (const finding of review.language) {
      lines.push(`- „${finding.text}”: ${finding.problem} → „${finding.suggestion}”`);
    }
    lines.push('');
  }

  lines.push('## Mechanical checks', '');
  if (result.findings.length === 0) lines.push('- Every check passed.');
  for (const finding of result.findings) lines.push(`- ${describeFinding(finding)}`);
  for (const correction of result.corrections) {
    lines.push(`- Corrected: ${describeCorrection(correction)}.`);
  }
  for (const pass of result.style ?? []) {
    if (pass.reasons.length > 0) {
      lines.push(
        `- The ${pass.step} pass was undone and the text before it kept: ${pass.reasons.join('; ')}.`
      );
    }
  }
  lines.push('');

  lines.push('## Sources', '');
  for (const reading of result.readings) {
    const form = reading.consolidatedOn
      ? `consolidated form of ${reading.consolidatedOn}`
      : 'as published';
    const articles = reading.passages.map((passage) => passage.reference).join(', ');
    lines.push(
      `- [${actName(reading.act)}](https://legislatie.just.ro/Public/DetaliiDocument/${reading.portalId}), ${form}: ${articles}`
    );
  }
  lines.push('');

  lines.push('## Cost', '');
  lines.push(
    '| Step | Model | Input tokens | Output tokens | Seconds | Cost |',
    '| ---- | ----- | -----------: | ------------: | ------: | ---: |'
  );
  lines.push(`| law text | legislatie.just.ro | | | ${Math.round(result.lawSeconds)} | |`);
  for (const step of result.steps) {
    lines.push(
      `| ${step.step} | ${step.model} | ${step.usage.input} | ${step.usage.output} | ${Math.round(step.seconds)} | ${dollars(step.cost)} |`
    );
  }
  lines.push(`| **Total** | | | | | **${dollars(totalCost(result.steps))}** |`);
  return lines.join('\n');
}

const excerpt = (text: string, length = 90) => {
  const flat = text.replace(/\s+/g, ' ').trim();
  return [...flat].length > length ? `${[...flat].slice(0, length).join('').trimEnd()}…` : flat;
};

export function drawingsSection(drawings: DrawingsReport) {
  const lines = ['## Desene', ''];
  if (drawings.kept.length === 0 && drawings.dropped.length === 0) {
    lines.push(`No drawing: ${drawings.reason || 'the illustrator gave no reason'}`, '');
    return lines;
  }
  if (drawings.reason) lines.push(drawings.reason, '');
  for (const drawing of drawings.kept) {
    lines.push(`### ${drawing.n}. ${drawing.caption}`, '');
    if (drawing.previews) {
      lines.push(`![${drawing.alt}](${drawing.previews.wide})`, '');
      lines.push(`Narrow: ![${drawing.alt}](${drawing.previews.narrow})`, '');
    }
    const supported = drawing.claims - drawing.dated.length;
    const verdict =
      drawing.dated.length === 0
        ? `The reviewer found its ${drawing.claims} claim(s) supported.`
        : `The reviewer found ${supported} of its ${drawing.claims} claim(s) supported and ${drawing.dated.length} dated.`;
    lines.push(
      `After „${excerpt(drawing.after)}”. Alt: „${drawing.alt}”. The look: ${drawing.look}. ${verdict}`,
      ''
    );
    for (const finding of drawing.language) {
      lines.push(`- „${finding.text}”: ${finding.problem} → „${finding.suggestion}”`);
    }
    if (drawing.language.length > 0) lines.push('');
  }
  if (drawings.dropped.length > 0) {
    lines.push('Dropped:', '');
    for (const drawing of drawings.dropped) {
      lines.push(
        `- Drawing ${drawing.proposed}${drawing.caption ? `, „${drawing.caption}”` : ''}: ${drawing.reason}`
      );
    }
    lines.push('');
  }
  return lines;
}

export function discordMessage(result: ChainResult, url: string, draft: boolean) {
  return {
    embeds: [
      {
        title: result.draft.title.slice(0, 256),
        url,
        description: [
          `${draft ? 'A draft pull request' : 'A pull request'} for the blog: ${verdictLine(result)}.`,
          `Cost ${dollars(totalCost(result.steps))}.`,
        ].join('\n'),
        color: draft ? 0xd97706 : 0x16a34a,
      },
    ],
  };
}

export function emptyBacklogMessage() {
  return {
    embeds: [
      {
        title: 'Blog backlog is empty',
        description:
          'Every topic in `packages/blog/backlog.yaml` already has its post. The blog draft waits until new topics are added there.',
        color: 0xd97706,
      },
    ],
  };
}

export async function notifyEmptyBacklog({
  openPr,
  dryRun = false,
  webhook,
  log,
  fetcher,
}: {
  openPr: boolean;
  dryRun?: boolean;
  webhook: string | undefined;
  log: (line: string) => void;
  fetcher?: typeof fetch;
}) {
  const message = emptyBacklogMessage();
  if (!openPr) {
    if (dryRun) log(`\n--- Discord\n${JSON.stringify(message, null, 2)}`);
    return false;
  }
  const discord = discordWebhook(webhook, { what: 'The empty-backlog notice', fetcher });
  if (!discord.enabled) {
    log('DISCORD_BLOG_WEBHOOK is not set; no Discord message.');
    return false;
  }
  return discord.send(message);
}
