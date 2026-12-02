import { parse } from 'yaml';
import { z } from 'zod';

import { type BacklogEntry, briefOf, type LawSource } from './backlog';
import { checkDraft, correctDraft, describeFinding, type Draft } from './checks';
import { withoutDrawings } from './drawings';
import {
  costOf,
  factSheetModel,
  type Message,
  type ModelId,
  type Models,
  reviewerModel,
  type Usage,
  writerModel,
} from './gateway';
import { type ActReading, fetchedArticleNumbers, lawText } from './law';
import { type ChainResult, type StepCost, totalCost } from './report';
import { flaggedClaims, type Review, reviewSchema, reviewUser, revisionFindings } from './review';
import { parseWriterOutput, writerText } from './writer-output';

export type Prompts = { factSheet: string; writer: string; reviewer: string; revision: string };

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

function tracker(deps: ChainDeps) {
  const clock = deps.clock ?? Date.now;
  const steps: StepCost[] = [];
  async function run<T extends { usage: Usage }>(
    step: string,
    model: ModelId,
    call: () => Promise<T>
  ) {
    deps.log(`${step}: asking ${model}…`);
    const started = clock();
    const answer = await call();
    const cost = costOf(model, answer.usage);
    steps.push({ step, model, usage: answer.usage, cost, seconds: (clock() - started) / 1000 });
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
    findings: checkDraft(corrected.draft, fetchedArticleNumbers(readings)),
  };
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
