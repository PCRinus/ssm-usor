import { parse } from 'yaml';
import { z } from 'zod';

import { type BacklogEntry, briefOf, type LawSource } from './backlog';
import {
  checkDraft,
  correctDraft,
  type Correction,
  correctText,
  dashFindings,
  describeFinding,
  type Draft,
  type Finding,
} from './checks';
import { withoutDrawings } from './drawings';
import {
  costOf,
  factSheetModel,
  type Message,
  type ModelId,
  type Models,
  PaidAnswerError,
  reviewerModel,
  styleModel,
  type TextAnswer,
  type Usage,
  writerModel,
} from './gateway';
import { type ActReading, fetchedArticleNumbers, lawText } from './law';
import { withBody, withLede } from './post';
import { type ChainResult, type StepCost, type StylePass, totalCost } from './report';
import { flaggedClaims, type Review, reviewSchema, reviewUser, revisionFindings } from './review';
import { styleChanges } from './style';
import { parseWriterOutput, WriterOutputError, writerText } from './writer-output';

export type Prompts = {
  factSheet: string;
  writer: string;
  reviewer: string;
  revision: string;
  style: string;
};

export type ChainDeps = {
  models: Models;
  readLaw: (sources: LawSource[]) => Promise<ActReading[]>;
  prompts: Prompts;
  // Every model answer is kept before it is parsed, so a parse that fails costs no new call.
  save: (name: string, content: string) => void;
  log: (line: string) => void;
  today: () => string;
  clock?: () => number;
};

export const bucharestDate = (date: Date) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Bucharest' }).format(date);

function tracker(deps: Pick<ChainDeps, 'log' | 'clock'>) {
  const clock = deps.clock ?? Date.now;
  const steps: StepCost[] = [];
  async function run<T extends { usage: Usage }>(
    step: string,
    model: ModelId,
    call: () => Promise<T>
  ) {
    deps.log(`${step}: asking ${model}…`);
    const started = clock();
    const record = (usage: Usage) => {
      const cost = costOf(model, usage);
      steps.push({ step, model, usage, cost, seconds: (clock() - started) / 1000 });
      return cost;
    };
    let answer: T;
    try {
      answer = await call();
    } catch (error) {
      if (error instanceof PaidAnswerError) record(error.usage);
      throw error;
    }
    const cost = record(answer.usage);
    deps.log(
      `${step}: ${answer.usage.input} in, ${answer.usage.output} out, $${cost.toFixed(4)} (so far $${totalCost(steps).toFixed(4)})`
    );
    return answer;
  }
  return { steps, run };
}

type Checked = {
  draft: Draft;
  corrections: ReturnType<typeof correctDraft>['corrections'];
  findings: ReturnType<typeof checkDraft>;
};

function check(draft: Draft, readings: ActReading[]): Checked {
  const corrected = correctDraft(draft);
  return {
    draft: corrected.draft,
    corrections: corrected.corrections,
    findings: checkDraft(corrected.draft, fetchedArticleNumbers(readings), readings),
  };
}

function recheck(before: Checked, draft: Draft, readings: ActReading[]): Checked {
  const after = check(draft, readings);
  const totals = new Map<Correction['kind'], number>();
  for (const { kind, count } of [...before.corrections, ...after.corrections]) {
    totals.set(kind, (totals.get(kind) ?? 0) + count);
  }
  return { ...after, corrections: [...totals].map(([kind, count]) => ({ kind, count })) };
}

async function readLaw(deps: ChainDeps, entry: BacklogEntry) {
  const clock = deps.clock ?? Date.now;
  deps.log(`Reading ${entry.sources.map((source) => source.act).join(', ')} from the portal…`);
  const started = clock();
  const readings = await deps.readLaw(entry.sources);
  const lawSeconds = (clock() - started) / 1000;
  const law = lawText(readings, deps.today());
  deps.save('law.md', `${law}\n`);
  const count = readings.reduce((sum, reading) => sum + reading.passages.length, 0);
  deps.log(`Read ${count} passages in ${lawSeconds.toFixed(1)} s.`);
  return { readings, law, lawSeconds };
}

type StyleDeps = Pick<ChainDeps, 'models' | 'prompts' | 'save' | 'log' | 'clock'>;

async function styleStep(
  deps: StyleDeps,
  run: ReturnType<typeof tracker>['run'],
  step: string,
  before: Draft
): Promise<{ draft: Draft; pass: StylePass }> {
  const file = step.replace(/\s+/g, '-');
  const rejected = (reasons: string[]) => {
    deps.log(`${step}: undone, the text before it is kept: ${reasons.join('; ')}.`);
    return { draft: before, pass: { step, reasons } };
  };
  let answer: TextAnswer;
  try {
    answer = await run(step, styleModel, () =>
      deps.models.text({
        model: styleModel,
        system: deps.prompts.style,
        messages: [{ role: 'user', content: writerText(before) }],
        effort: 'medium',
        step,
      })
    );
  } catch (error) {
    if (!(error instanceof PaidAnswerError)) throw error;
    return rejected([error.message]);
  }
  deps.save(`${file}.raw.md`, answer.text);
  let styled: Draft;
  try {
    styled = parseWriterOutput(answer.text);
  } catch (error) {
    if (!(error instanceof WriterOutputError)) throw error;
    return rejected([error.message]);
  }
  const after = {
    ...styled,
    title: before.title,
    description: before.description,
    lede: styled.lede.trim() ? styled.lede : before.lede,
  };
  const reasons = styleChanges(before, after);
  if (reasons.length > 0) return rejected(reasons);
  deps.save(`${file}.md`, writerText(after));
  return { draft: after, pass: { step, reasons: [] } };
}

async function reviewStep(
  deps: ChainDeps,
  run: ReturnType<typeof tracker>['run'],
  step: string,
  input: { law: string; brief: string; draft: Draft }
): Promise<Review> {
  const answer = await run(step, reviewerModel, () =>
    deps.models.structured({
      model: reviewerModel,
      system: deps.prompts.reviewer,
      user: reviewUser({ law: input.law, brief: input.brief, draft: writerText(input.draft) }),
      schema: reviewSchema,
      effort: 'high',
      step,
    })
  );
  const file = `${step.replace(/\s+/g, '-')}.json`;
  deps.save(file, answer.raw);
  const review = reviewSchema.parse(JSON.parse(answer.raw));
  deps.save(file, `${JSON.stringify(review, null, 2)}\n`);
  return review;
}

export async function draftPost(deps: ChainDeps, entry: BacklogEntry): Promise<ChainResult> {
  const { steps, run } = tracker(deps);
  const brief = briefOf(entry);
  const { readings, law, lawSeconds } = await readLaw(deps, entry);

  const sheet = await run('fact sheet', factSheetModel, () =>
    deps.models.text({
      model: factSheetModel,
      system: deps.prompts.factSheet,
      messages: [
        { role: 'user', content: `${brief}\n\n<law>\n${law}\n</law>\n\nWrite the fact sheet.` },
      ],
      effort: 'high',
      step: 'fact sheet',
    })
  );
  deps.save('fact-sheet.md', sheet.text);

  const writerRequest: Message = {
    role: 'user',
    content: `${brief}\n\n${sheet.text.trim()}\n\nWrite the post.`,
  };
  const first = await run('draft', writerModel, () =>
    deps.models.text({
      model: writerModel,
      system: deps.prompts.writer,
      messages: [writerRequest],
      effort: 'high',
      step: 'draft',
    })
  );
  deps.save('draft.raw.md', first.text);
  let checked = check(parseWriterOutput(first.text), readings);
  deps.save('draft.md', writerText(checked.draft));
  const style: StylePass[] = [];
  const styled = await styleStep(deps, run, 'style', checked.draft);
  style.push(styled.pass);
  checked = recheck(checked, styled.draft, readings);
  let review = await reviewStep(deps, run, 'review', { law, brief, draft: checked.draft });

  let revised = false;
  if (flaggedClaims(review).length > 0) {
    const findings = revisionFindings(review, checked.findings.map(describeFinding));
    const second = await run('revision', writerModel, () =>
      deps.models.text({
        model: writerModel,
        system: deps.prompts.writer,
        messages: [
          writerRequest,
          { role: 'assistant', content: writerText(checked.draft) },
          { role: 'user', content: deps.prompts.revision.replace('{{findings}}', () => findings) },
        ],
        effort: 'high',
        step: 'revision',
      })
    );
    deps.save('revision.raw.md', second.text);
    const revision = parseWriterOutput(second.text);
    checked = check(
      { ...revision, lede: revision.lede.trim() ? revision.lede : checked.draft.lede },
      readings
    );
    deps.save('revision.md', writerText(checked.draft));
    const restyled = await styleStep(deps, run, 'revision style', checked.draft);
    style.push(restyled.pass);
    checked = recheck(checked, restyled.draft, readings);
    review = await reviewStep(deps, run, 'second review', { law, brief, draft: checked.draft });
    revised = true;
  }

  return {
    entry,
    readOn: deps.today(),
    readings,
    lawSeconds,
    ...checked,
    review,
    revised,
    steps,
    style,
    factSheet: sheet.text,
  };
}

const frontMatterSchema = z.object({
  title: z.string(),
  description: z.string(),
  lede: z.string().default(''),
});

export function readDraftFile(text: string): Draft {
  const frontMatter = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(text.replace(/\r\n/g, '\n'));
  if (!frontMatter) return parseWriterOutput(text);
  const { title, description, lede } = frontMatterSchema.parse(parse(frontMatter[1]!));
  return { title, description, lede, body: frontMatter[2]!.trim() };
}

export async function reviewExisting(
  deps: ChainDeps,
  entry: BacklogEntry,
  draft: Draft
): Promise<ChainResult> {
  const { steps, run } = tracker(deps);
  const { readings, law, lawSeconds } = await readLaw(deps, entry);
  const checked = check({ ...draft, body: withoutDrawings(draft.body, entry.slug) }, readings);
  const review = await reviewStep(deps, run, 'review', {
    law,
    brief: briefOf(entry),
    draft: checked.draft,
  });
  return {
    entry,
    readOn: deps.today(),
    readings,
    lawSeconds,
    ...checked,
    review,
    revised: false,
    steps,
  };
}

const isImageLine = (line: string) => /^\s*!\[/.test(line);

// Corrections stop at image lines: a drawing's caption is its Markdown title, written in straight
// quotes, which the quote correction would turn into „…” and so break the image.
const correctedOutsideImages = (body: string) =>
  body
    .split('\n')
    .map((line) => (isImageLine(line) ? line : correctText(line).text))
    .join('\n');

export type StyledPost = {
  draft: Draft;
  pass: StylePass;
  findings: Finding[];
  steps: StepCost[];
};

// Drawing lines stay in the text the model sees, so they keep their places; the guard undoes the
// pass if one of them changed.
export async function styleExisting(deps: StyleDeps, draft: Draft): Promise<StyledPost> {
  const { steps, run } = tracker(deps);
  const { draft: styled, pass } = await styleStep(deps, run, 'style', draft);
  const corrected =
    pass.reasons.length > 0
      ? draft
      : {
          ...styled,
          lede: correctText(styled.lede).text,
          body: correctedOutsideImages(styled.body),
        };
  const text = corrected.body
    .split('\n')
    .filter((line) => !isImageLine(line))
    .join('\n');
  return { draft: corrected, pass, findings: dashFindings({ ...corrected, body: text }), steps };
}

export async function stylePost(
  deps: StyleDeps,
  post: string
): Promise<StyledPost & { post: string }> {
  const styled = await styleExisting(deps, readDraftFile(post));
  if (styled.pass.reasons.length > 0) return { ...styled, post };
  return { ...styled, post: withBody(withLede(post, styled.draft.lede), styled.draft.body) };
}
