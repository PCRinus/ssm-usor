import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, relative, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import { discordWebhook } from '@ssm-usor/discord';
import {
  createLegislationClient,
  fetchActText,
  portalOptionsFromEnv,
  portalPauseMs,
} from '@ssm-usor/legislation-check';
import { z } from 'zod';

import {
  briefOf,
  type LawSource,
  lawSourceSchema,
  pickEntry,
  postExistsIn,
  postFile,
  readBacklog,
} from '../src/backlog';
import {
  bucharestDate,
  type ChainDeps,
  draftPost,
  readDraftFile,
  reviewExisting,
  stylePost,
} from '../src/chain';
import { describeFinding } from '../src/checks';
import {
  type DrawingDeps,
  drawingFile,
  drawingFilePattern,
  type DrawingOutcome,
  drawingsReport,
  drawPost,
  maxDrawings,
} from '../src/drawings';
import { gatewayModels, type Models } from '../src/gateway';
import { branchOf, createGitHub, gitAt } from '../src/github';
import { type ActReading, lawText, resolveSource } from '../src/law';
import { classifyItems, maxItems } from '../src/news/classify';
import { digestMessage, digestText } from '../src/news/digest';
import { dedupe } from '../src/news/items';
import { monitorItems, readMonitorChanges } from '../src/news/monitor';
import { createReader, relayedHosts, relaysFromEnv } from '../src/news/reader';
import { scanSources } from '../src/news/sources';
import {
  findPhoto,
  isProvider,
  type PhotoDeps,
  photoForPost,
  photoReport,
  photoSources,
  postImage,
  type Provider,
  providers,
} from '../src/photo';
import {
  bodyOf,
  formatPost,
  fromPost,
  isIsoDate,
  photoFile,
  postAssetsPath,
  postMarkdown,
  readFrontMatter,
  withBody,
  withPublished,
} from '../src/post';
import { renderSvg } from '../src/render';
import type { StepCost } from '../src/report';
import {
  type ChainResult,
  discordMessage,
  drawingsSection,
  isFlagged,
  notifyEmptyBacklog,
  pullRequestBody,
  pullRequestTitle,
  totalCost,
  verdictLine,
} from '../src/report';
import { datedClaims, flaggedClaims } from '../src/review';
import { createSearchClient, defaultEngines, type SearchEngineId } from '../src/visibility/engines';
import { readVisibilityQueries } from '../src/visibility/queries';
import { runVisibilityCheck, visibilityMessage, visibilityText } from '../src/visibility/report';

// blog-draft.yml runs this weekly and by hand (ADR 047):
//   pnpm --filter @ssm-usor/blog draft [--slug <slug>] [--dry-run] [--no-pr] [--out <dir>]
//   pnpm --filter @ssm-usor/blog review <draft.md> --slug <slug> [--out <dir>]
//   pnpm --filter @ssm-usor/blog photo <post.md> [--provider pixabay|unsplash | --pick
//     [pixabay:|unsplash:]<id> | --file <path or url> --credit <author> --source <page url>]
//     [--alt <text>]
//   pnpm --filter @ssm-usor/blog draw <post.md> [--dry-run] [--out <dir>]
//   pnpm --filter @ssm-usor/blog style <slug or post.md> [--dry-run] [--out <dir>]
//   pnpm --filter @ssm-usor/blog date <post.md> [more.md …] [--date YYYY-MM-DD]
// blog-news.yml runs this weekly and by hand:
//   pnpm --filter @ssm-usor/blog news [--dry-run] [--direct] [--max-items <n>]
// All of them ask the models, which is paid; date, and photo with --pick or --file and --alt, ask none.
// --no-pr writes the post into --out (a new temporary folder by default) and touches neither git
// nor GitHub; --dry-run does the same and also prints the pull request and the Discord message it
// would send. draw --dry-run writes the drawings and the post into --out instead of the site. style
// rewords a published post with no legal review after it, so run review on the result before
// merging; --dry-run writes it into --out instead of the site. news --dry-run prints the digest and
// posts nothing; --direct reads the ministry and the Chamber without their relay, which works
// only from a network they answer, such as a laptop at home.

const packageRoot = new URL('../', import.meta.url);
const repositoryRoot = new URL('../../', packageRoot);
const contentDir = new URL('apps/marketing/src/content/blog/', repositoryRoot);
const assetsDir = new URL(`${postAssetsPath}/`, repositoryRoot);
const photoExts = ['jpg', 'png', 'webp'] as const;

const env = z
  .object({
    AI_GATEWAY_URL: z.url().optional(),
    AI_GATEWAY_TOKEN: z.string().min(1).optional(),
    ANTHROPIC_API_KEY: z.string().min(1).optional(),
    LEGISLATION_RELAY_ORIGIN: z.string().optional(),
    LEGISLATION_RELAY_CLIENT_ID: z.string().optional(),
    LEGISLATION_RELAY_CLIENT_SECRET: z.string().optional(),
    GITHUB_REPOSITORY: z.string().default('PCRinus/ssm-usor'),
    GITHUB_TOKEN: z.string().min(1).optional(),
    LEGISLATION_APP_TOKEN: z.string().min(1).optional(),
    DISCORD_BLOG_WEBHOOK: z.string().optional(),
    DISCORD_SEO_WEBHOOK: z.string().optional(),
    SUPABASE_URL: z.url().optional(),
    SUPABASE_SECRET_KEY: z.string().min(1).optional(),
    NEWS_RELAY_MMUNCII_ORIGIN: z.url().optional(),
    NEWS_RELAY_CDEP_ORIGIN: z.url().optional(),
    PIXABAY_API_KEY: z.string().min(1).optional(),
    UNSPLASH_ACCESS_KEY: z.string().min(1).optional(),
    PERPLEXITY_API_KEY: z.string().min(1).optional(),
  })
  .parse(Object.fromEntries(Object.entries(process.env).filter(([, value]) => value?.trim())));

const log = (line: string) => console.log(line);

function prompts() {
  const read = (name: string) => readFileSync(new URL(`prompts/${name}.md`, packageRoot), 'utf8');
  return {
    factSheet: read('fact-sheet'),
    writer: read('writer'),
    reviewer: read('reviewer'),
    revision: read('revision'),
    style: read('style'),
  };
}

function photoPrompts() {
  const read = (name: string) => readFileSync(new URL(`prompts/${name}.md`, packageRoot), 'utf8');
  return { phrases: read('photo-phrases'), pick: read('photo-pick'), alt: read('photo-alt') };
}

function drawingPrompts() {
  const read = (name: string) => readFileSync(new URL(`prompts/${name}.md`, packageRoot), 'utf8');
  return {
    illustrator: read('illustrator'),
    look: read('illustrator-look'),
    reviewer: read('reviewer'),
  };
}

function drawingDeps(out: string): DrawingDeps {
  mkdirSync(out, { recursive: true });
  return {
    models: gateway(),
    render: renderSvg,
    prompts: drawingPrompts(),
    save: (name, content) => writeFileSync(join(out, name), content),
    log,
  };
}

const drawingFiles = (slug: string) =>
  Array.from({ length: maxDrawings }, (_, index) => index + 1).flatMap((n) => [
    drawingFile(slug, n, 'wide'),
    drawingFile(slug, n, 'narrow'),
  ]);

function writeDrawings(dir: string, slug: string, outcome: DrawingOutcome) {
  mkdirSync(dir, { recursive: true });
  const written: string[] = [];
  for (const drawing of outcome.kept) {
    for (const variant of ['wide', 'narrow'] as const) {
      const file = drawingFile(slug, drawing.n, variant);
      writeFileSync(join(dir, file), drawing[variant].svg);
      written.push(file);
    }
  }
  return written;
}

function savePngs(out: string, slug: string, outcome: DrawingOutcome) {
  for (const drawing of outcome.kept) {
    for (const variant of ['wide', 'narrow'] as const) {
      const file = drawingFile(slug, drawing.n, variant).replace(/\.svg$/, '.png');
      writeFileSync(join(out, file), drawing[variant].png);
    }
  }
}

function logDrawings(outcome: DrawingOutcome) {
  if (outcome.kept.length === 0 && outcome.dropped.length === 0) {
    log(`drawings: none, because ${outcome.reason}`);
  }
  for (const drawing of outcome.kept) {
    log(`drawing ${drawing.n}: „${drawing.caption}” (${drawing.look})`);
    for (const claim of drawing.claims.filter((each) => each.verdict === 'dated')) {
      log(
        `  dated: „${claim.claim}” ${claim.article ? `(${claim.article})` : ''} ${claim.note}`.trimEnd()
      );
    }
  }
  for (const drawing of outcome.dropped) {
    log(`drawing ${drawing.proposed} dropped: ${drawing.reason}`);
  }
}

function gateway() {
  if (!env.AI_GATEWAY_URL || !env.AI_GATEWAY_TOKEN) {
    throw new Error('Set AI_GATEWAY_URL and AI_GATEWAY_TOKEN.');
  }
  return gatewayModels({
    url: env.AI_GATEWAY_URL,
    token: env.AI_GATEWAY_TOKEN,
    anthropicApiKey: env.ANTHROPIC_API_KEY,
  });
}

// photo --pick and --file with --alt ask no model, so they run without the gateway.
const lazyModels: Models = {
  text: (request) => gateway().text(request),
  structured: (request) => gateway().structured(request),
};

function photoDeps(only?: Provider): PhotoDeps {
  return {
    models: lazyModels,
    sources: photoSources(
      { pixabay: env.PIXABAY_API_KEY, unsplash: env.UNSPLASH_ACCESS_KEY },
      { only }
    ),
    prompts: photoPrompts(),
    log,
  };
}

function logCost(steps: StepCost[]) {
  for (const step of steps) {
    log(
      `${step.step.padEnd(14)} ${step.model.padEnd(18)} ${String(step.usage.input).padStart(7)} in ${String(step.usage.output).padStart(7)} out ${step.seconds.toFixed(1).padStart(6)} s  $${step.cost.toFixed(4)}`
    );
  }
  log(`Total $${totalCost(steps).toFixed(4)}.`);
}

// A law that cannot be read stops the run: nothing legal is written from a model's memory.
async function readLaw(sources: LawSource[]): Promise<ActReading[]> {
  const options = portalOptionsFromEnv(env);
  log(options.origin ? `Through the relay ${options.origin}.` : 'Straight from the portal.');
  const readings: ActReading[] = [];
  for (const [index, source] of sources.entries()) {
    if (index > 0) await new Promise((resolve) => setTimeout(resolve, portalPauseMs));
    let fetched;
    try {
      fetched = await fetchActText(source.portalId, options);
    } catch (error) {
      throw new Error(
        `${source.act} could not be read, so nothing is drafted: ${error instanceof Error ? error.message : String(error)}`,
        { cause: error }
      );
    }
    readings.push(resolveSource(source, fetched));
  }
  return readings;
}

function chainDeps(out: string): ChainDeps {
  const models = gateway();
  mkdirSync(out, { recursive: true });
  return {
    models,
    readLaw,
    prompts: prompts(),
    save: (name, content) => writeFileSync(join(out, name), content),
    log,
    today: () => bucharestDate(new Date()),
  };
}

function summarize(result: ChainResult) {
  log('');
  log(
    `${'law text'.padEnd(14)} ${'portal'.padEnd(18)} ${' '.repeat(26)} ${result.lawSeconds.toFixed(1).padStart(6)} s`
  );
  for (const step of result.steps) {
    log(
      `${step.step.padEnd(14)} ${step.model.padEnd(18)} ${String(step.usage.input).padStart(7)} in ${String(step.usage.output).padStart(7)} out ${step.seconds.toFixed(1).padStart(6)} s  $${step.cost.toFixed(4)}`
    );
  }
  log(`Total $${totalCost(result.steps).toFixed(4)}. ${verdictLine(result)}.`);
  for (const claim of [...flaggedClaims(result.review), ...datedClaims(result.review)]) {
    log(
      `  ${claim.verdict}: „${claim.claim}” ${claim.article ? `(${claim.article})` : ''} ${claim.note}`
    );
  }
  for (const finding of result.findings) log(`  ${describeFinding(finding)}`);
}

const outDir = (given: string | undefined, slug: string) =>
  given
    ? resolve(process.env.INIT_CWD ?? process.cwd(), given)
    : mkdtempSync(join(tmpdir(), `blog-${slug}-`));

async function draft(args: string[]) {
  const { values } = parseArgs({
    args,
    options: {
      slug: { type: 'string' },
      'dry-run': { type: 'boolean', default: false },
      'no-pr': { type: 'boolean', default: false },
      out: { type: 'string' },
    },
  });
  const openPr = !values['dry-run'] && !values['no-pr'];
  const entries = readBacklog(new URL('backlog.yaml', packageRoot));
  const entry = pickEntry(entries, postExistsIn(contentDir), values.slug?.trim() || undefined);
  if (!entry) {
    log('Every backlog entry has its post; add topics to packages/blog/backlog.yaml.');
    await notifyEmptyBacklog({
      openPr,
      dryRun: values['dry-run'],
      webhook: env.DISCORD_BLOG_WEBHOOK,
      log,
    });
    return;
  }
  if (openPr && postExistsIn(contentDir)(entry.slug)) {
    throw new Error(`${entry.slug} already has a post; a draft would overwrite it.`);
  }
  log(`Drafting ${entry.slug}.`);
  const target = postFile(contentDir, entry.slug);
  const relativeTarget = `apps/marketing/src/content/blog/${entry.slug}.md`;
  const relativeAsset = (file: string) => `${postAssetsPath}/${file}`;
  const branch = branchOf(entry.slug);

  const github =
    env.GITHUB_TOKEN && env.LEGISLATION_APP_TOKEN
      ? createGitHub({
          repository: env.GITHUB_REPOSITORY,
          token: env.GITHUB_TOKEN,
          appToken: env.LEGISLATION_APP_TOKEN,
        })
      : null;
  const git = gitAt(repositoryRoot, env.LEGISLATION_APP_TOKEN);
  if (openPr) {
    if (!github) throw new Error('Set GITHUB_TOKEN and LEGISLATION_APP_TOKEN, or pass --no-pr.');
    git.assertClean(
      relativeTarget,
      ...photoExts.map((ext) => relativeAsset(photoFile(entry.slug, ext))),
      ...drawingFiles(entry.slug).map(relativeAsset)
    );
    const open = await github.openPullFor(branch);
    if (open) throw new Error(`${branch} already has an open pull request: ${open.url}`);
  }

  const out = outDir(values.out, entry.slug);
  log(`The run's files go to ${out}.`);
  const result = await draftPost(chainDeps(out), entry);
  const drawn = await drawPost(drawingDeps(out), {
    slug: entry.slug,
    draft: result.draft,
    facts: { kind: 'fact sheet', text: result.factSheet ?? '' },
    law: lawText(result.readings, result.readOn),
    brief: briefOf(entry),
  });
  result.steps.push(...drawn.steps);
  logDrawings(drawn);
  writeDrawings(out, entry.slug, drawn);
  savePngs(out, entry.slug, drawn);
  const preview = (file: string) =>
    `https://raw.githubusercontent.com/${env.GITHUB_REPOSITORY}/refs/heads/${branch}/${relativeAsset(file)}`;
  result.drawings = drawingsReport(entry.slug, drawn, openPr ? preview : null);
  log('photo: searching…');
  const published = bucharestDate(new Date());
  const { outcome, steps: photoSteps } = await findPhoto(photoDeps(), {
    title: result.draft.title,
    lede: result.draft.lede || result.draft.description,
    published,
  });
  result.steps.push(...photoSteps);
  const photo = 'photo' in outcome ? outcome.photo : null;
  if (photo) {
    log(
      `photo: ${photo.source} ${photo.candidate.id} by ${photo.candidate.author}, „${photo.alt}”.`
    );
    if (photo.fallback) log(`photo: from ${photo.source} because ${photo.fallback}.`);
    writeFileSync(join(out, photoFile(entry.slug, photo.kind.ext)), photo.image);
  } else if ('missing' in outcome) {
    log(`photo: none, because ${outcome.missing}.`);
  }
  result.photo = photoReport(outcome, {
    preview: photo && openPr ? preview(photoFile(entry.slug, photo.kind.ext)) : null,
    postPath: relativeTarget,
  });
  const post = await formatPost(
    postMarkdown(
      entry,
      { ...result.draft, body: drawn.body },
      published,
      photo ? postImage(entry.slug, photo) : undefined
    ),
    fileURLToPath(target)
  );
  const body = pullRequestBody(result);
  writeFileSync(join(out, `${entry.slug}.md`), post);
  writeFileSync(join(out, 'pull-request.md'), `${body}\n`);
  writeFileSync(join(out, 'steps.json'), `${JSON.stringify(result.steps, null, 2)}\n`);
  summarize(result);

  const flagged = isFlagged(result);
  if (!openPr) {
    log(`\nThe post is ${join(out, `${entry.slug}.md`)}.`);
    if (values['dry-run']) {
      log(`\n--- ${pullRequestTitle(result)}${flagged ? ' (draft)' : ''}\n${body}`);
      log(
        `\n--- Discord\n${JSON.stringify(discordMessage(result, '<pull request>', flagged), null, 2)}`
      );
    }
    return;
  }

  const base = git.currentBranch();
  const expected = git.remoteHead(branch);
  mkdirSync(contentDir, { recursive: true });
  writeFileSync(target, post);
  const paths = [relativeTarget];
  if (photo) {
    mkdirSync(assetsDir, { recursive: true });
    writeFileSync(new URL(photoFile(entry.slug, photo.kind.ext), assetsDir), photo.image);
    paths.push(relativeAsset(photoFile(entry.slug, photo.kind.ext)));
  }
  paths.push(...writeDrawings(fileURLToPath(assetsDir), entry.slug, drawn).map(relativeAsset));
  try {
    git.commit(branch, paths, `feat(blog): draft „${result.draft.title}”`);
    git.push(branch, expected);
  } finally {
    git.switchTo(base);
  }
  const pull = await github!.openPull({
    title: pullRequestTitle(result),
    body,
    branch,
    base,
    draft: flagged,
  });
  log(`Opened ${pull.url}${pull.draft ? ' as a draft' : ''}.`);
  const discord = discordWebhook(env.DISCORD_BLOG_WEBHOOK, { what: 'The blog notice' });
  if (!discord.enabled) {
    log('DISCORD_BLOG_WEBHOOK is not set; no Discord message.');
  } else {
    await discord.send(discordMessage(result, pull.url, flagged));
  }
}

async function review(args: string[]) {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: { slug: { type: 'string' }, out: { type: 'string' } },
  });
  const file = positionals[0];
  if (!file || !values.slug)
    throw new Error('Usage: review <draft.md> --slug <slug> [--out <dir>]');
  const entry = pickEntry(
    readBacklog(new URL('backlog.yaml', packageRoot)),
    () => true,
    values.slug
  );
  const text = readFileSync(resolve(process.env.INIT_CWD ?? process.cwd(), file), 'utf8');
  const out = outDir(values.out, entry!.slug);
  log(`The run's files go to ${out}.`);
  const result = await reviewExisting(chainDeps(out), entry!, readDraftFile(text));
  writeFileSync(join(out, 'review-report.md'), `${pullRequestBody(result)}\n`);
  summarize(result);
}

async function style(args: string[]) {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: { 'dry-run': { type: 'boolean', default: false }, out: { type: 'string' } },
  });
  const given = positionals[0];
  if (!given) throw new Error('Usage: style <slug or post.md> [--dry-run] [--out <dir>]');
  const path = given.endsWith('.md')
    ? resolve(process.env.INIT_CWD ?? process.cwd(), given)
    : fileURLToPath(new URL(`${given}.md`, contentDir));
  const slug = basename(path, '.md');
  const out = outDir(values.out, slug);
  mkdirSync(out, { recursive: true });
  log(`The run's files go to ${out}.`);
  const result = await stylePost(
    {
      models: gateway(),
      prompts: prompts(),
      save: (name, content) => writeFileSync(join(out, name), content),
      log,
    },
    readFileSync(path, 'utf8')
  );
  logCost(result.steps);
  if (result.pass.reasons.length > 0) {
    throw new Error(`The style pass was undone, so ${shownPath(path)} is left as it was.`);
  }
  const target = values['dry-run'] ? join(out, `${slug}.md`) : path;
  writeFileSync(target, await formatPost(result.post, path));
  log(`Wrote ${shownPath(target)}. Run review on it before merging.`);
  for (const finding of result.findings) log(`  ${describeFinding(finding)}`);
}

async function news(args: string[]) {
  const { values } = parseArgs({
    args,
    options: {
      'dry-run': { type: 'boolean', default: false },
      direct: { type: 'boolean', default: false },
      'max-items': { type: 'string' },
    },
  });
  const cap = values['max-items'] === undefined ? maxItems : Number(values['max-items']);
  if (!Number.isInteger(cap) || cap < 0) throw new Error('--max-items takes a whole number.');
  const models = gateway();
  const today = bucharestDate(new Date());
  const relays = relaysFromEnv(env);
  for (const [host, variable] of Object.entries(relayedHosts)) {
    if (relays[host as keyof typeof relays]) log(`${host}: through the relay in ${variable}.`);
    else if (values.direct) log(`${host}: read directly (--direct).`);
    else log(`${host}: skipped until ${variable} names its relay.`);
  }
  const db =
    env.SUPABASE_URL && env.SUPABASE_SECRET_KEY
      ? createLegislationClient(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY)
      : null;
  if (!db) {
    log("SUPABASE_URL and SUPABASE_SECRET_KEY are not set, so the monitor's changes are skipped.");
  }

  const scan = await scanSources(
    {
      read: createReader({ relays, direct: values.direct }),
      today,
      toDate: bucharestDate,
      monitor: db
        ? async (since) => monitorItems(await readMonitorChanges(db, since), bucharestDate)
        : null,
    },
    log
  );
  const items = dedupe(scan.items);
  log(`${scan.items.length} items in the window, ${items.length} once copies are removed.`);
  if (values['dry-run']) {
    for (const copy of scan.items.filter((item) => !items.includes(item))) {
      log(`- copy left out: ${copy.source} ${copy.date} ${copy.title} ${copy.url}`);
    }
  }
  const { results, steps } = await classifyItems({
    models,
    system: readFileSync(new URL('prompts/news-classify.md', packageRoot), 'utf8'),
    items,
    log,
    cap,
  });
  const message = digestMessage({ today, reports: scan.reports, results, steps });
  log(`Total $${totalCost(steps).toFixed(4)}.`);
  if (values['dry-run']) {
    log(`\n${digestText(message)}`);
    log('\n--- Left out of the digest, for tuning the prompt');
    for (const result of results) {
      if ('verdict' in result && !result.verdict.relevant) {
        log(`- ${result.item.date} ${result.item.title}: ${result.verdict.reason}`);
      }
    }
    return;
  }
  const discord = discordWebhook(env.DISCORD_BLOG_WEBHOOK, { what: 'The news digest' });
  if (!discord.enabled) {
    log(`DISCORD_BLOG_WEBHOOK is not set; no Discord message.\n\n${digestText(message)}`);
    return;
  }
  if (!(await discord.send(message))) throw new Error('The digest was not posted to Discord.');
  log('The digest was posted to Discord.');
}

async function readImage(file: string): Promise<Uint8Array> {
  if (/^https:\/\//.test(file)) {
    const response = await fetch(file, {
      headers: { 'User-Agent': 'ssm-usor-blog' },
      signal: AbortSignal.timeout(60_000),
    });
    if (!response.ok) throw new Error(`The image answered ${response.status}.`);
    return new Uint8Array(await response.arrayBuffer());
  }
  return new Uint8Array(readFileSync(resolve(process.env.INIT_CWD ?? process.cwd(), file)));
}

function shownPath(path: string) {
  const inRepository = relative(fileURLToPath(repositoryRoot), path);
  return inRepository.startsWith('..') ? path : inRepository;
}

async function photo(args: string[]) {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      provider: { type: 'string' },
      pick: { type: 'string' },
      file: { type: 'string' },
      credit: { type: 'string' },
      source: { type: 'string' },
      alt: { type: 'string' },
    },
  });
  const file = positionals[0];
  if (!file) {
    throw new Error(
      'Usage: photo <post.md> [--provider pixabay|unsplash | --pick [pixabay:|unsplash:]<id> | --file <path or https url> --credit <author> --source <page url>] [--alt <text>]'
    );
  }
  if ([values.provider, values.pick, values.file].filter(Boolean).length > 1) {
    throw new Error(
      'Pass one of --provider, --pick and --file; --pick names its own, as unsplash:<id>.'
    );
  }
  const provider = values.provider?.trim().toLowerCase();
  if (provider !== undefined && !isProvider(provider)) {
    throw new Error(`--provider takes ${providers.join(' or ')}.`);
  }
  if (values.file && (!values.credit?.trim() || !values.source?.trim())) {
    throw new Error('--file needs --credit <author> and --source <the photo page>.');
  }
  if (values.file && !z.url({ protocol: /^https$/ }).safeParse(values.source).success) {
    throw new Error('--source must be the https address of the photo page.');
  }
  const path = resolve(process.env.INIT_CWD ?? process.cwd(), file);
  const slug = basename(path, '.md');
  const {
    photo: found,
    post,
    steps,
  } = await photoForPost(photoDeps(provider), {
    slug,
    post: readFileSync(path, 'utf8'),
    pick: values.pick?.trim(),
    file: values.file
      ? {
          image: await readImage(values.file),
          credit: values.credit!.trim(),
          pageUrl: values.source!.trim(),
        }
      : undefined,
    alt: values.alt,
  });

  const imageDir = resolve(dirname(path), fromPost(''));
  mkdirSync(imageDir, { recursive: true });
  for (const ext of photoExts) {
    const old = join(imageDir, photoFile(slug, ext));
    if (ext !== found.kind.ext && existsSync(old)) rmSync(old);
  }
  const imageFile = join(imageDir, photoFile(slug, found.kind.ext));
  writeFileSync(imageFile, found.image);
  writeFileSync(path, await formatPost(post, path));
  log(
    `${shownPath(imageFile)}: ${found.source} ${found.candidate.id} by ${found.candidate.author}, „${found.alt}”.`
  );
  if (found.fallback) log(`From ${found.source} because ${found.fallback}.`);
  for (const each of found.runnersUp) {
    log(`Runner-up: ${found.provider}:${each.id} ${each.pageUrl}`);
  }
  if (steps.length > 0) logCost(steps);
}

async function draw(args: string[]) {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: { 'dry-run': { type: 'boolean', default: false }, out: { type: 'string' } },
  });
  const file = positionals[0];
  if (!file) throw new Error('Usage: draw <post.md> [--dry-run] [--out <dir>]');
  const path = resolve(process.env.INIT_CWD ?? process.cwd(), file);
  const slug = basename(path, '.md');
  const post = readFileSync(path, 'utf8');
  const front = readFrontMatter(post);
  const entry = readBacklog(new URL('backlog.yaml', packageRoot)).find(
    (each) => each.slug === slug
  );
  const sources = (Array.isArray(front.sources) ? front.sources : []).flatMap((source) => {
    const parsed = lawSourceSchema.safeParse(source);
    if (!parsed.success) return [];
    const fromBacklog = entry?.sources.find((each) => each.act === parsed.data.act);
    return [
      { ...parsed.data, ...(fromBacklog?.lei ? { lei: parsed.data.lei ?? fromBacklog.lei } : {}) },
    ];
  });
  if (sources.length === 0) {
    throw new Error(`${file} cites no act, so its drawings cannot be checked.`);
  }
  const out = outDir(values.out, slug);
  mkdirSync(out, { recursive: true });
  log(`The run's files go to ${out}.`);

  const today = bucharestDate(new Date());
  log(`Reading ${sources.map((source) => source.act).join(', ')} from the portal…`);
  const law = lawText(await readLaw(sources), today);
  writeFileSync(join(out, 'law.md'), `${law}\n`);
  const outcome = await drawPost(drawingDeps(out), {
    slug,
    draft: {
      title: String(front.title ?? slug),
      description: String(front.description ?? ''),
      lede: String(front.lede ?? ''),
      body: bodyOf(post),
    },
    facts: { kind: 'law', text: law },
    law,
    brief: entry ? briefOf(entry) : '',
  });
  logDrawings(outcome);
  savePngs(out, slug, outcome);
  if (!outcome.replacesDrawings && !values['dry-run']) {
    logCost(outcome.steps);
    throw new Error("No new drawing was kept, so the post's drawings are left as they were.");
  }
  const updated = await formatPost(withBody(post, outcome.body), path);
  writeFileSync(
    join(out, 'drawings.md'),
    `${drawingsSection(drawingsReport(slug, outcome, null)).join('\n')}\n`
  );

  const target = values['dry-run'] ? out : resolve(dirname(path), fromPost(''));
  if (!values['dry-run'] && existsSync(target)) {
    for (const old of readdirSync(target)) {
      if (drawingFilePattern(slug).test(old)) rmSync(join(target, old));
    }
  }
  for (const written of writeDrawings(target, slug, outcome)) {
    log(`Wrote ${shownPath(join(target, written))}.`);
  }
  const postTarget = values['dry-run'] ? join(out, `${slug}.md`) : path;
  writeFileSync(postTarget, updated);
  log(`Wrote ${shownPath(postTarget)}.`);
  logCost(outcome.steps);
}

function date(args: string[]) {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: { date: { type: 'string' } },
  });
  if (positionals.length === 0) {
    throw new Error('Usage: date <post.md> [more.md ...] [--date YYYY-MM-DD]');
  }
  const targetDate = values.date?.trim() || bucharestDate(new Date());
  if (!isIsoDate(targetDate)) {
    throw new Error(`--date must be an ISO date like 2026-12-09, not "${targetDate}".`);
  }
  const cwd = process.env.INIT_CWD ?? process.cwd();
  for (const file of positionals) {
    const path = resolve(cwd, file);
    const before = readFileSync(path, 'utf8');
    const after = withPublished(before, targetDate);
    if (after === before) {
      log(`${shownPath(path)}: already ${targetDate}.`);
    } else {
      writeFileSync(path, after);
      log(`${shownPath(path)}: published set to ${targetDate}.`);
    }
  }
}

const validEngines = new Set<SearchEngineId>(['openai', 'claude', 'google', 'perplexity']);

async function visibility(args: string[]) {
  const { values } = parseArgs({
    args,
    options: {
      'dry-run': { type: 'boolean', default: false },
      runs: { type: 'string' },
      engines: { type: 'string' },
      limit: { type: 'string' },
    },
  });
  const runs = values.runs ? Number(values.runs) : 2;
  if (!Number.isInteger(runs) || runs < 1 || runs > 5) {
    throw new Error('--runs must be an integer between 1 and 5.');
  }
  const limit = values.limit ? Number(values.limit) : undefined;
  if (limit !== undefined && (!Number.isInteger(limit) || limit < 1)) {
    throw new Error('--limit must be a positive integer.');
  }
  const engines = values.engines
    ? values.engines
        .split(',')
        .map((part) => part.trim())
        .filter(Boolean)
        .map((part) => {
          if (!validEngines.has(part as SearchEngineId)) {
            throw new Error(`Unknown engine "${part}". Use openai, claude, google or perplexity.`);
          }
          return part as SearchEngineId;
        })
    : [...defaultEngines, ...(env.PERPLEXITY_API_KEY ? (['perplexity'] as const) : [])];

  if (!env.AI_GATEWAY_URL || !env.AI_GATEWAY_TOKEN) {
    throw new Error('Set AI_GATEWAY_URL and AI_GATEWAY_TOKEN to run visibility checks.');
  }
  const allQueries = readVisibilityQueries(new URL('visibility-queries.yaml', packageRoot));
  const queries = limit ? allQueries.slice(0, limit) : allQueries;
  const client = createSearchClient({
    gateway: {
      url: env.AI_GATEWAY_URL,
      token: env.AI_GATEWAY_TOKEN,
      anthropicApiKey: env.ANTHROPIC_API_KEY,
    },
    perplexityApiKey: env.PERPLEXITY_API_KEY,
    engines,
  });

  const report = await runVisibilityCheck(client, queries, {
    date: bucharestDate(new Date()),
    runs,
    onProgress: log,
  });
  const message = visibilityMessage(report);
  const rendered = visibilityText(message);
  log(`\n${rendered}`);

  if (!values['dry-run']) {
    const discord = discordWebhook(env.DISCORD_SEO_WEBHOOK, { what: 'The visibility digest' });
    if (!discord.enabled) {
      log('DISCORD_SEO_WEBHOOK is not set; no Discord message.');
    } else {
      await discord.send(message);
    }
  }
  if (report.succeededCalls === 0) {
    throw new Error(`All ${report.totalCalls} visibility calls failed.`);
  }
}

try {
  const [command, ...args] = process.argv.slice(2);
  if (command === 'draft') await draft(args);
  else if (command === 'review') await review(args);
  else if (command === 'news') await news(args);
  else if (command === 'photo') await photo(args);
  else if (command === 'draw') await draw(args);
  else if (command === 'style') await style(args);
  else if (command === 'date') date(args);
  else if (command === 'visibility') await visibility(args);
  else throw new Error('Usage: cli.ts draft|review|news|photo|draw|style|date|visibility …');
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
