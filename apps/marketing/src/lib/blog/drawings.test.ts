import { readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { createSatteriMarkdownProcessor } from '@astrojs/markdown-satteri';
import { describe, expect, it } from 'vitest';

import { drawingName, drawingsPlugin, postDrawings, withDrawings } from './drawings';

const postURL = new URL('./fixtures/content/blog/proba.md', import.meta.url);
const postFile = fileURLToPath(postURL);

async function render(markdown: string, plugins = [drawingsPlugin]) {
  const processor = await createSatteriMarkdownProcessor({
    mdastPlugins: plugins,
    syntaxHighlight: false,
  });
  return processor.render(markdown, { fileURL: postURL, frontmatter: {} });
}

describe('drawingName', () => {
  it('knows a drawing by its folder and by the post it belongs to', () => {
    expect(drawingName('proba', '../../assets/blog/posts/proba-1.svg')).toBe('proba-1');
    expect(drawingName('proba', '../../assets/blog/posts/proba-1-narrow.svg')).toBeNull();
    expect(drawingName('proba', '../../assets/blog/posts/alta-1.svg')).toBeNull();
    expect(drawingName('proba', '../../assets/blog/posts/proba.jpg')).toBeNull();
    expect(drawingName('proba', './proba-1.svg')).toBeNull();
  });
});

describe('drawingsPlugin', () => {
  it('places a drawing with a narrow version in a frame, both inlined and named once', async () => {
    const { code } = await render(readFileSync(postFile, 'utf8'));
    const figure = /<figure class="drawing">.*?<\/figure>/s.exec(code)?.[0] ?? '';
    expect(figure).toContain(
      '<div class="drawing-art" role="img" aria-label="Axa de la anunțul comisiei la certificat, cu termenele dintre pași">'
    );
    expect(figure).toMatch(/<svg class="drawing-wide" aria-hidden="true" viewBox="0 0 680 232"/);
    expect(figure).toMatch(/<svg class="drawing-narrow" aria-hidden="true" viewBox="0 0 360 404"/);
    expect(figure).toContain('id="proba-1--w-arrow"');
    expect(figure).toContain('marker-end="url(#proba-1--w-arrow)"');
    expect(figure).toContain('id="proba-1--n-arrow"');
    expect(figure).toContain('marker-end="url(#proba-1--n-arrow)"');
    expect(figure).toContain(
      '<figcaption>De la anunțul comisiei la certificat, după art. 38 și 39 din norme.</figcaption>'
    );
    expect(code).not.toMatch(/<p>\s*<figure/);
  });

  it('uses the wide drawing everywhere when there is no narrow one, and adds no empty caption', async () => {
    const { code } = await render(readFileSync(postFile, 'utf8'));
    const second = [...code.matchAll(/<figure class="drawing">.*?<\/figure>/gs)][1]?.[0] ?? '';
    expect(second).toMatch(/<svg class="drawing-only" aria-hidden="true" viewBox="0 0 680 220"/);
    expect(second).toContain('fill="url(#proba-2--w-soft)"');
    expect(second).not.toContain('figcaption');
  });

  it('leaves a photo and a drawing inside a sentence to Astro, as images', async () => {
    const { code, metadata } = await render(readFileSync(postFile, 'utf8'));
    expect(code.match(/<figure/g)).toHaveLength(2);
    expect(metadata.localImagePaths).toEqual([
      '../../assets/blog/posts/proba.jpg',
      '../../assets/blog/posts/proba-2.svg',
    ]);
  });

  it('leaves a post without drawings as the plain processor renders it', async () => {
    const markdown = 'Un paragraf cu **text**.\n\n![Un birou](../../assets/blog/posts/proba.jpg)\n';
    expect((await render(markdown)).code).toBe((await render(markdown, [])).code);
  });

  it('stops the build on a drawing without alt text, naming the post and the file', async () => {
    await expect(render('![](../../assets/blog/posts/proba-2.svg "Legenda")\n')).rejects.toThrow(
      'Blog post "proba": drawing proba-2.svg: the drawing has no alt text'
    );
  });

  it('stops the build on a missing drawing, naming the post and the file', async () => {
    await expect(render('![Ceva](../../assets/blog/posts/proba-3.svg)\n')).rejects.toThrow(
      'Blog post "proba": drawing proba-3.svg: the file does not exist'
    );
  });
});

describe('postDrawings', () => {
  it('reads every drawing a post shows, with or without a narrow version, and not an image inside a sentence', () => {
    const drawings = postDrawings(postFile, 'proba', readFileSync(postFile, 'utf8'));
    expect(drawings.map(({ name, narrow }) => [name, Boolean(narrow)])).toEqual([
      ['proba-1', true],
      ['proba-2', false],
    ]);
  });

  it('reads the caption in either kind of quotes', () => {
    const captions = (markdown: string) =>
      postDrawings(postFile, 'proba', markdown).map(({ caption }) => caption);
    expect(captions(readFileSync(postFile, 'utf8'))[0]).toBe(
      'De la anunțul comisiei la certificat, după art. 38 și 39 din norme.'
    );
    expect(captions('![Axa](../../assets/blog/posts/proba-1.svg "Termenele")')).toEqual([
      'Termenele',
    ]);
  });

  it('finds a drawing whatever the Markdown escapes or title form, as the page renders it', () => {
    const markdown = [
      '![Axa \\[2026\\]](../../assets/blog/posts/proba-1.svg "Art. \\"38\\" și \'39\'")',
      "![Axa](../../assets/blog/posts/proba-2.svg (Art. „38” și 'mai departe'))",
    ].join('\n\n');
    expect(
      postDrawings(postFile, 'proba', markdown).map(({ name, alt, caption }) => [
        name,
        alt,
        caption,
      ])
    ).toEqual([
      ['proba-1', 'Axa [2026]', 'Art. "38" și \'39\''],
      ['proba-2', 'Axa', "Art. „38” și 'mai departe'"],
    ]);
    expect(withDrawings(dirname(postFile), markdown)).toContain('viewBox="0 0 680 220"');
  });
});

describe('withDrawings', () => {
  it('adds the drawings a post names, the phone version too, to what its digest is made of', () => {
    const markdown = "![Axa](../../assets/blog/posts/proba-1.svg 'Termenele')\n";
    const digested = withDrawings(dirname(postFile), markdown);
    expect(digested.startsWith(markdown)).toBe(true);
    expect(digested).toContain('viewBox="0 0 680 232"');
    expect(digested).toContain('viewBox="0 0 360 404"');
  });

  it('leaves a post without drawings as it is', () => {
    expect(withDrawings(dirname(postFile), 'Text.\n')).toBe('Text.\n');
  });
});
