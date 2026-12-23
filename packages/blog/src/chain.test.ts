import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import type { BacklogEntry } from './backlog';
import {
  bucharestDate,
  draftPost,
  readDraftFile,
  reviewExisting,
  styleExisting,
  stylePost,
} from './chain';
import { drawingLine } from './drawings';
import { type Models, PaidAnswerError, type StructuredRequest, type TextRequest } from './gateway';
import type { ActReading } from './law';
import type { Review } from './review';

const entry: BacklogEntry = {
  slug: 'raportul-semestrial-serviciu-extern-ssm',
  topics: ['servicii-externe'],
  phrase: 'raport semestrial',
  related: [],
  reader: 'r',
  outcome: 'o',
  outline: ['x'],
  sources: [{ act: 'hg-1425-2006', portalId: 76337, articles: ['art. 34'] }],
};

const readings: ActReading[] = [
  {
    act: 'hg-1425-2006',
    title: 'HOTĂRÂRE nr. 1425 din 11 octombrie 2006',
    portalId: 76337,
    url: 'https://legislatie.just.ro/Public/DetaliiDocument/76337',
    consolidatedOn: '2022-03-07',
    passages: [
      {
        act: 'hg-1425-2006',
        reference: 'art. 34',
        label: '34',
        kind: 'article',
        where: 'Anexa',
        text: '(1) Serviciul extern … raport de activitate semestrial.',
      },
    ],
  },
];

const body = (marker: string) =>
  `${Array.from({ length: 950 }, () => 'cuvânt').join(' ')} ${marker} (art. 34)`;

const supported: Review = {
  claims: [{ claim: 'c', verdict: 'supported', article: 'art. 34', quote: 'q', note: '' }],
  language: [],
};
const wrong: Review = {
  claims: [{ claim: 'c', verdict: 'wrong', article: 'art. 34', quote: 'q', note: 'n' }],
  language: [{ text: 'fişă', problem: 'cedilla', suggestion: 'fișă' }],
};

const echo = (request: TextRequest) => request.messages[0]!.content;

function fakeModels(
  reviews: Review[],
  revisionLead = 'LEAD: L\n',
  style: (request: TextRequest) => string = echo
) {
  const texts: TextRequest[] = [];
  const structured: StructuredRequest<unknown>[] = [];
  const order: string[] = [];
  const answers: Record<string, (request: TextRequest) => string> = {
    'fact sheet': () => 'FIȘĂ',
    draft: () => `TITLU: Titlu "nou"\nDESCRIERE: D\nLEAD: L\n\n${body('prima')}`,
    revision: () => `TITLU: Titlu\nDESCRIERE: D\n${revisionLead}\n${body('a doua')}`,
    style,
    'revision style': style,
  };
  const models: Models = {
    async text(request) {
      texts.push(request);
      order.push(request.step);
      return { text: answers[request.step]!(request), usage: { input: 1_000, output: 500 } };
    },
    async structured(request) {
      structured.push(request as StructuredRequest<unknown>);
      order.push(request.step);
      return {
        raw: JSON.stringify(reviews[structured.length - 1]),
        usage: { input: 2_000, output: 1_000 },
      };
    },
  };
  const step = (name: string) => texts.find((request) => request.step === name)!;
  return { models, texts, structured, order, step };
}

function deps(models: Models) {
  const saved = new Map<string, string>();
  let now = 0;
  return {
    saved,
    deps: {
      models,
      readLaw: async () => readings,
      prompts: {
        factSheet: 'FS',
        writer: 'W',
        reviewer: 'R',
        revision: 'Fix:\n{{findings}}',
        style: 'STYLE',
      },
      save: (name: string, content: string) => saved.set(name, content),
      log: () => {},
      today: () => '2026-12-02',
      clock: () => (now += 1_000),
    },
  };
}

describe('draftPost', () => {
  it('stops after one review when every claim is supported', async () => {
    const fake = fakeModels([supported]);
    const { deps: chain, saved } = deps(fake.models);
    const result = await draftPost(chain, entry);
    expect(fake.order).toEqual(['fact sheet', 'draft', 'style', 'review']);
    expect(result.revised).toBe(false);
    expect(result.draft.title).toBe('Titlu „nou”');
    expect(result.corrections).toEqual([{ kind: 'quotes', count: 1 }]);
    expect(result.findings).toEqual([]);
    expect(result.steps.map((step) => [step.step, step.cost])).toEqual([
      ['fact sheet', 0.007],
      ['draft', 0.014],
      ['style', 0.007],
      ['review', 0.014],
    ]);
    expect(result.steps[2]!.model).toBe('gpt-6.2-sol');
    expect([...saved.keys()]).toEqual(
      expect.arrayContaining([
        'law.md',
        'fact-sheet.md',
        'draft.raw.md',
        'style.raw.md',
        'style.md',
        'review.json',
      ])
    );
    expect(result.style).toEqual([{ step: 'style', reasons: [] }]);
  });

  it('gives the writer the fact sheet, and the reviewer the law text', async () => {
    const fake = fakeModels([supported]);
    await draftPost(deps(fake.models).deps, entry);
    expect(fake.step('draft').messages[0]!.content).toContain('FIȘĂ');
    expect(fake.structured[0]!.user).toContain('raport de activitate semestrial');
    expect(fake.structured[0]!.user).not.toContain('FIȘĂ');
  });

  it('revises once with the findings and reviews again when a claim is wrong', async () => {
    const fake = fakeModels([wrong, wrong]);
    const result = await draftPost(deps(fake.models).deps, entry);
    expect(fake.order).toEqual([
      'fact sheet',
      'draft',
      'style',
      'review',
      'revision',
      'revision style',
      'second review',
    ]);
    const revision = fake.step('revision').messages;
    expect(revision.map((message) => message.role)).toEqual(['user', 'assistant', 'user']);
    expect(revision[2]!.content).toContain('WRONG (art. 34): „c”. n');
    expect(revision[2]!.content).toContain('„fişă”: cedilla');
    expect(result.revised).toBe(true);
    expect(result.draft.body).toContain('a doua');
    expect(result.review).toEqual(wrong);
    expect(fake.structured).toHaveLength(2);
  });

  it('carries the lede to the revision', async () => {
    const fake = fakeModels([wrong, supported]);
    await draftPost(deps(fake.models).deps, entry);
    expect(fake.step('revision').messages[1]!.content).toContain(`LEAD: L\n\n`);
  });

  it('keeps the first lede when the revision leaves it out', async () => {
    const fake = fakeModels([wrong, supported], '');
    const result = await draftPost(deps(fake.models).deps, entry);
    expect(result.draft.lede).toBe('L');
    expect(result.findings).toEqual([]);
  });

  it('hands the findings to the writer as written, even with a dollar sign in the law', async () => {
    const priced: Review = {
      claims: [{ claim: 'c', verdict: 'wrong', article: 'art. 34', quote: "$& $'", note: 'n' }],
      language: [],
    };
    const fake = fakeModels([priced, priced]);
    await draftPost(deps(fake.models).deps, entry);
    expect(fake.step('revision').messages[2]!.content).toContain("The law says: „$& $'”");
  });

  it('stops when the writer answers outside its format, after keeping the answer', async () => {
    const fake = fakeModels([supported]);
    fake.models.text = async (request) => ({
      text: request.step === 'draft' ? '**TITLU:** x' : 'FIȘĂ',
      usage: { input: 1, output: 1 },
    });
    const { deps: chain, saved } = deps(fake.models);
    await expect(draftPost(chain, entry)).rejects.toThrow(/TITLU/);
    expect(saved.get('draft.raw.md')).toBe('**TITLU:** x');
  });

  it('does not revise when claims are only supported and dated', async () => {
    const dated: Review = {
      claims: [
        { claim: 'c', verdict: 'supported', article: 'art. 34', quote: 'q', note: '' },
        {
          claim: 'Legea nr. 90/1996',
          verdict: 'dated',
          article: 'art. 34',
          quote: 'Legea nr. 90/1996',
          note: 'Check if superseded.',
        },
      ],
      language: [],
    };
    const fake = fakeModels([dated]);
    const result = await draftPost(deps(fake.models).deps, entry);
    expect(fake.order).toEqual(['fact sheet', 'draft', 'style', 'review']);
    expect(result.revised).toBe(false);
    expect(result.review).toEqual(dated);
  });

  it('stops before any model call when a pre-2005 act has lei amounts and no lei field', async () => {
    const fake = fakeModels([supported]);
    const { deps: chain } = deps(fake.models);
    chain.readLaw = async () => [
      {
        act: 'lege-53-2003',
        title: 'LEGE nr. 53/2003',
        portalId: 41625,
        url: 'https://legislatie.just.ro/Public/DetaliiDocument/41625',
        consolidatedOn: '2026-01-01',
        passages: [
          {
            act: 'lege-53-2003',
            reference: 'art. 260',
            label: '260',
            kind: 'article',
            where: null,
            text: 'Amendă de 5.000 lei.',
          },
        ],
      },
    ];
    await expect(draftPost(chain, entry)).rejects.toThrow(/lege-53-2003.*lei: old.*lei: new/);
    expect(fake.texts).toEqual([]);
    expect(fake.structured).toEqual([]);
  });

  it('stops before any model call when lei: old converts an amount below 1 leu', async () => {
    const fake = fakeModels([supported]);
    const { deps: chain } = deps(fake.models);
    chain.readLaw = async () => [
      {
        act: 'lege-53-2003',
        title: 'LEGE nr. 53/2003',
        portalId: 41625,
        url: 'https://legislatie.just.ro/Public/DetaliiDocument/41625',
        consolidatedOn: '2026-01-01',
        lei: 'old',
        passages: [
          {
            act: 'lege-53-2003',
            reference: 'art. 260',
            label: '260',
            kind: 'article',
            where: null,
            text: 'Amendă de 5.000 lei.',
          },
        ],
      },
    ];
    await expect(draftPost(chain, entry)).rejects.toThrow(/lege-53-2003.*less than 1 leu/);
    expect(fake.texts).toEqual([]);
    expect(fake.structured).toEqual([]);
  });
});

describe('bucharestDate', () => {
  it('uses Europe/Bucharest calendar days across UTC midnight in winter and summer', () => {
    expect(bucharestDate(new Date('2026-12-08T21:59:59Z'))).toBe('2026-12-08');
    expect(bucharestDate(new Date('2026-12-08T22:00:00Z'))).toBe('2026-12-09');
    expect(bucharestDate(new Date('2026-07-08T20:59:59Z'))).toBe('2026-07-08');
    expect(bucharestDate(new Date('2026-07-08T21:00:00Z'))).toBe('2026-07-09');
  });
});

describe('the style pass', () => {
  const reword = (request: TextRequest) =>
    request.messages[0]!.content.replace('prima', 'întâia')
      .replace('a doua', 'a doua oară')
      .replace(/^TITLU: .*$/m, 'TITLU: Alt titlu')
      .replace(/^DESCRIERE: .*$/m, 'DESCRIERE: Altă descriere')
      .replace(/^LEAD: .*$/m, 'LEAD: Alt lead');

  it('edits the checked draft with its own prompt, and the reviewer reads the edited text', async () => {
    const fake = fakeModels([supported], undefined, reword);
    const result = await draftPost(deps(fake.models).deps, entry);
    const style = fake.step('style');
    expect(style).toMatchObject({ model: 'gpt-6.2-sol', system: 'STYLE' });
    expect(style.messages).toHaveLength(1);
    expect(style.messages[0]!.content).toContain('TITLU: Titlu „nou”');
    expect(fake.structured[0]!.user).toContain('întâia');
    expect(result.draft.body).toContain('întâia');
  });

  it('keeps the title and description from before the pass, and takes its lede', async () => {
    const fake = fakeModels([supported], undefined, reword);
    const result = await draftPost(deps(fake.models).deps, entry);
    expect(result.draft).toMatchObject({
      title: 'Titlu „nou”',
      description: 'D',
      lede: 'Alt lead',
    });
  });

  it('runs again after a revision, before the second review', async () => {
    const fake = fakeModels([wrong, supported], undefined, reword);
    const { deps: chain, saved } = deps(fake.models);
    const result = await draftPost(chain, entry);
    expect(fake.step('revision style').messages[0]!.content).toContain('a doua');
    expect(fake.structured[1]!.user).toContain('a doua oară');
    expect(result.draft.body).toContain('a doua oară');
    expect(saved.has('revision-style.raw.md')).toBe(true);
    expect(saved.has('revision-style.md')).toBe(true);
  });

  it('is undone when it changes a cited article, and the run goes on with the text before it', async () => {
    const fake = fakeModels([supported], undefined, (request) =>
      echo(request).replace('prima (art. 34)', 'prima (art. 35)')
    );
    const { deps: chain, saved } = deps(fake.models);
    const result = await draftPost(chain, entry);
    expect(result.style).toEqual([
      {
        step: 'style',
        reasons: [
          'the cited articles differ (lost: 34; added: 35)',
          'the numbers differ (lost: 34; added: 35)',
        ],
      },
    ]);
    expect(fake.structured[0]!.user).toContain('prima (art. 34)');
    expect(result.findings).toEqual([]);
    expect(saved.has('style.raw.md')).toBe(true);
    expect(saved.has('style.md')).toBe(false);
  });

  it('is undone when its call fails after being paid for, and its cost is counted', async () => {
    const fake = fakeModels([supported], undefined, () => {
      throw new PaidAnswerError('style: the answer stopped early (refusal).', {
        input: 4_000,
        output: 100,
      });
    });
    const result = await draftPost(deps(fake.models).deps, entry);
    expect(result.style).toEqual([
      { step: 'style', reasons: ['style: the answer stopped early (refusal).'] },
    ]);
    expect(result.draft.body).toContain('prima');
    expect(fake.order.at(-1)).toBe('review');
    expect(result.steps.find((step) => step.step === 'style')).toMatchObject({
      model: 'gpt-6.2-sol',
      usage: { input: 4_000, output: 100 },
      cost: 0.009,
    });
  });

  it('still stops the run on any other failure of its call', async () => {
    const fake = fakeModels([supported], undefined, () => {
      throw new Error('style: the gateway answered 400');
    });
    await expect(draftPost(deps(fake.models).deps, entry)).rejects.toThrow(/answered 400/);
  });

  it("is undone when its answer is not in the writer's format", async () => {
    const fake = fakeModels([supported], undefined, () => 'Iată textul revizuit.');
    const result = await draftPost(deps(fake.models).deps, entry);
    expect(result.style![0]!.reasons[0]).toMatch(/TITLU/);
    expect(result.draft.body).toContain('prima');
    expect(fake.order.at(-1)).toBe('review');
  });
});

describe('styleExisting', () => {
  const drawing = drawingLine(entry.slug, 1, 'Axa', 'Pașii "pe rând" (art. 34).');
  const post = {
    title: 'T',
    description: 'D',
    lede: 'Afli — repede — tot.',
    body: `## Când?\n\nTextul — vechi (art. 34).\n\n${drawing}\n\nFinal.`,
  };

  it('keeps the drawing lines where they are and corrects only the text around them', async () => {
    const fake = fakeModels([], undefined, (request) =>
      echo(request)
        .replace('Afli — repede — tot.', 'Afli repede tot.')
        .replace('Textul — vechi', 'Textul "nou"')
    );
    const result = await styleExisting(deps(fake.models).deps, post);
    expect(fake.step('style').messages[0]!.content).toContain(drawing);
    expect(result.pass.reasons).toEqual([]);
    expect(result.draft.lede).toBe('Afli repede tot.');
    expect(result.draft.body).toBe(`## Când?\n\nTextul „nou” (art. 34).\n\n${drawing}\n\nFinal.`);
    expect(result.findings).toEqual([]);
    expect(result.steps.map((step) => step.step)).toEqual(['style']);
  });

  it('gives the post back unchanged when the pass touches a drawing line', async () => {
    const fake = fakeModels([], undefined, (request) =>
      echo(request).replace('Pașii', 'Etapele').replace('Textul — vechi', 'Textul nou')
    );
    const result = await styleExisting(deps(fake.models).deps, post);
    expect(result.pass.reasons).toEqual(['the image lines differ (1 before, 1 after)']);
    expect(result.draft).toEqual(post);
    expect(result.findings.map((finding) => finding.kind)).toEqual(['em_dash', 'em_dash']);
  });

  it("leaves dashes in a drawing's line out of the findings, since the pass may not touch it", async () => {
    const dashed = drawingLine(entry.slug, 1, 'Axa — pași', 'Pașii (art. 34).');
    const fake = fakeModels([]);
    const result = await styleExisting(deps(fake.models).deps, {
      ...post,
      lede: 'L',
      body: `Text (art. 34).\n\n${dashed}`,
    });
    expect(result.findings).toEqual([]);
  });
});

describe('stylePost', () => {
  const post = readFileSync(new URL('../fixtures/style/post.md', import.meta.url), 'utf8');
  const frontMatter = (text: string) => text.slice(0, text.indexOf('\n---\n'));

  it('gives a post back byte for byte when the pass changes nothing', async () => {
    const fake = fakeModels([]);
    expect((await stylePost(deps(fake.models).deps, post)).post).toBe(post);
  });

  it('writes back the lede and the body, and nothing else of the front matter', async () => {
    const fake = fakeModels([], undefined, (request) =>
      echo(request)
        .replace(
          /^LEAD: .*$/m,
          'LEAD: Ce faci, ce pui în dosar și în cât timp primești certificatul.'
        )
        .replace('Pe scurt, pregătirea', 'Pregătirea')
    );
    const result = await stylePost(deps(fake.models).deps, post);
    expect(result.pass.reasons).toEqual([]);
    expect(frontMatter(result.post)).toBe(
      frontMatter(post).replace(
        /^lede: .*$/m,
        "lede: 'Ce faci, ce pui în dosar și în cât timp primești certificatul.'"
      )
    );
    expect(result.post).toContain('\n\nPregătirea profesională');
    expect(result.post).toContain('![Axă: anunțul comisiei');
  });

  it('leaves the post as it was when the pass is undone', async () => {
    const fake = fakeModels([], undefined, (request) =>
      echo(request).replace('15 zile', '14 zile')
    );
    const result = await stylePost(deps(fake.models).deps, post);
    expect(result.pass.reasons).toEqual(['the numbers differ (lost: 15; added: 14)']);
    expect(result.post).toBe(post);
  });
});

describe('reviewExisting', () => {
  it('reads the law, checks the draft and reviews it, without the writer', async () => {
    const fake = fakeModels([supported]);
    const result = await reviewExisting(deps(fake.models).deps, entry, {
      title: 'T',
      description: 'D',
      lede: 'L',
      body: 'scurt (art. 44)',
    });
    expect(fake.texts).toEqual([]);
    expect(result.findings.map((finding) => finding.kind)).toEqual([
      'word_count',
      'unfetched_article',
    ]);
  });

  it("checks and reviews the text without its drawings' lines", async () => {
    const fake = fakeModels([supported]);
    const drawing = drawingLine(entry.slug, 1, 'Axa', 'Pașii (art. 99).');
    const result = await reviewExisting(deps(fake.models).deps, entry, {
      title: 'T',
      description: 'D',
      lede: 'L',
      body: `${body('x')}\n\n${drawing}\n\nFinal.`,
    });
    expect(result.findings).toEqual([]);
    expect(fake.structured[0]!.user).not.toContain('Pașii');
  });
});

describe('readDraftFile', () => {
  it('reads a writer answer', () => {
    expect(readDraftFile('TITLU: T\nDESCRIERE: D\nLEAD: L\n\nB')).toEqual({
      title: 'T',
      description: 'D',
      lede: 'L',
      body: 'B',
    });
  });

  it('reads a post file', () => {
    expect(
      readDraftFile('---\ntitle: "T: t"\ndescription: D\nlede: L\ntopics: [ssm]\n---\n\nB\n')
    ).toEqual({ title: 'T: t', description: 'D', lede: 'L', body: 'B' });
  });

  it('reads a post file written before ledes, leaving the lede for the checks to report', () => {
    expect(readDraftFile('---\ntitle: T\ndescription: D\n---\n\nB\n').lede).toBe('');
  });
});
