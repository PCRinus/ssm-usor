import { z } from 'zod';

import { correctText, type Draft } from './checks';
import {
  costOf,
  illustratorModel,
  type ModelId,
  type Models,
  PaidAnswerError,
  reviewerModel,
} from './gateway';
import { fromPost } from './post';
import type { RenderSvg } from './render';
import type { DrawingsReport, StepCost } from './report';
import { claimVerdictSchema, reviewUser } from './review';
import {
  drawingWidths,
  minFontSize,
  type SanitizedSvg,
  sanitizeSvg,
  type Variant,
  variants,
} from './svg';
import { writerText } from './writer-output';

export const maxDrawings = 2;
const maxAlt = 300;
const maxCaption = 200;

export const illustratorSchema = z.object({
  reason: z.string(),
  drawings: z.array(
    z.object({
      after: z.string(),
      alt: z.string(),
      caption: z.string(),
      wide: z.string(),
      narrow: z.string(),
    })
  ),
});

export const lookSchema = z.object({
  changed: z.boolean(),
  note: z.string(),
  wide: z.string(),
  narrow: z.string(),
});

export const drawingReviewSchema = z.object({
  claims: z.array(
    z.object({
      drawing: z.number().int(),
      claim: z.string(),
      verdict: claimVerdictSchema,
      article: z.string(),
      quote: z.string(),
      note: z.string(),
    })
  ),
  language: z.array(
    z.object({
      drawing: z.number().int(),
      text: z.string(),
      problem: z.string(),
      suggestion: z.string(),
    })
  ),
});

export type DrawingReview = z.infer<typeof drawingReviewSchema>;
export type DrawingClaim = DrawingReview['claims'][number];

export type DrawingPrompts = { illustrator: string; look: string; reviewer: string };

export type DrawingDeps = {
  models: Models;
  render: RenderSvg;
  prompts: DrawingPrompts;
  save: (name: string, content: string | Uint8Array) => void;
  log: (line: string) => void;
  clock?: () => number;
};

export type DrawingInput = {
  slug: string;
  draft: Draft;
  // The fact sheet when the chain wrote one, otherwise the law's text.
  facts: { kind: 'fact sheet' | 'law'; text: string };
  law: string;
  brief: string;
};

type Rendered = SanitizedSvg & { png: Uint8Array };

export type KeptDrawing = {
  n: number;
  proposed: number;
  after: string;
  alt: string;
  caption: string;
  wide: Rendered;
  narrow: Rendered;
  look: string;
  claims: DrawingClaim[];
  language: DrawingReview['language'];
};

export type DroppedDrawing = { proposed: number; caption: string; reason: string };

export type DrawingOutcome = {
  reason: string;
  // True only when new drawings were kept or the illustrator answered that none is needed: a
  // failed call or render says nothing about the drawings a post already has.
  replacesDrawings: boolean;
  kept: KeptDrawing[];
  dropped: DroppedDrawing[];
  body: string;
  steps: StepCost[];
};

class DrawingRejected extends Error {
  override name = 'DrawingRejected';
}

export const drawingFile = (slug: string, n: number, variant: Variant) =>
  variant === 'wide' ? `${slug}-${n}.svg` : `${slug}-${n}-narrow.svg`;

export const drawingFilePattern = (slug: string) => new RegExp(`^${slug}-\\d+(?:-narrow)?\\.svg$`);

// CommonMark backslash-escapes any ASCII punctuation, in link text and in a quoted title alike.
const escapeAlt = (text: string) => text.replace(/[\\[\]()"]/g, '\\$&');
const escapeTitle = (text: string) => text.replace(/[\\"()]/g, '\\$&');

export const drawingLine = (slug: string, n: number, alt: string, caption: string) =>
  `![${escapeAlt(alt)}](${fromPost(drawingFile(slug, n, 'wide'))} "${escapeTitle(caption)}")`;

export function withoutDrawings(body: string, slug: string) {
  const line = new RegExp(
    `^!\\[.*\\]\\(${fromPost('').replace(/[./]/g, '\\$&')}${slug}-\\d+\\.svg(?: (?:".*"|'.*'|\\(.*\\)))?\\)[ \\t]*$`
  );
  return body
    .split(/\n{2,}/)
    .filter((block) => !line.test(block.trim()))
    .join('\n\n');
}

const normalize = (text: string) =>
  text
    .replace(/^#{1,6}\s+/, '')
    .replace(/\*\*|__|`/g, '')
    .replace(/\s+/g, ' ')
    .trim();

const minPrefix = 20;

// Models often cut a long paragraph short, so a unique block that starts with the quote counts.
export function findAnchor(blocks: string[], after: string): number | null {
  const wanted = normalize(after);
  if (!wanted) return null;
  const exact = blocks.findIndex((block) => normalize(block) === wanted);
  if (exact >= 0) return exact;
  if (wanted.length < minPrefix) return null;
  const starts = blocks.flatMap((block, index) =>
    normalize(block).startsWith(wanted.replace(/[….]+$/, '')) ? [index] : []
  );
  return starts.length === 1 ? starts[0]! : null;
}

const fenceLine = /^\s*(?:```|~~~)/gm;

export function isTopLevel(blocks: string[], index: number) {
  const fencesBefore = blocks
    .slice(0, index)
    .reduce((count, block) => count + (block.match(fenceLine)?.length ?? 0), 0);
  if (fencesBefore % 2 === 1) return false;
  return !/^(?:\s|[-*+]\s|\d+[.)]\s|>|\||```|~~~|<)/.test(blocks[index]!);
}

export function insertDrawings(
  body: string,
  slug: string,
  drawings: { anchor: number; n: number; alt: string; caption: string }[]
) {
  const blocks = body.split(/\n{2,}/);
  const out: string[] = [];
  blocks.forEach((block, index) => {
    out.push(block);
    for (const drawing of drawings.filter((each) => each.anchor === index)) {
      out.push(drawingLine(slug, drawing.n, drawing.alt, drawing.caption));
    }
  });
  return out.join('\n\n');
}

const clean = (text: string) => correctText(text.replace(/\s+/g, ' ').trim()).text;

const reasonOf = (error: unknown) =>
  (error instanceof Error ? error.message : String(error)).replace(/\s+/g, ' ').slice(0, 300);

const base64 = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64');

function stepper(deps: DrawingDeps, steps: StepCost[]) {
  const clock = deps.clock ?? Date.now;
  return async <T extends { usage: { input: number; output: number } }>(
    step: string,
    model: ModelId,
    call: () => Promise<T>
  ) => {
    deps.log(`${step}: asking ${model}…`);
    const started = clock();
    const record = (usage: { input: number; output: number }) => {
      const cost = costOf(model, usage);
      steps.push({ step, model, usage, cost, seconds: (clock() - started) / 1000 });
      deps.log(`${step}: ${usage.input} in, ${usage.output} out, $${cost.toFixed(4)}`);
    };
    let answer: T;
    try {
      answer = await call();
    } catch (error) {
      if (error instanceof PaidAnswerError) record(error.usage);
      throw error;
    }
    record(answer.usage);
    return answer;
  };
}

function postUser(input: DrawingInput) {
  return [
    '<post>',
    `# ${input.draft.title}`,
    '',
    input.draft.lede,
    '',
    input.draft.body.trim(),
    '</post>',
    '',
    `<facts kind="${input.facts.kind}">`,
    input.facts.text.trim(),
    '</facts>',
  ].join('\n');
}

type Candidate = {
  proposed: number;
  after: string;
  anchor: number;
  alt: string;
  caption: string;
  svg: Record<Variant, string>;
};

const idPrefix = (slug: string, proposed: number, variant: Variant) =>
  `${slug}-${proposed}-${variant}`;

function sanitizeBoth(slug: string, proposed: number, svg: Record<Variant, string>) {
  const sanitized = {} as Record<Variant, SanitizedSvg>;
  for (const variant of variants) {
    try {
      sanitized[variant] = sanitizeSvg(svg[variant], {
        variant,
        idPrefix: idPrefix(slug, proposed, variant),
      });
    } catch (error) {
      throw new DrawingRejected(`its ${variant} SVG was rejected: ${reasonOf(error)}`, {
        cause: error,
      });
    }
  }
  return sanitized;
}

async function renderBoth(deps: DrawingDeps, sanitized: Record<Variant, SanitizedSvg>) {
  const rendered = {} as Record<Variant, Rendered>;
  for (const variant of variants) {
    let png: Uint8Array;
    try {
      png = await deps.render(sanitized[variant].svg);
    } catch (error) {
      throw new Error(`its ${variant} SVG could not be rendered: ${reasonOf(error)}`, {
        cause: error,
      });
    }
    rendered[variant] = { ...sanitized[variant], png };
  }
  return rendered;
}

function lookUser(candidate: Candidate, rendered: Record<Variant, Rendered>) {
  const notes = variants.flatMap((variant) =>
    rendered[variant].smallText.map(
      ({ text, size }) =>
        `- In the ${variant} drawing, „${text}” is ${size} units high; the minimum is ${minFontSize[variant]}.`
    )
  );
  return [
    `<caption>${candidate.caption}</caption>`,
    '',
    ...variants.flatMap((variant) => [
      `<${variant} viewBox-width="${drawingWidths[variant]}">`,
      rendered[variant].svg.trim(),
      `</${variant}>`,
      '',
    ]),
    notes.length > 0 ? `Found in code:\n${notes.join('\n')}` : 'Found in code: nothing.',
  ].join('\n');
}

async function lookOnce(
  deps: DrawingDeps,
  run: ReturnType<typeof stepper>,
  slug: string,
  candidate: Candidate
) {
  const before = sanitizeBoth(slug, candidate.proposed, candidate.svg);
  const rendered = await renderBoth(deps, before);
  for (const variant of variants) {
    deps.save(`drawing-${candidate.proposed}-${variant}.before.png`, rendered[variant].png);
  }
  const step = `drawing ${candidate.proposed} look`;
  const answer = await run(step, illustratorModel, () =>
    deps.models.structured({
      model: illustratorModel,
      system: deps.prompts.illustrator,
      user: `${deps.prompts.look.trim()}\n\n${lookUser(candidate, rendered)}`,
      images: variants.map((variant) => ({
        label: `The ${variant} drawing, rendered at ${drawingWidths[variant] * 2} px wide (twice its viewBox):`,
        mediaType: 'image/png' as const,
        data: base64(rendered[variant].png),
      })),
      schema: lookSchema,
      effort: 'medium',
      step,
    })
  );
  deps.save(`drawing-${candidate.proposed}-look.raw.json`, answer.raw);
  const look = lookSchema.parse(JSON.parse(answer.raw));
  if (!look.changed || !look.wide.trim() || !look.narrow.trim()) {
    return {
      rendered,
      look: look.changed ? 'answered changed without both SVGs; kept as drawn' : 'unchanged',
    };
  }
  let fixed: Record<Variant, SanitizedSvg>;
  try {
    fixed = sanitizeBoth(slug, candidate.proposed, { wide: look.wide, narrow: look.narrow });
  } catch (error) {
    return { rendered, look: `its fix was rejected (${reasonOf(error)}); kept as first drawn` };
  }
  try {
    return { rendered: await renderBoth(deps, fixed), look: `fixed: ${clean(look.note)}` };
  } catch (error) {
    return {
      rendered,
      look: `its fix could not be drawn (${reasonOf(error)}); kept as first drawn`,
    };
  }
}

type ForReview = {
  proposed: number;
  alt: string;
  caption: string;
  texts: Record<Variant, string[]>;
};

function drawingsForReview(drawings: ForReview[]) {
  const lines = ['<drawings>'];
  for (const drawing of drawings) {
    lines.push(
      `## Drawing ${drawing.proposed}`,
      '',
      `Caption: ${drawing.caption}`,
      `Alt: ${drawing.alt}`,
      ''
    );
    const same = drawing.texts.wide.join('\n') === drawing.texts.narrow.join('\n');
    for (const variant of same ? (['wide'] as const) : variants) {
      lines.push(
        same ? 'Its words, in reading order:' : `The ${variant} version's words, in reading order:`
      );
      for (const text of drawing.texts[variant]) lines.push(`- ${text}`);
      lines.push('');
    }
  }
  lines.push('</drawings>');
  return lines.join('\n');
}

async function reviewDrawings(
  deps: DrawingDeps,
  run: ReturnType<typeof stepper>,
  input: DrawingInput,
  drawings: (ForReview & { png: Uint8Array })[]
) {
  const answer = await run('drawing review', reviewerModel, () =>
    deps.models.structured({
      model: reviewerModel,
      system: deps.prompts.reviewer,
      user: `${reviewUser({ law: input.law, brief: input.brief, draft: writerText(input.draft) })}\n\n${drawingsForReview(drawings)}`,
      images: drawings.map((drawing) => ({
        label: `Drawing ${drawing.proposed}, wide version, as the page shows it:`,
        mediaType: 'image/png' as const,
        data: base64(drawing.png),
      })),
      schema: drawingReviewSchema,
      effort: 'high',
      step: 'drawing review',
    })
  );
  deps.save('drawing-review.raw.json', answer.raw);
  const review = drawingReviewSchema.parse(JSON.parse(answer.raw));
  deps.save('drawing-review.json', `${JSON.stringify(review, null, 2)}\n`);
  return review;
}

// Nothing in this step fails a run: a drawing that fails any check is dropped, and no drawing is
// the usual outcome.
export async function drawPost(deps: DrawingDeps, input: DrawingInput): Promise<DrawingOutcome> {
  const steps: StepCost[] = [];
  const run = stepper(deps, steps);
  const body = withoutDrawings(input.draft.body, input.slug);
  const draft = { ...input.draft, body };
  const none = (
    reason: string,
    dropped: DroppedDrawing[] = [],
    replacesDrawings = false
  ): DrawingOutcome => ({
    reason,
    replacesDrawings,
    kept: [],
    dropped,
    body,
    steps,
  });

  let proposals: z.infer<typeof illustratorSchema>;
  try {
    const answer = await run('drawings', illustratorModel, () =>
      deps.models.structured({
        model: illustratorModel,
        system: deps.prompts.illustrator,
        user: postUser({ ...input, draft }),
        schema: illustratorSchema,
        effort: 'medium',
        step: 'drawings',
      })
    );
    deps.save('drawings.raw.json', answer.raw);
    proposals = illustratorSchema.parse(JSON.parse(answer.raw));
  } catch (error) {
    return none(`the drawing step failed: ${reasonOf(error)}`);
  }
  const reason = proposals.reason.trim();
  if (proposals.drawings.length === 0) return none(reason, [], true);

  const dropped: DroppedDrawing[] = [];
  const blocks = body.split(/\n{2,}/);
  const candidates: Candidate[] = [];
  proposals.drawings.forEach((proposal, index) => {
    const proposed = index + 1;
    const caption = clean(proposal.caption);
    const drop = (why: string) => dropped.push({ proposed, caption, reason: why });
    if (index >= maxDrawings) return drop(`a post carries at most ${maxDrawings} drawings`);
    const alt = clean(proposal.alt);
    if (!alt || [...alt].length > maxAlt)
      return drop(`its alt text is empty or over ${maxAlt} characters`);
    if (!caption || [...caption].length > maxCaption) {
      return drop(`its caption is empty or over ${maxCaption} characters`);
    }
    const anchor = findAnchor(blocks, proposal.after);
    if (anchor !== null && !isTopLevel(blocks, anchor)) {
      return drop('the paragraph it follows is inside a list, quote, table or code block');
    }
    if (anchor === null) {
      return drop(
        `the paragraph it follows was not found in the post: „${clean(proposal.after).slice(0, 120)}”`
      );
    }
    candidates.push({
      proposed,
      after: blocks[anchor]!,
      anchor,
      alt,
      caption,
      svg: { wide: proposal.wide, narrow: proposal.narrow },
    });
  });

  const looked: (Candidate & { rendered: Record<Variant, Rendered>; look: string })[] = [];
  for (const candidate of candidates) {
    try {
      const { rendered, look } = await lookOnce(deps, run, input.slug, candidate);
      const small = variants.flatMap((variant) =>
        rendered[variant].smallText.map(({ text, size }) => `„${text}” at ${size} (${variant})`)
      );
      if (small.length > 0) {
        throw new DrawingRejected(`text is still too small to read: ${small.join(', ')}`);
      }
      looked.push({ ...candidate, rendered, look });
    } catch (error) {
      dropped.push({
        proposed: candidate.proposed,
        caption: candidate.caption,
        reason: reasonOf(error),
      });
    }
  }
  if (looked.length === 0) return none(reason, dropped);

  let review: DrawingReview;
  try {
    review = await reviewDrawings(
      deps,
      run,
      { ...input, draft },
      looked.map((each) => ({
        proposed: each.proposed,
        alt: each.alt,
        caption: each.caption,
        texts: { wide: each.rendered.wide.texts, narrow: each.rendered.narrow.texts },
        png: each.rendered.wide.png,
      }))
    );
  } catch (error) {
    const why = `the legal review of the drawings failed: ${reasonOf(error)}`;
    return none(reason, [
      ...dropped,
      ...looked.map((each) => ({ proposed: each.proposed, caption: each.caption, reason: why })),
    ]);
  }

  const kept: KeptDrawing[] = [];
  for (const each of looked) {
    const claims = review.claims.filter((claim) => claim.drawing === each.proposed);
    const flagged = claims.filter(
      (claim) => claim.verdict === 'unsupported' || claim.verdict === 'wrong'
    );
    if (claims.length === 0) {
      dropped.push({
        proposed: each.proposed,
        caption: each.caption,
        reason: 'the reviewer listed no claim of it, so it was not checked',
      });
      continue;
    }
    if (flagged.length > 0) {
      dropped.push({
        proposed: each.proposed,
        caption: each.caption,
        reason: flagged
          .map(
            (claim) =>
              `${claim.verdict}: „${claim.claim}”${claim.article ? ` (${claim.article})` : ''}${claim.note ? `. ${claim.note}` : ''}`
          )
          .join('; '),
      });
      continue;
    }
    kept.push({
      n: kept.length + 1,
      proposed: each.proposed,
      after: each.after,
      alt: each.alt,
      caption: each.caption,
      wide: each.rendered.wide,
      narrow: each.rendered.narrow,
      look: each.look,
      claims,
      language: review.language.filter((finding) => finding.drawing === each.proposed),
    });
  }
  dropped.sort((a, b) => a.proposed - b.proposed);

  const anchors = new Map(looked.map((each) => [each.proposed, each.anchor]));
  return {
    reason,
    replacesDrawings: kept.length > 0,
    kept,
    dropped,
    body: insertDrawings(
      body,
      input.slug,
      kept.map((drawing) => ({
        anchor: anchors.get(drawing.proposed)!,
        n: drawing.n,
        alt: drawing.alt,
        caption: drawing.caption,
      }))
    ),
    steps,
  };
}

export function drawingsReport(
  slug: string,
  outcome: DrawingOutcome,
  preview: ((file: string) => string) | null
): DrawingsReport {
  return {
    reason: outcome.reason,
    kept: outcome.kept.map((drawing) => ({
      n: drawing.n,
      alt: drawing.alt,
      caption: drawing.caption,
      after: drawing.after,
      look: drawing.look,
      claims: drawing.claims.length,
      dated: drawing.claims
        .filter((claim) => claim.verdict === 'dated')
        .map(({ claim, article, note }) => ({ claim, article, note })),
      language: drawing.language,
      previews: preview
        ? {
            wide: preview(drawingFile(slug, drawing.n, 'wide')),
            narrow: preview(drawingFile(slug, drawing.n, 'narrow')),
          }
        : null,
    })),
    dropped: outcome.dropped,
  };
}
