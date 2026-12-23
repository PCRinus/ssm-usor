import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import type { Models, StructuredRequest } from './gateway';
import {
  findPhoto,
  imageKind,
  parsePick,
  type PhotoDeps,
  photoForPost,
  photoReport,
  type PhotoSource,
  photoSources,
  pixabaySource,
  type SourceSlot,
  unsplashSource,
} from './photo';
import { readFrontMatter } from './post';

const key = 'pixabay-key-must-not-leak';
const fixture = (name: string) =>
  readFileSync(new URL(`../fixtures/photo/${name}`, import.meta.url), 'utf8');
const searches: Record<string, string> = {
  'office documents desk': fixture('pixabay-search-documents.json'),
  'inspection clipboard': fixture('pixabay-search-inspection.json'),
  'fire extinguisher wall': fixture('pixabay-search-empty.json'),
};
const jpeg = (marker: number) => new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, marker]);
const png = Uint8Array.from(
  Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAQAAAACCAIAAADwyuo0AAAAEElEQVR4nGPQz/aHIwZkDgBdwgdJJHrEQwAAAABJRU5ErkJggg==',
    'base64'
  )
);

function pixabay({
  status = 200,
  image = jpeg(1),
}: { status?: number; image?: Uint8Array<ArrayBuffer> } = {}) {
  const requests: URL[] = [];
  const fetcher: typeof fetch = async (input) => {
    const url = new URL(String(input));
    requests.push(url);
    if (status !== 200) return new Response('[ERROR 429] API rate limit exceeded', { status });
    if (url.pathname === '/api/') {
      const id = url.searchParams.get('id');
      const body = id ? fixture(`pixabay-photo-${id}.json`) : searches[url.searchParams.get('q')!];
      return new Response(body ?? fixture('pixabay-search-empty.json'));
    }
    return new Response(url.pathname.endsWith('_1280.jpg') ? image : jpeg(2));
  };
  return { source: pixabaySource(key, { fetcher }), requests };
}

type Answers = { phrases?: unknown; pick?: unknown; picks?: unknown[]; alt?: unknown };

function fakeModels(answers: Answers) {
  const calls: StructuredRequest<unknown>[] = [];
  const models: Models = {
    text: async () => {
      throw new Error('no text call in the photo step');
    },
    async structured(request) {
      calls.push(request as StructuredRequest<unknown>);
      const answer =
        request.step === 'photo pick' && answers.picks
          ? answers.picks.shift()
          : {
              'photo phrases': answers.phrases,
              'photo pick': answers.pick,
              'photo alt': answers.alt,
            }[request.step];
      if (answer === undefined) throw new Error(`unexpected ${request.step}`);
      return { raw: JSON.stringify(answer), usage: { input: 10_000, output: 200 } };
    },
  };
  return { models, calls };
}

const phrases = {
  phrases: ['office documents desk', 'inspection clipboard', 'fire extinguisher wall'],
};
const pickThird = {
  choice: 3,
  runnersUp: [1],
  alt: 'Un clipboard cu o listă de verificare, pe un birou de lucru cu fişe.',
  reason: 'A checklist fits an inspection post.',
};

function deps(models: Models, ...sources: SourceSlot[]) {
  const logs: string[] = [];
  return {
    logs,
    deps: {
      models,
      sources,
      prompts: { phrases: 'PHRASES', pick: 'PICK', alt: 'ALT' },
      log: (line: string) => logs.push(line),
      clock: () => 0,
    } satisfies PhotoDeps,
  };
}

const post = { title: 'Abilitarea serviciului extern SSM', lede: 'Afli ce depui și când.' };

const postFile = [
  '---',
  'title: Abilitarea serviciului extern SSM',
  'description: Ce depui și când.',
  'lede: Afli ce depui, unde și în cât timp primești certificatul.',
  'topics: [servicii-externe]',
  'published: 2026-12-02',
  'sources:',
  '  - act: hg-1425-2006',
  '    portalId: 76337',
  "    articles: ['art. 28']",
  '---',
  '',
  'Corpul.',
  '',
].join('\n');

describe('findPhoto', () => {
  it('searches with the phrases, drops copies and narrow photos, and takes the pick', async () => {
    const fake = fakeModels({ phrases, pick: pickThird });
    const { source, requests } = pixabay();
    const { deps: photoDeps, logs } = deps(fake.models, source);
    const { outcome, steps } = await findPhoto(photoDeps, post);

    expect(fake.calls[0]!.user).not.toContain('<published>');
    const searched = requests.filter((url) => url.pathname === '/api/');
    expect(searched.map((url) => url.searchParams.get('q'))).toEqual(phrases.phrases);
    expect(Object.fromEntries(searched[0]!.searchParams)).toMatchObject({
      key,
      image_type: 'photo',
      orientation: 'horizontal',
      safesearch: 'true',
      per_page: '10',
      lang: 'en',
    });

    const pick = fake.calls[1]!;
    expect(pick.images!.map((image) => image.label)).toEqual(['Photo 1', 'Photo 2', 'Photo 3']);
    expect(pick.images![0]).toMatchObject({ mediaType: 'image/jpeg', data: '/9j/4AAQAg==' });
    expect(pick.user).toContain('<title>Abilitarea serviciului extern SSM</title>');
    expect(requests.map((url) => url.pathname)).toContain('/get/g4083472_640.jpg');
    expect(requests.map((url) => url.pathname)).not.toContain('/get/g2717063_640.jpg');
    expect(requests.map((url) => url.pathname)).not.toContain('/get/g5023877_640.jpg');

    if (!('photo' in outcome)) throw new Error(outcome.missing);
    expect(outcome.photo.candidate).toEqual({
      id: '4083472',
      pageUrl: 'https://pixabay.com/photos/inspection-clipboard-checklist-4083472/',
      author: 'Firmbee',
      previewUrl: 'https://pixabay.com/get/g4083472_640.jpg',
      downloadUrl: 'https://pixabay.com/get/g4083472_1280.jpg',
      width: 1280,
      height: 848,
    });
    expect(outcome.photo.alt).toBe(
      'Un clipboard cu o listă de verificare, pe un birou de lucru cu fișe.'
    );
    expect(outcome.photo.kind.ext).toBe('jpg');
    expect(outcome.photo.runnersUp.map((each) => each.id)).toEqual(['1867751', '3205567']);
    expect(steps.map((step) => [step.step, step.model, step.cost])).toEqual([
      ['photo phrases', 'claude-sonnet-5-6', 0.022],
      ['photo pick', 'claude-sonnet-5-6', 0.022],
    ]);
    expect(logs.join('\n')).toContain('5 photos found, 3 at least 1200 px wide.');
    expect(logs.join('\n')).not.toContain(key);
  });

  it('skips a preview that cannot be downloaded instead of giving up', async () => {
    const fake = fakeModels({ phrases, pick: { ...pickThird, choice: 1, runnersUp: [] } });
    const { source } = pixabay();
    const flaky: PhotoSource = {
      ...source,
      download: (url) =>
        url.includes('g4083472_640')
          ? Promise.reject(new Error('Pixabay answered 404 for the image.'))
          : source.download(url),
    };
    const { outcome } = await findPhoto(deps(fake.models, flaky).deps, post);
    expect(fake.calls[1]!.images!.map((image) => image.label)).toEqual(['Photo 1', 'Photo 2']);
    expect('photo' in outcome).toBe(true);
  });

  it('goes without a photo, asking nothing, when there is no key', async () => {
    const fake = fakeModels({ phrases, pick: pickThird });
    const { outcome, steps } = await findPhoto(
      deps(fake.models, ...photoSources({}, { only: 'pixabay' })).deps,
      post
    );
    expect(outcome).toEqual({ missing: 'PIXABAY_API_KEY is not set' });
    expect(fake.calls).toEqual([]);
    expect(steps).toEqual([]);
  });

  it('goes without a photo when none fits, keeping the cost of the calls made', async () => {
    const fake = fakeModels({
      phrases,
      pick: { choice: null, runnersUp: [], alt: '', reason: 'All show food.' },
    });
    const { outcome, steps } = await findPhoto(deps(fake.models, pixabay().source).deps, post);
    expect(outcome).toEqual({
      missing: 'no Pixabay candidate shows the subject (All show food.)',
    });
    expect(steps).toHaveLength(2);
  });

  it('takes a choice outside the photos shown as none fitting', async () => {
    const fake = fakeModels({ phrases, pick: { ...pickThird, choice: 9 } });
    const { outcome } = await findPhoto(deps(fake.models, pixabay().source).deps, post);
    expect(outcome).toMatchObject({ missing: expect.stringMatching(/^no Pixabay candidate/) });
  });

  it.each([
    [429, 'Pixabay limited the requests (429)'],
    [500, 'Pixabay answered 500'],
  ])('goes without a photo when Pixabay answers %i, never naming the key', async (status, why) => {
    const fake = fakeModels({ phrases, pick: pickThird });
    const { deps: photoDeps, logs } = deps(fake.models, pixabay({ status }).source);
    const { outcome, steps } = await findPhoto(photoDeps, post);
    expect(outcome).toMatchObject({ missing: expect.stringContaining(why) });
    expect(JSON.stringify(outcome)).not.toContain(key);
    expect(logs.join('\n')).not.toContain(key);
    expect(steps.map((step) => step.step)).toEqual(['photo phrases']);
  });

  it('keeps the key out of the reason when the request itself fails', async () => {
    const source = pixabaySource(key, {
      fetcher: async (input) => {
        throw new TypeError(`fetch failed for ${String(input)}`);
      },
    });
    const fake = fakeModels({ phrases, pick: pickThird });
    const { outcome } = await findPhoto(deps(fake.models, source).deps, post);
    expect(outcome).toMatchObject({ missing: expect.stringContaining('could not be reached') });
    expect(JSON.stringify(outcome)).not.toContain(key);
  });

  it('goes without a photo when the chosen file is not an image', async () => {
    const fake = fakeModels({ phrases, pick: pickThird });
    const source = pixabay({ image: new TextEncoder().encode('<html>') }).source;
    const { outcome } = await findPhoto(deps(fake.models, source).deps, post);
    expect(outcome).toMatchObject({ missing: expect.stringContaining('is not an image') });
  });
});

describe('photoForPost', () => {
  it('searches, picks and writes the image into the front matter', async () => {
    const fake = fakeModels({ phrases, pick: pickThird });
    const result = await photoForPost(deps(fake.models, pixabay().source).deps, {
      slug: 'abilitarea-serviciului-extern-ssm',
      post: postFile,
    });
    expect(fake.calls[0]!.user).toContain(
      '<lede>Afli ce depui, unde și în cât timp primești certificatul.</lede>'
    );
    expect(fake.calls[0]!.user).toContain('<published>2026-12-02</published>');
    expect(fake.calls[1]!.user).toContain('<published>2026-12-02</published>');
    expect(readFrontMatter(result.post).image).toEqual({
      src: '../../assets/blog/posts/abilitarea-serviciului-extern-ssm.jpg',
      alt: 'Un clipboard cu o listă de verificare, pe un birou de lucru cu fișe.',
      credit: 'Firmbee',
      sourceUrl: 'https://pixabay.com/photos/inspection-clipboard-checklist-4083472/',
    });
    expect(result.post).toContain('\npublished: 2026-12-02\n');
    expect(result.photo.image).toEqual(jpeg(1));
  });

  it('takes a picked Pixabay photo with the alt given, asking no model', async () => {
    const fake = fakeModels({});
    const { source, requests } = pixabay();
    const result = await photoForPost(deps(fake.models, source).deps, {
      slug: 'abilitarea-serviciului-extern-ssm',
      post: postFile,
      pick: '4083472',
      alt: 'Un clipboard pe un birou.',
    });
    expect(fake.calls).toEqual([]);
    expect(requests[0]!.searchParams.get('id')).toBe('4083472');
    expect(requests[1]!.pathname).toBe('/get/g4083472_1280.jpg');
    expect(readFrontMatter(result.post).image).toMatchObject({
      alt: 'Un clipboard pe un birou.',
      credit: 'Firmbee',
    });
  });

  it('asks only for the alt of a picked photo when none is given', async () => {
    const fake = fakeModels({ alt: { alt: 'Un clipboard cu o listă, pe un birou.' } });
    const result = await photoForPost(deps(fake.models, pixabay().source).deps, {
      slug: 's',
      post: postFile,
      pick: '4083472',
    });
    expect(fake.calls.map((call) => call.step)).toEqual(['photo alt']);
    expect(fake.calls[0]!.images).toHaveLength(1);
    expect(result.photo.alt).toBe('Un clipboard cu o listă, pe un birou.');
    expect(result.steps).toHaveLength(1);
  });

  it('takes a photo found by hand, keeping its type, with the alt from the model', async () => {
    const fake = fakeModels({ alt: { alt: 'Un perete verde-salvie.' } });
    const result = await photoForPost(deps(fake.models).deps, {
      slug: 'abilitarea-serviciului-extern-ssm',
      post: postFile,
      file: { image: png, credit: 'Ana Pop', pageUrl: 'https://unsplash.com/photos/abc' },
    });
    expect(fake.calls[0]!.images![0]!.mediaType).toBe('image/png');
    expect(result.photo.kind.ext).toBe('png');
    expect(readFrontMatter(result.post).image).toEqual({
      src: '../../assets/blog/posts/abilitarea-serviciului-extern-ssm.png',
      alt: 'Un perete verde-salvie.',
      credit: 'Ana Pop',
      sourceUrl: 'https://unsplash.com/photos/abc',
    });
  });

  it('refuses a file that is not an image', async () => {
    await expect(
      photoForPost(deps(fakeModels({}).models).deps, {
        slug: 's',
        post: postFile,
        file: { image: new TextEncoder().encode('GIF89a'), credit: 'A', pageUrl: 'https://x.ro/p' },
        alt: 'x',
      })
    ).rejects.toThrow(/not a JPEG, PNG or WebP/);
  });
});

describe('imageKind', () => {
  it.each([
    [jpeg(0), 'jpg'],
    [png, 'png'],
    [new TextEncoder().encode('RIFF\0\0\0\0WEBPVP8 '), 'webp'],
  ])('reads the type from the first bytes', (bytes, ext) => {
    expect(imageKind(bytes)?.ext).toBe(ext);
  });

  it('knows no other type', () => {
    expect(imageKind(new TextEncoder().encode('GIF89a'))).toBeNull();
  });
});

describe('photoReport', () => {
  it('names the photo, the runners-up and the command that swaps it', async () => {
    const fake = fakeModels({ phrases, pick: pickThird });
    const { outcome } = await findPhoto(deps(fake.models, pixabay().source).deps, post);
    expect(
      photoReport(outcome, { preview: null, postPath: 'apps/marketing/src/content/blog/a.md' })
    ).toEqual({
      source: 'Pixabay',
      id: '4083472',
      pageUrl: 'https://pixabay.com/photos/inspection-clipboard-checklist-4083472/',
      author: 'Firmbee',
      alt: 'Un clipboard cu o listă de verificare, pe un birou de lucru cu fișe.',
      preview: null,
      swapCommand:
        'pnpm --filter @ssm-usor/blog photo apps/marketing/src/content/blog/a.md --pick pixabay:<id>',
      runnersUp: [
        { id: '1867751', pageUrl: 'https://pixabay.com/photos/office-documents-desk-1867751/' },
        { id: '3205567', pageUrl: 'https://pixabay.com/photos/signature-contract-pen-3205567/' },
      ],
    });
  });
});

const unsplashKey = 'unsplash-key-must-not-leak';

function unsplashHit(id: string, extra: Record<string, unknown> = {}) {
  return {
    id,
    width: 6000,
    height: 4000,
    premium: false,
    plus: false,
    urls: { raw: `https://images.unsplash.com/photo-${id}?ixid=M3w${id}&ixlib=rb-4.1.0` },
    links: {
      html: `https://unsplash.com/photos/${id}`,
      download_location: `https://api.unsplash.com/photos/${id}/download?ixid=M3w${id}`,
    },
    user: { name: `Ana ${id}`, username: `ana${id}` },
    ...extra,
  };
}

const unsplashResults = [
  unsplashHit('wideOne'),
  unsplashHit('paid1', { premium: true }),
  unsplashHit('paid2', { plus: true }),
  unsplashHit('paid3', {
    urls: { raw: 'https://plus.unsplash.com/premium_photo-paid3?ixid=M3wpaid3' },
  }),
  unsplashHit('narrow', { width: 1000, height: 667 }),
  unsplashHit('wideTwo', { width: 1200, height: 800 }),
];

function unsplash({
  status = 200,
  headers = {},
  image = jpeg(3),
}: { status?: number; headers?: Record<string, string>; image?: Uint8Array<ArrayBuffer> } = {}) {
  const requests: { url: URL; headers: Headers }[] = [];
  const fetcher: typeof fetch = async (input, init) => {
    const url = new URL(String(input));
    requests.push({ url, headers: new Headers(init?.headers) });
    if (url.hostname === 'api.unsplash.com') {
      if (status !== 200) return Response.json({ errors: ['No'] }, { status, headers });
      if (url.pathname === '/search/photos') {
        return Response.json({ total: 6, total_pages: 1, results: unsplashResults });
      }
      const id = decodeURIComponent(url.pathname.replace('/photos/', ''));
      const hit = unsplashResults.find((each) => each.id === id);
      return hit ? Response.json(hit) : Response.json({ errors: ['Not found'] }, { status: 404 });
    }
    return new Response(url.searchParams.get('w') === '1280' ? image : jpeg(4));
  };
  return { source: unsplashSource(unsplashKey, { fetcher }), requests };
}

const unsplashPick = {
  choice: 1,
  runnersUp: [2],
  alt: 'O listă de verificare pe un birou.',
  reason: 'Shows an inspection.',
};
const pixabayMissing = photoSources({}, { only: 'pixabay' })[0]!;
const unsplashMissing = photoSources({}, { only: 'unsplash' })[0]!;

describe('findPhoto with Unsplash as the fallback', () => {
  it('searches Unsplash when there is no Pixabay key, leaving out paid and narrow photos', async () => {
    const fake = fakeModels({ phrases, pick: unsplashPick });
    const { source, requests } = unsplash();
    const { deps: photoDeps, logs } = deps(fake.models, pixabayMissing, source);
    const { outcome, steps } = await findPhoto(photoDeps, post);

    const searches = requests.filter((each) => each.url.pathname === '/search/photos');
    expect(searches.map((each) => each.url.searchParams.get('query'))).toEqual(phrases.phrases);
    expect(Object.fromEntries(searches[0]!.url.searchParams)).toEqual({
      query: 'office documents desk',
      orientation: 'landscape',
      per_page: '10',
      content_filter: 'high',
    });
    expect(searches[0]!.headers.get('Authorization')).toBe(`Client-ID ${unsplashKey}`);
    expect(searches[0]!.headers.get('Accept-Version')).toBe('v1');
    const images = requests.filter((each) => each.url.hostname !== 'api.unsplash.com');
    expect(images.every((each) => !each.headers.has('Authorization'))).toBe(true);
    expect(requests.some((each) => each.url.hostname === 'plus.unsplash.com')).toBe(false);
    expect(fake.calls[1]!.images).toHaveLength(2);
    expect(logs.join('\n')).toContain('3 photos found, 2 at least 1200 px wide.');

    if (!('photo' in outcome)) throw new Error(outcome.missing);
    expect(outcome.photo).toMatchObject({
      source: 'Unsplash',
      provider: 'unsplash',
      fallback: 'PIXABAY_API_KEY is not set',
      alt: 'O listă de verificare pe un birou.',
    });
    expect(outcome.photo.candidate).toEqual({
      id: 'wideOne',
      pageUrl: 'https://unsplash.com/photos/wideOne?utm_source=ssm_usor&utm_medium=referral',
      author: 'Ana wideOne',
      previewUrl:
        'https://images.unsplash.com/photo-wideOne?ixid=M3wwideOne&ixlib=rb-4.1.0&w=640&fm=jpg&q=80&fit=max',
      downloadUrl:
        'https://images.unsplash.com/photo-wideOne?ixid=M3wwideOne&ixlib=rb-4.1.0&w=1280&fm=jpg&q=80&fit=max',
      width: 1280,
      height: 853,
    });
    expect(outcome.photo.image).toEqual(jpeg(3));
    expect(outcome.photo.runnersUp.map((each) => each.id)).toEqual(['wideTwo']);
    expect(steps.map((step) => step.step)).toEqual(['photo phrases', 'photo pick']);
    expect(JSON.stringify(requests.map((each) => each.url.toString()))).not.toContain(unsplashKey);
  });

  it('searches Unsplash when Pixabay fails', async () => {
    const fake = fakeModels({ phrases, pick: unsplashPick });
    const { outcome, steps } = await findPhoto(
      deps(fake.models, pixabay({ status: 500 }).source, unsplash().source).deps,
      post
    );
    expect(outcome).toMatchObject({
      photo: { source: 'Unsplash', fallback: 'Pixabay answered 500 for „office documents desk”' },
    });
    expect(steps.map((step) => step.step)).toEqual(['photo phrases', 'photo pick']);
  });

  it('searches Unsplash when Pixabay has no photo for the phrases', async () => {
    const fake = fakeModels({ phrases: { phrases: ['hard hat'] }, pick: unsplashPick });
    const { outcome } = await findPhoto(
      deps(fake.models, pixabay().source, unsplash().source).deps,
      post
    );
    expect(outcome).toMatchObject({
      photo: {
        source: 'Unsplash',
        fallback: 'Pixabay had no photo at least 1200 px wide for hard hat',
      },
    });
  });

  it('picks once more among Unsplash photos when no Pixabay photo fits', async () => {
    const fake = fakeModels({
      phrases,
      picks: [
        { choice: null, runnersUp: [], alt: '', reason: 'All show food.' },
        { ...unsplashPick, choice: 2, runnersUp: [] },
      ],
    });
    const { outcome, steps } = await findPhoto(
      deps(fake.models, pixabay().source, unsplash().source).deps,
      post
    );
    expect(fake.calls.map((call) => call.images?.length ?? 0)).toEqual([0, 3, 2]);
    if (!('photo' in outcome)) throw new Error(outcome.missing);
    expect(outcome.photo.candidate.id).toBe('wideTwo');
    expect(outcome.photo.candidate.width).toBe(1200);
    expect(outcome.photo.fallback).toBe('no Pixabay candidate shows the subject (All show food.)');
    expect(steps.map((step) => step.step)).toEqual(['photo phrases', 'photo pick', 'photo pick']);
    expect(
      photoReport(outcome, { preview: null, postPath: 'apps/marketing/src/content/blog/a.md' })
    ).toMatchObject({
      source: 'Unsplash',
      fallback: 'no Pixabay candidate shows the subject (All show food.)',
      swapCommand:
        'pnpm --filter @ssm-usor/blog photo apps/marketing/src/content/blog/a.md --pick unsplash:<id>',
    });
  });

  it('never asks Unsplash when Pixabay finds a photo that fits', async () => {
    const fake = fakeModels({ phrases, pick: pickThird });
    const fallback = unsplash();
    const { outcome } = await findPhoto(
      deps(fake.models, pixabay().source, fallback.source).deps,
      post
    );
    expect(outcome).toMatchObject({ photo: { source: 'Pixabay' } });
    expect('fallback' in (outcome as { photo: object }).photo).toBe(false);
    expect(fallback.requests).toEqual([]);
  });

  it.each([
    [401, {}, 'Unsplash refused the access key (401)'],
    [403, { 'X-Ratelimit-Remaining': '0' }, 'Unsplash limited the requests (403)'],
  ])(
    'goes without a photo when Unsplash answers %i too, naming both reasons and no key',
    async (status, headers, why) => {
      const fake = fakeModels({ phrases, pick: pickThird });
      const { deps: photoDeps, logs } = deps(
        fake.models,
        pixabay({ status: 429 }).source,
        unsplash({ status, headers }).source
      );
      const { outcome } = await findPhoto(photoDeps, post);
      expect(outcome).toEqual({
        missing: `Pixabay limited the requests (429) for „office documents desk”; ${why} for „office documents desk”`,
      });
      for (const text of [JSON.stringify(outcome), logs.join('\n')]) {
        expect(text).not.toContain(key);
        expect(text).not.toContain(unsplashKey);
      }
    }
  );

  it('goes without a photo, asking nothing, when neither source has a key', async () => {
    const fake = fakeModels({});
    const { outcome } = await findPhoto(deps(fake.models, ...photoSources({})).deps, post);
    expect(outcome).toEqual({
      missing: 'PIXABAY_API_KEY is not set; UNSPLASH_ACCESS_KEY is not set',
    });
    expect(fake.calls).toEqual([]);
  });

  it('names only the sources tried before when the last one has no key', async () => {
    const fake = fakeModels({
      phrases,
      pick: { choice: null, runnersUp: [], alt: '', reason: 'All show food.' },
    });
    const { outcome } = await findPhoto(
      deps(fake.models, pixabay().source, unsplashMissing).deps,
      post
    );
    expect(outcome).toEqual({
      missing:
        'no Pixabay candidate shows the subject (All show food.); UNSPLASH_ACCESS_KEY is not set',
    });
  });
});

describe('photoForPost with an Unsplash pick', () => {
  it('takes the picked Unsplash photo, crediting its author with a referral link', async () => {
    const fake = fakeModels({});
    const { source, requests } = unsplash();
    const result = await photoForPost(deps(fake.models, pixabayMissing, source).deps, {
      slug: 'abilitarea-serviciului-extern-ssm',
      post: postFile,
      pick: 'unsplash:wideOne',
      alt: 'O listă pe un birou.',
    });
    expect(requests.map((each) => `${each.url.hostname}${each.url.pathname}`)).toEqual([
      'api.unsplash.com/photos/wideOne',
      'images.unsplash.com/photo-wideOne',
    ]);
    expect(requests[1]!.url.searchParams.get('w')).toBe('1280');
    expect(readFrontMatter(result.post).image).toEqual({
      src: '../../assets/blog/posts/abilitarea-serviciului-extern-ssm.jpg',
      alt: 'O listă pe un birou.',
      credit: 'Ana wideOne',
      sourceUrl: 'https://unsplash.com/photos/wideOne?utm_source=ssm_usor&utm_medium=referral',
    });
  });

  it.each([
    ['unsplash:paid1', /Unsplash\+ photo/],
    ['unsplash:gone', /Unsplash has no photo gone/],
  ])('refuses %s', async (pick, why) => {
    await expect(
      photoForPost(deps(fakeModels({}).models, unsplash().source).deps, {
        slug: 's',
        post: postFile,
        pick,
        alt: 'x',
      })
    ).rejects.toThrow(why);
  });

  it('says which key is missing for a pick from a source without one', async () => {
    await expect(
      photoForPost(deps(fakeModels({}).models, pixabay().source, unsplashMissing).deps, {
        slug: 's',
        post: postFile,
        pick: 'unsplash:wideOne',
        alt: 'x',
      })
    ).rejects.toThrow('No Unsplash photo to pick: UNSPLASH_ACCESS_KEY is not set.');
  });
});

describe('parsePick', () => {
  it.each([
    ['4083472', { provider: 'pixabay', id: '4083472' }],
    ['pixabay:4083472', { provider: 'pixabay', id: '4083472' }],
    ['unsplash:a-B_3xY', { provider: 'unsplash', id: 'a-B_3xY' }],
  ])('reads %s', (ref, expected) => {
    expect(parsePick(ref)).toEqual(expected);
  });

  it.each(['flickr:1', 'unsplash:'])('refuses %s', (ref) => {
    expect(() => parsePick(ref)).toThrow(/--pick takes/);
  });
});
