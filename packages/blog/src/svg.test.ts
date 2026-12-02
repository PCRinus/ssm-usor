import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { maxSvgBytes, sanitizeSvg, SvgRejected } from './svg';

const fixture = (name: string) =>
  readFileSync(new URL(`../fixtures/drawings/${name}`, import.meta.url), 'utf8');

const wide = (inner: string, viewBox = '0 0 680 200') =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}">${inner}</svg>`;

describe('sanitizeSvg', () => {
  it('keeps an allowed drawing, its words in order, with ids made its own', () => {
    const result = sanitizeSvg(fixture('timeline-wide.svg'), {
      variant: 'wide',
      idPrefix: 'p-1-wide',
    });
    expect(result.svg).toMatch(
      /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 680 250" font-family="inherit">/
    );
    expect(result.svg).toContain('<marker id="p-1-wide-arrow"');
    expect(result.svg).toContain('marker-end="url(#p-1-wide-arrow)"');
    expect(result.height).toBe(250);
    expect(result.texts).toEqual([
      'cel puțin 15 zile înainte',
      'cel puțin 10 zile înainte',
      'în 10 zile de la întrunire',
      'Anunțul',
      'comisiei',
      'Trimiți dosarul',
      'prin poștă, cu confirmare',
      'Întrunirea',
      'comisiei',
      'Certificatul',
      'îți este trimis prin poștă',
    ]);
    expect(result.smallText).toEqual([]);
    expect(result.dropped).toEqual([]);
  });

  it('is stable: what it returns passes again unchanged but for the id prefix', () => {
    const once = sanitizeSvg(fixture('timeline-wide.svg'), { variant: 'wide', idPrefix: 'a' });
    const twice = sanitizeSvg(once.svg, { variant: 'wide', idPrefix: 'b' });
    expect(twice.svg).toBe(once.svg.replace(/a-arrow/g, 'b-a-arrow'));
  });

  it('drops titles, styles, classes, fonts and the root size, and keeps local uses', () => {
    const result = sanitizeSvg(fixture('timeline-narrow.svg'), {
      variant: 'narrow',
      idPrefix: 'n',
    });
    expect(result.svg).not.toMatch(/<title|style=|class=|Georgia|serif|width="360"|xlink/);
    expect(result.svg).toContain('<use href="#n-dot" x="40" y="50"/>');
    expect(result.svg).toContain('<use href="#n-dot" x="40" y="160"/>');
    expect(result.svg).toContain('cel puțin 10 zile &amp; înainte');
    expect(result.texts).toEqual(['Anunțul', 'Trimiți dosarul', 'cel puțin 10 zile & înainte']);
    expect(result.dropped.sort()).toEqual([
      '<title>',
      'the class attribute',
      'the style attribute',
    ]);
  });

  it('reports text under the minimum size, inherited sizes included', () => {
    const result = sanitizeSvg(
      wide('<g font-size="12"><text x="1" y="1">mic</text><text font-size="14">bun</text></g>'),
      { variant: 'wide', idPrefix: 'x' }
    );
    expect(result.smallText).toEqual([{ text: 'mic', size: 12 }]);
    expect(
      sanitizeSvg(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 100"><text font-size="13">ok</text></svg>',
        { variant: 'narrow', idPrefix: 'x' }
      ).smallText
    ).toEqual([]);
  });

  it.each([
    ['a script', wide('<script>alert(1)</script>'), /<script>/],
    ['a foreignObject', wide('<foreignObject><div/></foreignObject>'), /<foreignObject>/],
    ['an image', wide('<image href="https://x.test/a.png"/>'), /<image>/],
    ['a link', wide('<a href="https://x.test"><text>x</text></a>'), /<a>/],
    ['a style element', wide('<style>text{fill:red}</style>'), /<style>/],
    ['a filter', wide('<filter id="f"/>'), /<filter>/],
    ['a namespaced element', wide('<svg:rect/>'), /<svg:rect>/],
    ['an event handler', wide('<rect onclick="alert(1)"/>'), /onclick/],
    ['an uppercase handler', wide('<rect ONLOAD="x"/>'), /ONLOAD/],
    ['a use of another file', wide('<use href="other.svg#a"/>'), /links to/],
    ['a javascript href', wide('<use href="javascript:alert(1)"/>'), /links to/],
    ['an href outside a use', wide('<linearGradient id="g" href="#h"/>'), /links to/],
    ['a remote url()', wide('<rect fill="url(https://x.test/#a)"/>'), /points outside/],
    [
      'a second url() that is remote',
      wide('<rect fill="url(#a) url(http://x)"/>'),
      /points outside/,
    ],
    ['a remote url( with a space', wide('<rect fill="url (https://x.test/a)"/>'), /points outside/],
    [
      'a script in a value',
      wide('<rect fill="javascript:alert(1)"/>'),
      /more than a drawing value/,
    ],
    ['a data value', wide('<rect transform="data:x"/>'), /more than a drawing value/],
    ['a nested svg', wide('<svg viewBox="0 0 10 10"/>'), /nests an <svg>/],
    ['a use of an id it lacks', wide('<use href="#nav"/>'), /refers to #nav/],
    [
      'a url() of an id it lacks',
      wide('<rect fill="url( #page-gradient )"/>'),
      /refers to #page-gradient/,
    ],
    ['an id defined twice', wide('<g id="a"/><rect id="a"/>'), /id „a” twice/],
    ['a DOCTYPE', `<!DOCTYPE svg>${wide('')}`, /DOCTYPE/],
    ['an unknown entity', wide('<text>&nbsp;</text>'), /well-formed/],
    ['a processing instruction', `${wide('<?php echo 1 ?>')}`, /processing instruction/],
    ['broken XML', '<svg viewBox="0 0 680 10"><g></svg>', /well-formed/],
    ['another root', '<g viewBox="0 0 680 10"/>', /root is <g>/],
    ['a viewBox of another width', wide('', '0 0 700 200'), /0 0 680/],
    ['a viewBox that does not start at 0', wide('', '10 0 680 200'), /0 0 680/],
    ['no viewBox', '<svg xmlns="http://www.w3.org/2000/svg"/>', /viewBox/],
    ['a height over the limit', wide('', '0 0 680 5000'), /height 5000/],
    ['a rect inside text', wide('<text>a<rect/></text>'), /<text> holds a <rect>/],
  ])('rejects %s', (_, svg, reason) => {
    expect(() => sanitizeSvg(svg, { variant: 'wide', idPrefix: 'x' })).toThrow(SvgRejected);
    expect(() => sanitizeSvg(svg, { variant: 'wide', idPrefix: 'x' })).toThrow(reason);
  });

  it('writes one href for a use that carries both forms', () => {
    const result = sanitizeSvg(
      wide('<defs><circle id="d" r="2"/></defs><use href="#d" xlink:href="#d"/>').replace(
        '<svg ',
        '<svg xmlns:xlink="http://www.w3.org/1999/xlink" '
      ),
      { variant: 'wide', idPrefix: 'x' }
    );
    expect(result.svg).toContain('<use href="#x-d"/>');
  });

  it('takes a url() with spaces around a local id', () => {
    const result = sanitizeSvg(
      wide('<defs><linearGradient id="g"/></defs><rect fill="url( #g )"/>'),
      { variant: 'wide', idPrefix: 'x' }
    );
    expect(result.svg).toContain('fill="url(#x-g)"');
  });

  it('counts an explicit font size of 0 as too small', () => {
    expect(
      sanitizeSvg(wide('<text font-size="0">ascuns</text>'), { variant: 'wide', idPrefix: 'x' })
        .smallText
    ).toEqual([{ text: 'ascuns', size: 0 }]);
  });

  it('rejects an SVG over the size cap', () => {
    const big = wide(`<path d="M0 0 ${'L1 1 '.repeat(maxSvgBytes / 5)}"/>`);
    expect(() => sanitizeSvg(big, { variant: 'wide', idPrefix: 'x' })).toThrow(/larger than 60 KB/);
  });

  it('holds the narrow drawing to 360 units', () => {
    expect(() =>
      sanitizeSvg(fixture('timeline-wide.svg'), { variant: 'narrow', idPrefix: 'x' })
    ).toThrow(/0 0 360/);
  });
});
