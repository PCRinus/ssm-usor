import { describe, expect, it } from 'vitest';

import { parseArticle } from './lib/articles';
import { brokenLinks, idsInHtml, leakedMetadata, missingAnchors } from './lib/build';

describe('missingAnchors', () => {
  const topics = { 'a.b': { path: '/a/', anchor: 'deschide-ajutorul-din-aplicație' } };

  it('accepts a page that has the anchor', () => {
    expect(
      missingAnchors(topics, () => '<h2 id="deschide-ajutorul-din-aplica&#x21b;ie">Titlu</h2>')
    ).toEqual([]);
  });

  it('names a topic whose page or anchor is missing', () => {
    expect(missingAnchors(topics, () => '<h2 id="altceva">Titlu</h2>')).toEqual([
      'Topic "a.b": the page /a/ has no heading with the id "deschide-ajutorul-din-aplicație".',
    ]);
    expect(missingAnchors(topics, () => undefined)).toEqual([
      'Topic "a.b": the built site has no page at /a/.',
    ]);
  });
});

describe('idsInHtml', () => {
  it('reads every id attribute', () => {
    expect(idsInHtml('<div id="_top"><h2 id="cnp-ul">CNP-ul</h2></div>')).toEqual(
      new Set(['_top', 'cnp-ul'])
    );
  });
});

describe('leakedMetadata', () => {
  const page = parseArticle(
    'a/b.md',
    '---\ntitle: T\ntopics:\n  - id: angajati.cnp\n    heading: CNP\nsources:\n  - packages/contracts/src/employees.ts\n---\n\n## CNP\n'
  );

  it('accepts a site that shows the heading but not the front matter', () => {
    expect(
      leakedMetadata([page], [{ name: 'a/index.html', text: '<h2 id="cnp">CNP</h2>' }])
    ).toEqual([]);
  });

  it('names a built file that shows a topic id or a source', () => {
    expect(
      leakedMetadata(
        [page],
        [
          { name: 'a/index.html', text: '<meta content="angajati.cnp">' },
          { name: 'pagefind/fragment/ro.pf_fragment', text: 'packages/contracts/src/employees.ts' },
        ]
      )
    ).toEqual([
      'a/index.html shows "angajati.cnp" from the front matter of a/b.md.',
      'pagefind/fragment/ro.pf_fragment shows "packages/contracts/src/employees.ts" from the front matter of a/b.md.',
    ]);
  });
});

describe('brokenLinks', () => {
  const target = '<h2 id="când-lipsește">Când lipsește</h2>';
  const noFile = () => false;

  it('accepts links to pages, to headings, to the page itself and to other sites', () => {
    const page =
      '<h2 id="sus">Sus</h2><a href="#sus">a</a><a class="b" href="/b/">b</a>' +
      '<a href="/b/#c%C3%A2nd-lipse%C8%99te">c</a><a href="https://ssmusor.ro/x/">d</a><a href="mailto:a@b.ro">e</a>';
    expect(
      brokenLinks(
        new Map([
          ['/a/', page],
          ['/b/', target],
        ]),
        noFile
      )
    ).toEqual([]);
  });

  it('names a link to a missing page or heading', () => {
    const page = '<a href="/c/">c</a><a href="/b/#filtrele">f</a>';
    expect(
      brokenLinks(
        new Map([
          ['/a/', page],
          ['/b/', target],
        ]),
        noFile
      )
    ).toEqual([
      '/a/ links to /c/, which is not a page or a file.',
      '/a/ links to /b/#filtrele, which has no such heading.',
    ]);
  });

  it('accepts a link to a file that is not a page', () => {
    const pages = new Map([['/a/', '<a href="/model.pdf">m</a><a href="/lipsa.pdf">l</a>']]);
    expect(brokenLinks(pages, (path) => path === '/model.pdf')).toEqual([
      '/a/ links to /lipsa.pdf, which is not a page or a file.',
    ]);
  });
});
