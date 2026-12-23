import { describe, expect, it } from 'vitest';

import { pageDateProblems, pageFingerprint, refreshPageDates, sitemapPages } from './pageDates';

const main = '<h1>Radar</h1><p>Firme noi</p><a href="https://app.ssmusor.ro/radar">Deschide</a>';
const page = ({
  title = 'Radar | SSM Ușor',
  data = '{"@type":"WebPage","url":"https://ssmusor.ro/radar/"}',
  header = 'Meniu',
  body = main,
} = {}) =>
  `<html><head><meta name="description" content="Firme noi"><title>${title}</title>` +
  `<script type="application/ld+json">${data}</script></head>` +
  `<body><header>${header}</header><main>${body}</main><footer>v1</footer></body></html>`;

describe('page fingerprint', () => {
  const fingerprint = pageFingerprint(page());

  it.each([
    ['the header', page({ header: 'Alt meniu' })],
    ['the hosts of an environment', page().replaceAll('ssmusor.ro', 'non-prod.ssmusor.ro')],
    ['a local host', page().replace('https://app.ssmusor.ro', 'http://localhost:5173')],
    ['classes and spacing', page({ body: main.replace('<p>', '\n  <p class="x">') })],
    ['the structured data', page({ data: '{"@type":"FAQPage"}' })],
    ['scripts', page({ body: `${main}<script type="module" src="/_astro/a.B1.js"></script>` })],
    ['a loopback host', page().replace('https://app.ssmusor.ro', 'http://127.0.0.1:5173')],
    ['a style block', page({ body: `<style>h1{color:red}</style>${main}` })],
    ['the attributes of the head', page().replace('<meta name', '<meta data-x name')],
    [
      'the waitlist form',
      page({
        body: `${main}<form id="a" class="waitlist dark"><p>Da <a href="/termeni/">Termeni</a></p></form>`,
      }),
    ],
    [
      'the mail link in its place',
      page({ body: `${main}<p class="waitlist-fallback"><a href="mailto:x">Scrie</a></p>` }),
    ],
    [
      'the list of blog posts',
      page({
        body: `${main}<section class="blog-guides wrap" data-astro-cid-a><h2>De citit</h2><a href="/blog/a/"><h3>A</h3></a></section>`,
      }),
    ],
  ])('stays the same when only %s differs', (_, html) => {
    expect(pageFingerprint(html)).toBe(fingerprint);
  });

  it.each([
    ['the title', page({ title: 'Firme noi | SSM Ușor' })],
    ['the description', page().replace('content="Firme noi"', 'content="Alte firme"')],
    ['the text', page({ body: main.replace('Firme noi', 'Firme vechi') })],
    ['where a link leads', page({ body: main.replace('/radar', '/oferte') })],
    ['another form', page({ body: `${main}<form class="calculator">Lucrători</form>` })],
    ['the text of a picture', page({ body: `${main}<img src="/a.webp" alt="Harta">` })],
  ])('changes with %s', (_, html) => {
    expect(pageFingerprint(html)).not.toBe(fingerprint);
  });
});

describe('page dates', () => {
  const saved = {
    '/': { updated: '2026-12-01', content: 'a' },
    '/preturi/': { updated: '2026-12-02', content: 'b' },
    '/veche/': { updated: '2026-12-03', content: 'c' },
  };
  const built = new Map([
    ['/preturi/', 'b2'],
    ['/noua/', 'd'],
    ['/', 'a'],
  ]);

  it('names each page whose date is missing, late or left over', () => {
    expect(pageDateProblems(saved, built)).toEqual([
      '/preturi/ changed after its date',
      '/noua/ has no date',
      '/veche/ has a date and is not in the sitemap',
    ]);
  });

  it('dates only the pages that changed', () => {
    const refreshed = refreshPageDates(saved, built, '2026-12-21');
    expect(Object.entries(refreshed)).toEqual([
      ['/', { updated: '2026-12-01', content: 'a' }],
      ['/noua/', { updated: '2026-12-21', content: 'd' }],
      ['/preturi/', { updated: '2026-12-21', content: 'b2' }],
    ]);
    expect(pageDateProblems(refreshed, built)).toEqual([]);
  });
});

it('reads the pages of a sitemap with their dates', () => {
  expect(
    sitemapPages(
      '<urlset><url><loc>https://ssmusor.ro/</loc><lastmod>2026-12-01T00:00:00.000Z</lastmod></url>' +
        '<url><loc>https://ssmusor.ro/preturi/</loc></url></urlset>'
    )
  ).toEqual([{ path: '/', lastmod: '2026-12-01T00:00:00.000Z' }, { path: '/preturi/' }]);
});
