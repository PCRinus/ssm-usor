import { z } from 'zod';

import { correctText } from './checks';
import { costOf, type ImageInput, type Models, photoModel } from './gateway';
import { fromPost, photoFile, type PostImage, readFrontMatter, withImage } from './post';
import type { PhotoReport, StepCost } from './report';

export type Candidate = {
  id: string;
  pageUrl: string;
  author: string;
  previewUrl: string;
  downloadUrl: string;
  // Of the file at downloadUrl, not of the original.
  width: number;
  height: number;
};

export interface PhotoSource {
  name: string;
  search(query: string): Promise<Candidate[]>;
  byId(id: string): Promise<Candidate | null>;
  download(url: string): Promise<Uint8Array>;
}

export class PhotoSourceError extends Error {
  override name = 'PhotoSourceError';
}

export const minWidth = 1200;
export const maxCandidates = 12;
const pixabayLargeSide = 1280;

const pixabayHit = z.object({
  id: z.number(),
  pageURL: z.url(),
  user: z.string(),
  webformatURL: z.url(),
  largeImageURL: z.url(),
  imageWidth: z.number(),
  imageHeight: z.number(),
});
const pixabayAnswer = z.object({ hits: z.array(pixabayHit) });

// largeImageURL is scaled so that its longer side is at most 1280 px.
function pixabayCandidate(hit: z.infer<typeof pixabayHit>): Candidate {
  const scale = Math.min(1, pixabayLargeSide / Math.max(hit.imageWidth, hit.imageHeight));
  return {
    id: String(hit.id),
    pageUrl: hit.pageURL,
    author: hit.user,
    previewUrl: hit.webformatURL,
    downloadUrl: hit.largeImageURL,
    width: Math.round(hit.imageWidth * scale),
    height: Math.round(hit.imageHeight * scale),
  };
}

// The key travels in the query string, so no request URL and no fetch error reaches a message:
// they go to the run's log and to a public pull request.
export function pixabaySource(key: string, { fetcher = fetch } = {}): PhotoSource {
  async function get(url: string, what: string) {
    let response: Response;
    try {
      response = await fetcher(url, {
        headers: { 'User-Agent': 'ssm-usor-blog' },
        signal: AbortSignal.timeout(30_000),
      });
    } catch {
      throw new PhotoSourceError(`Pixabay could not be reached for ${what}.`);
    }
    if (!response.ok) {
      throw new PhotoSourceError(
        response.status === 429
          ? `Pixabay limited the requests (429) for ${what}.`
          : `Pixabay answered ${response.status} for ${what}.`
      );
    }
    return response;
  }
  async function hits(params: Record<string, string>, what: string) {
    const url = new URL('https://pixabay.com/api/');
    url.search = new URLSearchParams({ key, ...params }).toString();
    const response = await get(url.toString(), what);
    const parsed = pixabayAnswer.safeParse(await response.json().catch(() => null));
    if (!parsed.success) throw new PhotoSourceError(`Pixabay's answer for ${what} was not read.`);
    return parsed.data.hits.map(pixabayCandidate);
  }
  return {
    name: 'Pixabay',
    search: (query) =>
      hits(
        {
          q: query.slice(0, 100),
          image_type: 'photo',
          orientation: 'horizontal',
          safesearch: 'true',
          per_page: '10',
          lang: 'en',
        },
        `„${query}”`
      ),
    async byId(id) {
      return (await hits({ id }, `photo ${id}`))[0] ?? null;
    },
    async download(url) {
      return new Uint8Array(await (await get(url, 'the image')).arrayBuffer());
    },
  };
}

export type ImageKind = { ext: 'jpg' | 'png' | 'webp'; mediaType: ImageInput['mediaType'] };

export function imageKind(bytes: Uint8Array): ImageKind | null {
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { ext: 'jpg', mediaType: 'image/jpeg' };
  }
  if (ascii(1, 4) === 'PNG') return { ext: 'png', mediaType: 'image/png' };
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') {
    return { ext: 'webp', mediaType: 'image/webp' };
  }
  return null;
}

export type PostSummary = { title: string; lede: string };

export type PhotoPrompts = { phrases: string; pick: string; alt: string };

export type PhotoDeps = {
  models: Models;
  source: PhotoSource | null;
  // Why there is no source, for the log and the pull request.
  noSource?: string;
  prompts: PhotoPrompts;
  log: (line: string) => void;
  clock?: () => number;
};

export type FoundPhoto = {
  source: string;
  candidate: Candidate;
  alt: string;
  image: Uint8Array;
  kind: ImageKind;
  runnersUp: Candidate[];
};

export type PhotoOutcome = { photo: FoundPhoto } | { missing: string };

export const phrasesSchema = z.object({ phrases: z.array(z.string()) });
export const pickSchema = z.object({
  choice: z.number().int().nullable(),
  runnersUp: z.array(z.number().int()),
  alt: z.string(),
  reason: z.string(),
});
export const altSchema = z.object({ alt: z.string() });

const postUser = (post: PostSummary) => `<title>${post.title}</title>\n<lede>${post.lede}</lede>`;

function interleave(lists: Candidate[][]) {
  const seen = new Set<string>();
  const out: Candidate[] = [];
  for (let index = 0; lists.some((list) => index < list.length); index++) {
    for (const list of lists) {
      const candidate = list[index];
      if (!candidate || seen.has(candidate.id)) continue;
      seen.add(candidate.id);
      out.push(candidate);
    }
  }
  return out;
}

const cleanAlt = (alt: string) => correctText(alt.trim().replace(/\s+/g, ' ')).text;

const base64 = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64');

function stepper(deps: Pick<PhotoDeps, 'log' | 'clock'>, steps: StepCost[]) {
  const clock = deps.clock ?? Date.now;
  return async <T extends { usage: { input: number; output: number } }>(
    step: string,
    call: () => Promise<T>
  ) => {
    const started = clock();
    const answer = await call();
    const cost = costOf(photoModel, answer.usage);
    steps.push({
      step,
      model: photoModel,
      usage: answer.usage,
      cost,
      seconds: (clock() - started) / 1000,
    });
    deps.log(`${step}: ${answer.usage.input} in, ${answer.usage.output} out, $${cost.toFixed(4)}`);
    return answer;
  };
}

async function asImageInput(source: PhotoSource, candidate: Candidate, label: string) {
  let bytes: Uint8Array;
  try {
    bytes = await source.download(candidate.previewUrl);
  } catch {
    return null;
  }
  const kind = imageKind(bytes);
  if (!kind) return null;
  return { label, mediaType: kind.mediaType, data: base64(bytes) } satisfies ImageInput;
}

async function searchAndPick(
  deps: PhotoDeps & { source: PhotoSource },
  post: PostSummary,
  run: ReturnType<typeof stepper>
): Promise<PhotoOutcome> {
  const { source } = deps;
  const phrasesAnswer = await run('photo phrases', () =>
    deps.models.structured({
      model: photoModel,
      system: deps.prompts.phrases,
      user: postUser(post),
      schema: phrasesSchema,
      effort: 'low',
      step: 'photo phrases',
    })
  );
  const phrases = [
    ...new Set(
      phrasesSchema
        .parse(JSON.parse(phrasesAnswer.raw))
        .phrases.map((phrase) => phrase.trim())
        .filter(Boolean)
    ),
  ].slice(0, 3);
  if (phrases.length === 0) return { missing: 'the model wrote no search phrase' };
  deps.log(`Searching ${source.name} for ${phrases.map((phrase) => `„${phrase}”`).join(', ')}.`);

  const found: Candidate[][] = [];
  for (const phrase of phrases) found.push(await source.search(phrase));
  const all = interleave(found);
  const wide = all.filter((candidate) => candidate.width >= minWidth);
  deps.log(`${all.length} photos found, ${wide.length} at least ${minWidth} px wide.`);
  const candidates = wide.slice(0, maxCandidates);
  if (candidates.length === 0) {
    return {
      missing: `${source.name} had no photo at least ${minWidth} px wide for ${phrases.join(', ')}`,
    };
  }

  const shown: { candidate: Candidate; image: ImageInput }[] = [];
  for (const candidate of candidates) {
    const image = await asImageInput(source, candidate, `Photo ${shown.length + 1}`);
    if (image) shown.push({ candidate, image });
  }
  if (shown.length === 0) return { missing: `none of ${source.name}'s previews could be read` };

  const pickAnswer = await run('photo pick', () =>
    deps.models.structured({
      model: photoModel,
      system: deps.prompts.pick,
      user: `${postUser(post)}\n\nThere are ${shown.length} photos, numbered 1 to ${shown.length}.`,
      images: shown.map((each) => each.image),
      schema: pickSchema,
      effort: 'low',
      step: 'photo pick',
    })
  );
  const pick = pickSchema.parse(JSON.parse(pickAnswer.raw));
  const at = (number: number | null) =>
    number !== null && number >= 1 && number <= shown.length ? shown[number - 1]!.candidate : null;
  const chosen = at(pick.choice);
  if (!chosen) {
    return {
      missing: `no candidate shows the subject (${pick.reason.trim() || 'no reason given'})`,
    };
  }
  const alt = cleanAlt(pick.alt);
  if (!alt) return { missing: 'the picker gave no alt text' };

  const named = pick.runnersUp.map(at).filter((each): each is Candidate => each !== null);
  const runnersUp = [...new Set([...named, ...shown.map((each) => each.candidate)])]
    .filter((each) => each.id !== chosen.id)
    .slice(0, 2);
  return { photo: await fetchChosen(source, chosen, alt, runnersUp) };
}

async function fetchChosen(
  source: PhotoSource,
  candidate: Candidate,
  alt: string,
  runnersUp: Candidate[]
): Promise<FoundPhoto> {
  const image = await source.download(candidate.downloadUrl);
  const kind = imageKind(image);
  if (!kind) throw new PhotoSourceError(`${source.name} photo ${candidate.id} is not an image.`);
  return { source: source.name, candidate, alt, image, kind, runnersUp };
}

const reasonOf = (error: unknown) =>
  (error instanceof Error ? error.message : String(error)).replace(/\s+/g, ' ').slice(0, 200);

// Nothing in this step fails a run: a post without a photo shows its topic's drawing.
export async function findPhoto(
  deps: PhotoDeps,
  post: PostSummary
): Promise<{ outcome: PhotoOutcome; steps: StepCost[] }> {
  const steps: StepCost[] = [];
  const { source } = deps;
  if (!source) return { outcome: { missing: deps.noSource ?? 'no photo source is set up' }, steps };
  try {
    const outcome = await searchAndPick({ ...deps, source }, post, stepper(deps, steps));
    return { outcome, steps };
  } catch (error) {
    return { outcome: { missing: `the photo step failed: ${reasonOf(error)}` }, steps };
  }
}

export async function describePhoto(
  deps: Pick<PhotoDeps, 'models' | 'prompts' | 'log' | 'clock'>,
  post: PostSummary,
  image: Uint8Array
): Promise<{ alt: string; steps: StepCost[] }> {
  const kind = imageKind(image);
  if (!kind) throw new Error('The file is not a JPEG, PNG or WebP image.');
  const steps: StepCost[] = [];
  const answer = await stepper(deps, steps)('photo alt', () =>
    deps.models.structured({
      model: photoModel,
      system: deps.prompts.alt,
      user: postUser(post),
      images: [{ label: 'The photo', mediaType: kind.mediaType, data: base64(image) }],
      schema: altSchema,
      effort: 'low',
      step: 'photo alt',
    })
  );
  const alt = cleanAlt(altSchema.parse(JSON.parse(answer.raw)).alt);
  if (!alt) throw new Error('The model gave no alt text; pass --alt.');
  return { alt, steps };
}

export async function pickPhoto(source: PhotoSource, id: string) {
  const candidate = await source.byId(id);
  if (!candidate) throw new Error(`${source.name} has no photo ${id}.`);
  return fetchChosen(source, candidate, '', []);
}

export const swapCommand = (postPath: string) =>
  `pnpm --filter @ssm-usor/blog photo ${postPath} --pick <id>`;

export function photoReport(
  outcome: PhotoOutcome,
  { preview, postPath }: { preview: string | null; postPath: string }
): PhotoReport {
  if ('missing' in outcome) return { missing: outcome.missing };
  const { photo } = outcome;
  return {
    source: photo.source,
    id: photo.candidate.id,
    pageUrl: photo.candidate.pageUrl,
    author: photo.candidate.author,
    alt: photo.alt,
    preview,
    swapCommand: swapCommand(postPath),
    runnersUp: photo.runnersUp.map((each) => ({ id: each.id, pageUrl: each.pageUrl })),
  };
}

export const postImage = (slug: string, photo: FoundPhoto): PostImage => ({
  src: fromPost(photoFile(slug, photo.kind.ext)),
  alt: photo.alt,
  credit: photo.candidate.author,
  sourceUrl: photo.candidate.pageUrl,
});

export type PhotoRequest = {
  slug: string;
  post: string;
  pick?: string;
  file?: { image: Uint8Array; credit: string; pageUrl: string };
  alt?: string;
};

export async function photoForPost(
  deps: PhotoDeps,
  request: PhotoRequest
): Promise<{ photo: FoundPhoto; post: string; steps: StepCost[] }> {
  const front = readFrontMatter(request.post);
  const summary: PostSummary = {
    title: String(front.title ?? request.slug),
    lede: String(front.lede ?? front.description ?? ''),
  };
  const steps: StepCost[] = [];
  const given = request.alt?.trim();
  const altFor = async (image: Uint8Array) => {
    if (given) return given;
    const described = await describePhoto(deps, summary, image);
    steps.push(...described.steps);
    return described.alt;
  };

  let photo: FoundPhoto;
  if (request.file) {
    const { image, credit, pageUrl } = request.file;
    const kind = imageKind(image);
    if (!kind) throw new Error('The file is not a JPEG, PNG or WebP image.');
    photo = {
      source: new URL(pageUrl).hostname.replace(/^www\./, ''),
      candidate: {
        id: pageUrl,
        pageUrl,
        author: credit,
        previewUrl: pageUrl,
        downloadUrl: pageUrl,
        width: 0,
        height: 0,
      },
      alt: await altFor(image),
      image,
      kind,
      runnersUp: [],
    };
  } else if (request.pick) {
    if (!deps.source) throw new Error(`No photo to pick: ${deps.noSource ?? 'no source'}.`);
    const picked = await pickPhoto(deps.source, request.pick);
    photo = { ...picked, alt: await altFor(picked.image) };
  } else {
    if (!deps.source) throw new Error(`No photo to search: ${deps.noSource ?? 'no source'}.`);
    const { outcome, steps: searched } = await findPhoto(deps, summary);
    steps.push(...searched);
    if ('missing' in outcome) throw new Error(`No photo: ${outcome.missing}.`);
    photo = given ? { ...outcome.photo, alt: given } : outcome.photo;
  }
  return { photo, post: withImage(request.post, postImage(request.slug, photo)), steps };
}
