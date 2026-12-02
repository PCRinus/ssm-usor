import { describe, expect, it } from 'vitest';

import type { BacklogEntry } from './backlog';
import { draftPost, readDraftFile, reviewExisting } from './chain';
import type { Models, StructuredRequest, TextRequest } from './gateway';
import type { ActReading } from './law';
import type { Review } from './review';

const entry: BacklogEntry = {
  slug: 'raportul-semestrial-serviciu-extern-ssm',
  topic: 'servicii-externe',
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

const timeline = [
  '```timeline',
  'steps:',
  '  - label: "Trimiți raportul"',
  '  - label: Verificarea',
  'spans:',
  '  - from: 1',
  '    to: 2',
  '    label: în 15 zile',
  'caption: Raportul semestrial (art. 34).',
  '```',
].join('\n');

const supported: Review = {
  claims: [{ claim: 'c', verdict: 'supported', article: 'art. 34', quote: 'q', note: '' }],
  language: [],
};
const wrong: Review = {
  claims: [{ claim: 'c', verdict: 'wrong', article: 'art. 34', quote: 'q', note: 'n' }],
  language: [{ text: 'fişă', problem: 'cedilla', suggestion: 'fișă' }],
};

function fakeModels(reviews: Review[], revisionLead = 'LEAD: L\n') {
  const texts: TextRequest[] = [];
  const structured: StructuredRequest<unknown>[] = [];
  const answers = [
    'FIȘĂ',
    `TITLU: Titlu "nou"\nDESCRIERE: D\nLEAD: L\n\n${body('prima')}\n\n${timeline}\n\nFinal.`,
    `TITLU: Titlu\nDESCRIERE: D\n${revisionLead}\n${body('a doua')}\n\n${timeline}\n\nFinal.`,
  ];
  const models: Models = {
    async text(request) {
      texts.push(request);
      return { text: answers[texts.length - 1]!, usage: { input: 1_000, output: 500 } };
    },
    async structured(request) {
      structured.push(request as StructuredRequest<unknown>);
      return {
        raw: JSON.stringify(reviews[structured.length - 1]),
        usage: { input: 2_000, output: 1_000 },
      };
    },
  };
  return { models, texts, structured };
}

function deps(models: Models) {
  const saved = new Map<string, string>();
  let now = 0;
  return {
    saved,
    deps: {
      models,
      readLaw: async () => readings,
      prompts: { factSheet: 'FS', writer: 'W', reviewer: 'R', revision: 'Fix:\n{{findings}}' },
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
    expect(fake.texts.map((request) => request.step)).toEqual(['fact sheet', 'draft']);
    expect(result.revised).toBe(false);
    expect(result.draft.title).toBe('Titlu „nou”');
    expect(result.corrections).toEqual([{ kind: 'quotes', count: 1 }]);
    expect(result.findings).toEqual([]);
    expect(result.steps.map((step) => [step.step, step.cost])).toEqual([
      ['fact sheet', 0.007],
      ['draft', 0.007],
      ['review', 0.014],
    ]);
    expect([...saved.keys()]).toEqual(
      expect.arrayContaining(['law.md', 'fact-sheet.md', 'draft.raw.md', 'review.json'])
    );
  });

  it('gives the writer the fact sheet, and the reviewer the law text', async () => {
    const fake = fakeModels([supported]);
    await draftPost(deps(fake.models).deps, entry);
    expect(fake.texts[1]!.messages[0]!.content).toContain('FIȘĂ');
    expect(fake.structured[0]!.user).toContain('raport de activitate semestrial');
    expect(fake.structured[0]!.user).not.toContain('FIȘĂ');
  });

  it('revises once with the findings and reviews again when a claim is wrong', async () => {
    const fake = fakeModels([wrong, wrong]);
    const result = await draftPost(deps(fake.models).deps, entry);
    expect(fake.texts.map((request) => request.step)).toEqual(['fact sheet', 'draft', 'revision']);
    const revision = fake.texts[2]!.messages;
    expect(revision.map((message) => message.role)).toEqual(['user', 'assistant', 'user']);
    expect(revision[2]!.content).toContain('WRONG (art. 34): „c”. n');
    expect(revision[2]!.content).toContain('„fişă”: cedilla');
    expect(result.revised).toBe(true);
    expect(result.draft.body).toContain('a doua');
    expect(result.review).toEqual(wrong);
    expect(fake.structured).toHaveLength(2);
  });

  it('carries the timeline unchanged to the reviewer, the revision and the result', async () => {
    const fake = fakeModels([wrong, supported]);
    const result = await draftPost(deps(fake.models).deps, entry);
    expect(fake.structured[0]!.user).toContain(timeline);
    expect(fake.texts[2]!.messages[1]!.content).toContain(`LEAD: L\n\n`);
    expect(fake.texts[2]!.messages[1]!.content).toContain(timeline);
    expect(fake.structured[1]!.user).toContain(timeline);
    expect(result.draft.body).toContain(timeline);
    expect(result.findings).toEqual([]);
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
    expect(fake.texts[2]!.messages[2]!.content).toContain("The law says: „$& $'”");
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
      readDraftFile('---\ntitle: "T: t"\ndescription: D\nlede: L\ntopic: ssm\n---\n\nB\n')
    ).toEqual({ title: 'T: t', description: 'D', lede: 'L', body: 'B' });
  });

  it('reads a post file written before ledes, leaving the lede for the checks to report', () => {
    expect(readDraftFile('---\ntitle: T\ndescription: D\n---\n\nB\n').lede).toBe('');
  });
});
