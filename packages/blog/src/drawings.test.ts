import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import {
  type DrawingDeps,
  drawingLine,
  type DrawingReview,
  drawingsReport,
  drawPost,
  findAnchor,
  withoutDrawings,
} from './drawings';
import { type Models, PaidAnswerError, type StructuredRequest } from './gateway';
import { bodyOf, formatPost } from './post';
import { drawingsSection } from './report';

const fixture = (name: string) =>
  readFileSync(new URL(`../fixtures/drawings/${name}`, import.meta.url), 'utf8');
const wideSvg = fixture('timeline-wide.svg');
const narrowSvg = fixture('timeline-narrow.svg');

const slug = 'abilitarea-serviciului-extern-ssm';
const body = [
  'Primul paragraf.',
  '## Cum trimiți dosarul?',
  'Trimite dosarul prin poștă, cu confirmare de primire, cu cel puțin 10 zile înainte de întrunire (art. 38 din norme).',
  'Ultimul paragraf.',
].join('\n\n');

const input = {
  slug,
  draft: { title: 'Abilitarea', description: 'D', lede: 'Afli tot.', body },
  facts: {
    kind: 'fact sheet' as const,
    text: '1. Dosarul se trimite cu 10 zile înainte (art. 38).',
  },
  law: 'LEGEA',
  brief: 'BRIEF',
};

const proposal = (overrides: Record<string, string> = {}) => ({
  after:
    'Trimite dosarul prin poștă, cu confirmare de primire, cu cel puțin 10 zile înainte de întrunire (art. 38 din norme).',
  alt: 'Axă a timpului: dosarul se trimite cu cel puțin 10 zile înainte.',
  caption: 'De la anunț la certificat (art. 38 și 39 din norme).',
  wide: wideSvg,
  narrow: narrowSvg,
  ...overrides,
});

const supported = (drawing: number): DrawingReview['claims'][number] => ({
  drawing,
  claim: 'cel puțin 10 zile înainte',
  verdict: 'supported',
  article: 'art. 38',
  quote: 'q',
  note: '',
});

const unchanged = { changed: false, note: '', wide: '', narrow: '' };

type Answers = {
  drawings: unknown;
  looks?: unknown[];
  review?: DrawingReview;
};

function fake(answers: Answers) {
  const calls: StructuredRequest<unknown>[] = [];
  const looks = [...(answers.looks ?? [])];
  const models: Models = {
    async text() {
      throw new Error('no text calls');
    },
    async structured(request) {
      calls.push(request as StructuredRequest<unknown>);
      const answer =
        request.step === 'drawings'
          ? answers.drawings
          : request.step.endsWith('look')
            ? (looks.shift() ?? unchanged)
            : (answers.review ?? { claims: [], language: [] });
      if (answer instanceof Error) throw answer;
      return { raw: JSON.stringify(answer), usage: { input: 1_000, output: 500 } };
    },
  };
  const saved = new Map<string, string | Uint8Array>();
  const rendered: string[] = [];
  const deps: DrawingDeps = {
    models,
    render: async (svg) => {
      rendered.push(svg);
      return new Uint8Array([0x89, 0x50, 0x4e, 0x47]);
    },
    prompts: { illustrator: 'ILLUSTRATOR', look: 'LOOK', reviewer: 'REVIEWER' },
    save: (name, content) => saved.set(name, content),
    log: () => {},
  };
  return { deps, calls, saved, rendered };
}

describe('drawPost', () => {
  it('draws nothing when the illustrator sees no need, and leaves the body as it was', async () => {
    const { deps, calls } = fake({
      drawings: { reason: 'A plain list says it all.', drawings: [] },
    });
    const outcome = await drawPost(deps, input);
    expect(outcome).toMatchObject({
      reason: 'A plain list says it all.',
      kept: [],
      dropped: [],
      body,
    });
    expect(calls.map((call) => call.step)).toEqual(['drawings']);
    expect(calls[0]).toMatchObject({
      model: 'claude-sonnet-5-5',
      effort: 'medium',
      system: 'ILLUSTRATOR',
    });
    expect(calls[0]!.user).toContain('# Abilitarea\n\nAfli tot.\n\nPrimul paragraf.');
    expect(calls[0]!.user).toContain('<facts kind="fact sheet">\n1. Dosarul');
    expect(outcome.steps.map((step) => step.step)).toEqual(['drawings']);
  });

  it('keeps a drawing that passes the look and the review, after its paragraph', async () => {
    const { deps, calls, saved } = fake({
      drawings: { reason: 'Deadlines in order.', drawings: [proposal()] },
      review: { claims: [supported(1)], language: [] },
    });
    const outcome = await drawPost(deps, input);
    expect(outcome.dropped).toEqual([]);
    expect(outcome.kept).toHaveLength(1);
    const [drawing] = outcome.kept;
    expect(drawing).toMatchObject({ n: 1, proposed: 1, look: 'unchanged' });
    expect(drawing!.wide.svg).toContain('viewBox="0 0 680 250"');
    expect(drawing!.narrow.svg).toContain('viewBox="0 0 360 420"');
    expect(drawing!.wide.svg).toContain(`id="${slug}-1-wide-arrow"`);
    expect(drawing!.narrow.svg).toContain(`id="${slug}-1-narrow-arrow"`);
    expect(outcome.body.split('\n\n')).toEqual([
      'Primul paragraf.',
      '## Cum trimiți dosarul?',
      input.draft.body.split('\n\n')[2],
      `![Axă a timpului: dosarul se trimite cu cel puțin 10 zile înainte.](../../assets/blog/posts/${slug}-1.svg "De la anunț la certificat (art. 38 și 39 din norme).")`.replace(
        '(art. 38 și 39 din norme).")',
        '\\(art. 38 și 39 din norme\\).")'
      ),
      'Ultimul paragraf.',
    ]);

    const look = calls.find((call) => call.step === 'drawing 1 look')!;
    expect(look.images!.map((image) => [image.label, image.mediaType])).toEqual([
      ['The wide drawing, rendered at 1360 px wide (twice its viewBox):', 'image/png'],
      ['The narrow drawing, rendered at 720 px wide (twice its viewBox):', 'image/png'],
    ]);
    expect(look.user).toMatch(/^LOOK\n\n<caption>/);
    expect(look.user).toContain('Found in code: nothing.');

    const review = calls.find((call) => call.step === 'drawing review')!;
    expect(review).toMatchObject({
      model: 'claude-sonnet-5-5',
      system: 'REVIEWER',
      effort: 'high',
    });
    expect(review.user).toContain('<law>\nLEGEA\n</law>');
    expect(review.user).toMatch(/<\/draft>\n\n<drawings>\n## Drawing 1\n/);
    expect(review.user).toContain('Alt: Axă a timpului');
    expect(review.user).toContain(
      "The wide version's words, in reading order:\n- cel puțin 15 zile înainte"
    );
    expect(review.user).toContain("The narrow version's words, in reading order:\n- Anunțul");
    expect(review.images).toHaveLength(1);
    expect(saved.has('drawings.raw.json')).toBe(true);
    expect(saved.has('drawing-1-wide.before.png')).toBe(true);
    expect(outcome.steps.map((step) => step.step)).toEqual([
      'drawings',
      'drawing 1 look',
      'drawing review',
    ]);
  });

  it('takes the fix from the look round, sanitized again', async () => {
    const fixed = wideSvg.replace('viewBox="0 0 680 250"', 'viewBox="0 0 680 280"');
    const { deps, rendered } = fake({
      drawings: { reason: 'r', drawings: [proposal()] },
      looks: [{ changed: true, note: 'Moved a label.', wide: fixed, narrow: narrowSvg }],
      review: { claims: [supported(1)], language: [] },
    });
    const outcome = await drawPost(deps, input);
    expect(outcome.kept[0]!.look).toBe('fixed: Moved a label.');
    expect(outcome.kept[0]!.wide.svg).toContain('viewBox="0 0 680 280"');
    expect(rendered).toHaveLength(4);
  });

  it('keeps the first drawing when the fix holds a forbidden element', async () => {
    const { deps } = fake({
      drawings: { reason: 'r', drawings: [proposal()] },
      looks: [
        {
          changed: true,
          note: 'n',
          wide: wideSvg.replace('</svg>', '<script>alert(1)</script></svg>'),
          narrow: narrowSvg,
        },
      ],
      review: { claims: [supported(1)], language: [] },
    });
    const outcome = await drawPost(deps, input);
    expect(outcome.kept[0]!.look).toMatch(
      /^its fix was rejected \(.*<script>.*\); kept as first drawn$/
    );
    expect(outcome.kept[0]!.wide.svg).not.toContain('script');
  });

  it('drops a drawing the reviewer finds wrong, with its claim, and keeps the post as it was', async () => {
    const { deps } = fake({
      drawings: { reason: 'r', drawings: [proposal()] },
      review: {
        claims: [
          supported(1),
          {
            ...supported(1),
            claim: '15 zile',
            verdict: 'wrong',
            article: 'art. 39',
            note: 'The law says 15 days before the meeting.',
          },
        ],
        language: [],
      },
    });
    const outcome = await drawPost(deps, input);
    expect(outcome.kept).toEqual([]);
    expect(outcome.body).toBe(body);
    expect(outcome.dropped).toEqual([
      {
        proposed: 1,
        caption: 'De la anunț la certificat (art. 38 și 39 din norme).',
        reason: 'wrong: „15 zile” (art. 39). The law says 15 days before the meeting.',
      },
    ]);
  });

  it('keeps a drawing whose claims are supported or dated and carries dated claims into the report', async () => {
    const { deps } = fake({
      drawings: { reason: 'r', drawings: [proposal()] },
      review: {
        claims: [
          supported(1),
          {
            ...supported(1),
            claim: 'Legea nr. 90/1996',
            verdict: 'dated',
            article: 'art. 38',
            note: 'Check if replaced.',
          },
        ],
        language: [],
      },
    });
    const outcome = await drawPost(deps, input);
    expect(outcome.kept).toHaveLength(1);
    expect(outcome.dropped).toEqual([]);
    const report = drawingsReport(slug, outcome, null);
    expect(report.kept[0]!.dated).toEqual([
      { claim: 'Legea nr. 90/1996', article: 'art. 38', note: 'Check if replaced.' },
    ]);
    expect(drawingsSection(report).join('\n')).toContain(
      'The reviewer found 1 of its 2 claim(s) supported and 1 dated.'
    );
  });

  it('drops a drawing the reviewer listed no claim of', async () => {
    const { deps } = fake({
      drawings: { reason: 'r', drawings: [proposal()] },
      review: { claims: [supported(2)], language: [] },
    });
    const outcome = await drawPost(deps, input);
    expect(outcome.kept).toEqual([]);
    expect(outcome.dropped[0]!.reason).toMatch(/no claim/);
    expect(outcome.replacesDrawings).toBe(false);
  });

  it('drops a drawing whose paragraph is not in the post, before any look', async () => {
    const { deps, calls } = fake({
      drawings: {
        reason: 'r',
        drawings: [proposal({ after: 'Un paragraf care nu există în articol.' })],
      },
    });
    const outcome = await drawPost(deps, input);
    expect(outcome.kept).toEqual([]);
    expect(outcome.dropped[0]!.reason).toBe(
      'the paragraph it follows was not found in the post: „Un paragraf care nu există în articol.”'
    );
    expect(calls.map((call) => call.step)).toEqual(['drawings']);
  });

  it('drops a drawing with a forbidden element and keeps the other', async () => {
    const { deps } = fake({
      drawings: {
        reason: 'r',
        drawings: [
          proposal({
            wide: wideSvg.replace('<defs>', '<image href="https://x.test/a.png"/><defs>'),
          }),
          proposal({ after: 'Cum trimiți dosarul?', caption: 'Al doilea (art. 38).' }),
        ],
      },
      review: { claims: [supported(2)], language: [] },
    });
    const outcome = await drawPost(deps, input);
    expect(outcome.dropped).toEqual([
      expect.objectContaining({
        proposed: 1,
        reason: 'its wide SVG was rejected: it holds a <image> element',
      }),
    ]);
    expect(outcome.kept.map((drawing) => [drawing.n, drawing.proposed])).toEqual([[1, 2]]);
    expect(outcome.replacesDrawings).toBe(true);
    expect(outcome.body.split('\n\n')[2]).toMatch(
      new RegExp(`^!\\[.*\\]\\(../../assets/blog/posts/${slug}-1\\.svg "Al doilea`)
    );
  });

  it('drops text still too small after the look, and a third drawing', async () => {
    const small = wideSvg.replace(
      '<g font-size="14" fill="#65736d"',
      '<g font-size="11" fill="#65736d"'
    );
    const { deps, calls } = fake({
      drawings: {
        reason: 'r',
        drawings: [
          proposal({ wide: small }),
          proposal({ caption: 'B (art. 38).' }),
          proposal({ caption: 'C (art. 38).' }),
        ],
      },
      review: { claims: [supported(2)], language: [] },
    });
    const outcome = await drawPost(deps, input);
    expect(
      outcome.dropped.map((drawing) => [drawing.proposed, drawing.reason.slice(0, 40)])
    ).toEqual([
      [1, 'text is still too small to read: „cel pu'],
      [3, 'a post carries at most 2 drawings'],
    ]);
    expect(calls.find((call) => call.step === 'drawing 1 look')!.user).toContain(
      '- In the wide drawing, „cel puțin 15 zile înainte” is 11 units high; the minimum is 14.'
    );
    expect(outcome.kept.map((drawing) => drawing.caption)).toEqual(['B (art. 38).']);
  });

  it('survives a failed illustrator call and a failed review', async () => {
    const failed = await drawPost(fake({ drawings: new Error('gateway down') }).deps, input);
    expect(failed).toMatchObject({
      kept: [],
      body,
      replacesDrawings: false,
      reason: 'the drawing step failed: gateway down',
    });
    const unreviewed = fake({ drawings: { reason: 'r', drawings: [proposal()] } });
    unreviewed.deps.models.structured = async (request) => {
      if (request.step === 'drawing review') throw new Error('timeout');
      return {
        raw: JSON.stringify(
          request.step === 'drawings' ? { reason: 'r', drawings: [proposal()] } : unchanged
        ),
        usage: { input: 1, output: 1 },
      };
    };
    const outcome = await drawPost(unreviewed.deps, input);
    expect(outcome.kept).toEqual([]);
    expect(outcome.dropped[0]!.reason).toBe('the legal review of the drawings failed: timeout');
    expect(outcome.replacesDrawings).toBe(false);
  });

  it('replaces the drawings a post already has', async () => {
    const drawn = `${body}\n\n${drawingLine(slug, 1, 'Vechi', 'Vechi (art. 1).')}`;
    const { deps, calls } = fake({ drawings: { reason: 'none', drawings: [] } });
    const outcome = await drawPost(deps, { ...input, draft: { ...input.draft, body: drawn } });
    expect(outcome.body).toBe(body);
    expect(outcome.replacesDrawings).toBe(true);
    expect(calls[0]!.user).not.toContain('Vechi');
  });

  it('does not replace drawings when rendering fails', async () => {
    const { deps } = fake({ drawings: { reason: 'r', drawings: [proposal()] } });
    deps.render = async () => {
      throw new Error('librsvg is missing');
    };
    const outcome = await drawPost(deps, input);
    expect(outcome.replacesDrawings).toBe(false);
    expect(outcome.dropped[0]!.reason).toBe(
      'its wide SVG could not be rendered: librsvg is missing'
    );
  });

  it('keeps the first drawing when its fix cannot be rendered', async () => {
    const fixed = wideSvg.replace('viewBox="0 0 680 250"', 'viewBox="0 0 680 280"');
    const { deps } = fake({
      drawings: { reason: 'r', drawings: [proposal()] },
      looks: [{ changed: true, note: 'n', wide: fixed, narrow: narrowSvg }],
      review: { claims: [supported(1)], language: [] },
    });
    const render = deps.render;
    deps.render = async (svg) => {
      if (svg.includes('0 0 680 280')) throw new Error('bad path');
      return render(svg);
    };
    const outcome = await drawPost(deps, input);
    expect(outcome.kept[0]!.look).toBe(
      'its fix could not be drawn (its wide SVG could not be rendered: bad path); kept as first drawn'
    );
    expect(outcome.kept[0]!.wide.svg).toContain('viewBox="0 0 680 250"');
  });

  it('counts the cost of an answer that was paid for and cut off', async () => {
    const { deps } = fake({ drawings: { reason: 'r', drawings: [] } });
    deps.models.structured = async () => {
      throw new PaidAnswerError('drawings: the answer stopped early (max_tokens).', {
        input: 10_000,
        output: 48_000,
      });
    };
    const outcome = await drawPost(deps, input);
    expect(outcome.replacesDrawings).toBe(false);
    expect(outcome.steps).toEqual([
      expect.objectContaining({
        step: 'drawings',
        cost: 0.5,
        usage: { input: 10_000, output: 48_000 },
      }),
    ]);
  });

  it('drops a drawing whose paragraph sits inside a list or code block', async () => {
    const listed = `${body}\n\n- Primul punct al listei de acte.\n\n\`\`\`\nprimul\n\nCod scris aici, pe un rând lung.\n\n\`\`\``;
    const { deps } = fake({
      drawings: {
        reason: 'r',
        drawings: [
          proposal({ after: '- Primul punct al listei de acte.' }),
          proposal({ after: 'Cod scris aici, pe un rând lung.' }),
        ],
      },
    });
    const outcome = await drawPost(deps, { ...input, draft: { ...input.draft, body: listed } });
    expect(outcome.dropped.map((drawing) => drawing.reason)).toEqual([
      'the paragraph it follows is inside a list, quote, table or code block',
      'the paragraph it follows is inside a list, quote, table or code block',
    ]);
  });
});

describe('drawingLine', () => {
  it('escapes what would end the alt text or the title', () => {
    expect(drawingLine('a', 2, 'Pașii [1] și "2" (art. 3)', 'Spune "da" (art. 38) \\ gata')).toBe(
      '![Pașii \\[1\\] și \\"2\\" \\(art. 3\\)](../../assets/blog/posts/a-2.svg "Spune \\"da\\" \\(art. 38\\) \\\\ gata")'
    );
  });

  it("keeps its words through Prettier's layout, and is still found there", async () => {
    const line = drawingLine(
      slug,
      1,
      'Axă [a] timpului "x"',
      'De la „anunț” la certificat "x" (art. 38).'
    );
    const target = fileURLToPath(
      new URL(`../../../apps/marketing/src/content/blog/${slug}.md`, import.meta.url)
    );
    const post = `---\ntitle: T\n---\n\nUn paragraf.\n\n${line}\n\nAltul.\n`;
    const formatted = await formatPost(post, target);
    expect(formatted).toContain(
      `![Axă \\[a\\] timpului \\"x\\"](../../assets/blog/posts/${slug}-1.svg 'De la „anunț” la certificat "x" (art. 38).')`
    );
    expect(await formatPost(formatted, target)).toBe(formatted);
    expect(withoutDrawings(bodyOf(formatted), slug)).toBe('Un paragraf.\n\nAltul.');
  });
});

describe('withoutDrawings', () => {
  it("removes only the slug's own drawing lines", () => {
    const other = drawingLine('alt-articol', 1, 'A', 'B');
    const text = `A.\n\n${drawingLine(slug, 1, 'x', 'y')}\n\n${other}\n\n${drawingLine(slug, 2, 'x', 'y')}`;
    expect(withoutDrawings(text, slug)).toBe(`A.\n\n${other}`);
  });
});

describe('findAnchor', () => {
  const blocks = body.split('\n\n');

  it('finds a heading without its signs, a paragraph cut short, and nothing ambiguous', () => {
    expect(findAnchor(blocks, 'Cum trimiți dosarul?')).toBe(1);
    expect(findAnchor(blocks, '## Cum trimiți dosarul?')).toBe(1);
    expect(findAnchor(blocks, 'Trimite dosarul prin poștă, cu confirmare…')).toBe(2);
    expect(findAnchor(blocks, 'Trimite')).toBeNull();
    expect(
      findAnchor(
        ['Același început de paragraf, unu.', 'Același început de paragraf, doi.'],
        'Același început de paragraf'
      )
    ).toBeNull();
  });
});

describe('the pull request', () => {
  it('lists each drawing with its preview, and the dropped ones with why', async () => {
    const { deps } = fake({
      drawings: {
        reason: 'Deadlines in order.',
        drawings: [
          proposal(),
          proposal({ after: 'Nicăieri în articolul acesta, deloc.', caption: 'Lipsă (art. 1).' }),
        ],
      },
      review: {
        claims: [supported(1)],
        language: [{ drawing: 1, text: 'confimare', problem: 'typo', suggestion: 'confirmare' }],
      },
    });
    const outcome = await drawPost(deps, input);
    const section = drawingsSection(
      drawingsReport(
        slug,
        outcome,
        (file) => `https://raw.githubusercontent.com/o/r/refs/heads/blog/${slug}/${file}`
      )
    ).join('\n');
    expect(section).toContain(
      '## Desene\n\nDeadlines in order.\n\n### 1. De la anunț la certificat (art. 38 și 39 din norme).'
    );
    expect(section).toContain(
      `![Axă a timpului: dosarul se trimite cu cel puțin 10 zile înainte.](https://raw.githubusercontent.com/o/r/refs/heads/blog/${slug}/${slug}-1.svg)`
    );
    expect(section).toContain(`Narrow: ![`);
    expect(section).toContain(`${slug}-1-narrow.svg)`);
    expect(section).toContain('The reviewer found its 1 claim(s) supported.');
    expect(section).toContain('- „confimare”: typo → „confirmare”');
    expect(section).toContain(
      'Dropped:\n\n- Drawing 2, „Lipsă (art. 1).”: the paragraph it follows was not found'
    );
  });

  it('says why there is no drawing', () => {
    expect(drawingsSection({ reason: 'A list says it.', kept: [], dropped: [] })).toEqual([
      '## Desene',
      '',
      'No drawing: A list says it.',
      '',
    ]);
  });
});
