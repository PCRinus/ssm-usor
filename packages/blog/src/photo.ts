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

export const providers = ['pixabay', 'unsplash'] as const;
export type Provider = (typeof providers)[number];
export const isProvider = (value: string): value is Provider =>
  providers.some((each) => each === value);

export interface PhotoSource {
  provider: Provider;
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
    provider: 'pixabay',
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

const unsplashPhoto = z.object({
  id: z.string(),
  width: z.number(),
  height: z.number(),
  premium: z.boolean().nullish(),
  plus: z.boolean().nullish(),
  urls: z.object({ raw: z.url() }),
  links: z.object({ html: z.url() }),
  user: z.object({ name: z.string().nullish(), username: z.string().nullish() }),
});
const unsplashAnswer = z.object({ results: z.array(unsplashPhoto) });
const unsplashLargeSide = 1280;
const unsplashPreviewWidth = 640;

// Unsplash+ photos come under a paid licence that an API key does not grant.
const isUnsplashPlus = (photo: z.infer<typeof unsplashPhoto>) =>
  photo.premium === true ||
  photo.plus === true ||
  new URL(photo.urls.raw).hostname === 'plus.unsplash.com';

// urls.raw is an imgix address whose ixid parameter Unsplash asks to keep; fit=max stops imgix
// from enlarging a photo narrower than the width asked.
function unsplashSized(raw: string, width: number) {
  const url = new URL(raw);
  for (const [name, value] of Object.entries({
    w: String(width),
    fm: 'jpg',
    q: '80',
    fit: 'max',
  })) {
    url.searchParams.set(name, value);
  }
  return url.toString();
}

// Unsplash asks that every link back to it carry these.
export function unsplashReferral(pageUrl: string) {
  const url = new URL(pageUrl);
  url.searchParams.set('utm_source', 'ssm_usor');
  url.searchParams.set('utm_medium', 'referral');
  return url.toString();
}

function unsplashCandidate(photo: z.infer<typeof unsplashPhoto>): Candidate {
  const scale = Math.min(1, unsplashLargeSide / photo.width);
  return {
    id: photo.id,
    pageUrl: unsplashReferral(photo.links.html),
    author: photo.user.name?.trim() || photo.user.username?.trim() || 'Unsplash',
    previewUrl: unsplashSized(photo.urls.raw, unsplashPreviewWidth),
    downloadUrl: unsplashSized(photo.urls.raw, unsplashLargeSide),
    width: Math.round(photo.width * scale),
    height: Math.round(photo.height * scale),
  };
}

// Unsplash's API guidelines ask for hotlinked images and a download-tracking call; its photos are
// downloaded and served from the site like Pixabay's instead, a risk accepted in ADR 047 step 9.
export function unsplashSource(key: string, { fetcher = fetch } = {}): PhotoSource {
  async function get(url: string, what: string, { api = false, missingIsNull = false } = {}) {
    let response: Response;
    try {
      response = await fetcher(url, {
        // The key goes to the API only: image addresses come from the answer's body.
        headers: {
          'User-Agent': 'ssm-usor-blog',
          ...(api ? { Authorization: `Client-ID ${key}`, 'Accept-Version': 'v1' } : {}),
        },
        signal: AbortSignal.timeout(30_000),
      });
    } catch {
      throw new PhotoSourceError(`Unsplash could not be reached for ${what}.`);
    }
    if (response.ok) return response;
    if (response.status === 404 && missingIsNull) return null;
    throw new PhotoSourceError(
      response.headers.get('X-Ratelimit-Remaining') === '0'
        ? `Unsplash limited the requests (${response.status}) for ${what}.`
        : response.status === 401
          ? `Unsplash refused the access key (401) for ${what}.`
          : `Unsplash answered ${response.status} for ${what}.`
    );
  }
  async function json<T>(response: Response, schema: z.ZodType<T>, what: string) {
    const parsed = schema.safeParse(await response.json().catch(() => null));
    if (!parsed.success) throw new PhotoSourceError(`Unsplash's answer for ${what} was not read.`);
    return parsed.data;
  }
  return {
    provider: 'unsplash',
    name: 'Unsplash',
    async search(query) {
      const what = `„${query}”`;
      const url = new URL('https://api.unsplash.com/search/photos');
      url.search = new URLSearchParams({
        query: query.slice(0, 100),
        orientation: 'landscape',
        per_page: '10',
        content_filter: 'high',
      }).toString();
      const response = (await get(url.toString(), what, { api: true }))!;
      const { results } = await json(response, unsplashAnswer, what);
      return results.filter((photo) => !isUnsplashPlus(photo)).map(unsplashCandidate);
    },
    async byId(id) {
      const what = `photo ${id}`;
      const url = `https://api.unsplash.com/photos/${encodeURIComponent(id)}`;
      const response = await get(url, what, { api: true, missingIsNull: true });
      if (!response) return null;
      const photo = await json(response, unsplashPhoto, what);
      if (isUnsplashPlus(photo)) {
        throw new PhotoSourceError(`Unsplash photo ${id} is an Unsplash+ photo, which is paid.`);
      }
      return unsplashCandidate(photo);
    },
    async download(url) {
      return new Uint8Array(await (await get(url, 'the image'))!.arrayBuffer());
    },
  };
}

export type SourceSlot = PhotoSource | { provider: Provider; name: string; missing: string };

const keyNames: Record<Provider, string> = {
  pixabay: 'PIXABAY_API_KEY',
  unsplash: 'UNSPLASH_ACCESS_KEY',
};
const sourceNames: Record<Provider, string> = { pixabay: 'Pixabay', unsplash: 'Unsplash' };

export function photoSources(
  keys: Partial<Record<Provider, string>>,
  { only, fetcher }: { only?: Provider; fetcher?: typeof fetch } = {}
): SourceSlot[] {
  return (only ? [only] : providers).map((provider) => {
    const key = keys[provider];
    if (!key) {
      return { provider, name: sourceNames[provider], missing: `${keyNames[provider]} is not set` };
    }
    return provider === 'pixabay'
      ? pixabaySource(key, { fetcher })
      : unsplashSource(key, { fetcher });
  });
}

export function parsePick(ref: string): { provider: Provider; id: string } {
  const colon = ref.indexOf(':');
  if (colon === -1) return { provider: 'pixabay', id: ref.trim() };
  const provider = ref.slice(0, colon).trim().toLowerCase();
  const id = ref.slice(colon + 1).trim();
  if (!isProvider(provider) || !id) {
    throw new Error(`--pick takes <id>, pixabay:<id> or unsplash:<id>, not „${ref}”.`);
  }
  return { provider, id };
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

// published is the post's date (YYYY-MM-DD): a post on heat and cold reads wrong under a summer
// photo in December.
export type PostSummary = { title: string; lede: string; published?: string };

export type PhotoPrompts = { phrases: string; pick: string; alt: string };

export type PhotoDeps = {
  models: Models;
  // Tried in this order: the next is searched only when one finds nothing that fits.
  sources: SourceSlot[];
  prompts: PhotoPrompts;
  log: (line: string) => void;
  clock?: () => number;
};

export type FoundPhoto = {
  source: string;
  // Absent for a photo found by hand.
  provider?: Provider;
  // Why the sources tried before this one gave no photo.
  fallback?: string;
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

const postUser = (post: PostSummary) =>
  [
    `<title>${post.title}</title>`,
    `<lede>${post.lede}</lede>`,
    ...(post.published ? [`<published>${post.published}</published>`] : []),
  ].join('\n');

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

async function writePhrases(deps: PhotoDeps, post: PostSummary, run: ReturnType<typeof stepper>) {
  const answer = await run('photo phrases', () =>
    deps.models.structured({
      model: photoModel,
      system: deps.prompts.phrases,
      user: postUser(post),
      schema: phrasesSchema,
      effort: 'low',
      step: 'photo phrases',
    })
  );
  return [
    ...new Set(
      phrasesSchema
        .parse(JSON.parse(answer.raw))
        .phrases.map((phrase) => phrase.trim())
        .filter(Boolean)
    ),
  ].slice(0, 3);
}

async function searchAndPick(
  deps: PhotoDeps,
  source: PhotoSource,
  post: PostSummary,
  phrases: string[],
  run: ReturnType<typeof stepper>
): Promise<PhotoOutcome> {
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
      missing: `no ${source.name} candidate shows the subject (${reasonOf(pick.reason).trim() || 'no reason given'})`,
    };
  }
  const alt = cleanAlt(pick.alt);
  if (!alt) return { missing: `the picker gave no alt text for the ${source.name} photo` };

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
  return { source: source.name, provider: source.provider, candidate, alt, image, kind, runnersUp };
}

const reasonOf = (error: unknown) =>
  (error instanceof Error ? error.message : String(error)).replace(/\s+/g, ' ').slice(0, 200);

const isSource = (slot: SourceSlot): slot is PhotoSource => !('missing' in slot);

// Nothing in this step fails a run: a post without a photo shows its topic's drawing.
export async function findPhoto(
  deps: PhotoDeps,
  post: PostSummary
): Promise<{ outcome: PhotoOutcome; steps: StepCost[] }> {
  const steps: StepCost[] = [];
  const passedOver: string[] = [];
  const gaveNone = () => ({
    outcome: { missing: passedOver.join('; ') || 'no photo source is set up' },
    steps,
  });
  if (!deps.sources.some(isSource)) {
    passedOver.push(...deps.sources.flatMap((slot) => ('missing' in slot ? [slot.missing] : [])));
    return gaveNone();
  }
  const run = stepper(deps, steps);
  let phrases: string[];
  try {
    phrases = await writePhrases(deps, post, run);
  } catch (error) {
    return { outcome: { missing: `the photo step failed: ${reasonOf(error)}` }, steps };
  }
  if (phrases.length === 0)
    return { outcome: { missing: 'the model wrote no search phrase' }, steps };

  for (const slot of deps.sources) {
    if (!isSource(slot)) {
      passedOver.push(slot.missing);
      continue;
    }
    let outcome: PhotoOutcome;
    try {
      outcome = await searchAndPick(deps, slot, post, phrases, run);
    } catch (error) {
      outcome = {
        missing:
          error instanceof PhotoSourceError
            ? error.message.replace(/\.$/, '')
            : `the ${slot.name} search failed: ${reasonOf(error)}`,
      };
    }
    if ('photo' in outcome) {
      const fallback = passedOver.join('; ');
      return { outcome: fallback ? { photo: { ...outcome.photo, fallback } } : outcome, steps };
    }
    deps.log(`No ${slot.name} photo: ${outcome.missing}.`);
    passedOver.push(outcome.missing);
  }
  return gaveNone();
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

export async function pickPhoto(sources: SourceSlot[], ref: string) {
  const { provider, id } = parsePick(ref);
  const slot = sources.find((each) => each.provider === provider);
  if (!slot) throw new Error(`No ${provider} source to pick from.`);
  if (!isSource(slot)) throw new Error(`No ${slot.name} photo to pick: ${slot.missing}.`);
  const candidate = await slot.byId(id);
  if (!candidate) throw new Error(`${slot.name} has no photo ${id}.`);
  return fetchChosen(slot, candidate, '', []);
}

export const swapCommand = (postPath: string, provider: Provider) =>
  `pnpm --filter @ssm-usor/blog photo ${postPath} --pick ${provider}:<id>`;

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
    ...(photo.fallback ? { fallback: photo.fallback } : {}),
    swapCommand: swapCommand(postPath, photo.provider ?? 'pixabay'),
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
    ...(front.published
      ? {
          published:
            front.published instanceof Date
              ? front.published.toISOString().slice(0, 10)
              : String(front.published),
        }
      : {}),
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
    const picked = await pickPhoto(deps.sources, request.pick);
    photo = { ...picked, alt: await altFor(picked.image) };
  } else {
    const { outcome, steps: searched } = await findPhoto(deps, summary);
    steps.push(...searched);
    if ('missing' in outcome) throw new Error(`No photo: ${outcome.missing}.`);
    photo = given ? { ...outcome.photo, alt: given } : outcome.photo;
  }
  return { photo, post: withImage(request.post, postImage(request.slug, photo)), steps };
}
