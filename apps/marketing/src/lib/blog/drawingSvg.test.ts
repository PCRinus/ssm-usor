import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { cleanDrawing } from './drawingSvg';

const fixture = (name: string) =>
  readFileSync(new URL(`./fixtures/assets/blog/posts/${name}`, import.meta.url), 'utf8');

const svg = (body: string, attributes = '') =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 680 200"${attributes}>${body}</svg>`;

describe('cleanDrawing', () => {
  it('keeps a plain drawing, without its size, title or the attributes the page sets itself', () => {
    const { svg: clean, viewBox } = cleanDrawing(fixture('proba-1.svg'), 'proba-1');
    expect(viewBox).toBe('0 0 680 232');
    expect(clean).toMatch(/^<svg viewBox="0 0 680 232" font-family="Inter, sans-serif">/);
    expect(clean).not.toMatch(/<title|width="680"|height="232"|xmlns|role=|aria-label/);
    expect(clean).toContain('<text x="430" y="166">Întrunirea</text>');
    expect(clean).toContain('<path d="M2 1.5 L9.5 6 L2 10.5" fill="none"');
  });

  it('prefixes ids and the references to them, so two drawings in one page never share one', () => {
    const { svg: clean } = cleanDrawing(fixture('proba-1-narrow.svg'), 'proba-1--n');
    expect(clean).toContain('<marker id="proba-1--n-arrow"');
    expect(clean).toContain('marker-end="url(#proba-1--n-arrow)"');

    const used = cleanDrawing(
      svg('<defs><path id="p" d="M0 0h1"/></defs><use xlink:href="#p"/><use href="#p"/>'),
      'x'
    ).svg;
    expect(used.match(/href="#x-p"/g)).toHaveLength(2);
  });

  it('escapes the text it writes back', () => {
    const clean = cleanDrawing(
      svg('<text x="1" y="1" fill="#000">&lt;script&gt;alert(1)&lt;/script&gt; &amp; „ok”</text>'),
      'x'
    ).svg;
    expect(clean).toContain('&lt;script&gt;alert(1)&lt;/script&gt; &amp; „ok”');
    expect(clean).not.toContain('<script');
  });

  it.each([
    ['a script', svg('<script>alert(1)</script>'), /<script>/],
    ['a namespaced script', svg('<svg:script>alert(1)</svg:script>'), /<svg:script>/],
    ['foreign content', svg('<foreignObject><div/></foreignObject>'), /<foreignObject>/],
    ['an image', svg('<image href="https://x.ro/a.png"/>'), /<image>/],
    ['a link', svg('<a href="https://x.ro"><text>x</text></a>'), /<a>/],
    ['a style element', svg('<style>text{fill:red}</style>'), /<style>/],
    ['an animation', svg('<rect><animate attributeName="x"/></rect>'), /<animate>/],
    ['a set', svg('<set attributeName="x" to="1"/>'), /<set>/],
    ['an event handler', svg('<rect onclick="alert(1)"/>'), /event handler, onclick/],
    ['an upper-case event handler', svg('', ' ONLOAD="alert(1)"'), /event handler, ONLOAD/],
    ['an external use', svg('<use href="https://x.ro/s.svg#a"/>'), /not a reference inside/],
    ['an external xlink use', svg('<use xlink:href="s.svg#a"/>'), /not a reference inside/],
    ['a javascript use', svg('<use href="javascript:alert(1)"/>'), /not a reference inside/],
    ['a href on a shape', svg('<rect href="#a"/>'), /<rect> may not carry href/],
    ['an external fill', svg('<rect fill="url(https://x.ro/a.svg#g)"/>'), /points outside/],
    ['a spaced, quoted url', svg(`<rect fill="URL( 'http://x.ro')"/>`), /points outside/],
    ['a style attribute', svg('<rect style="display:block"/>'), /does not need, style/],
    [
      'an escape in a value',
      svg('<text font-family="u\\72l(x)">x</text>'),
      /other than a drawing value/,
    ],
    ['an import in a value', svg(`<rect fill="@import 'x'"/>`), /other than a drawing value/],
    ['an unknown attribute', svg('<rect data-x="1"/>'), /does not need, data-x/],
    ['a nested namespace', svg('<g xmlns:x="urn:x"/>'), /does not need, xmlns:x|declares/],
    [
      'a use of an id it does not define',
      svg('<use href="#site-header"/>'),
      /"#site-header", which it does not define/,
    ],
    [
      'a spaced url to an id it does not define',
      svg('<rect fill="url( #a )"/>'),
      /"#a", which it does not define/,
    ],
    [
      'a gradient inheriting from an id it does not define',
      svg('<linearGradient id="g" href="#base"/>'),
      /"#base"/,
    ],
    ['an id used twice', svg('<g id="a"/><rect id="a"/>'), /uses the id "a" twice/],
    ['a nested svg', svg('<svg viewBox="0 0 1 1"/>'), /nests an <svg>/],
    ['a CDATA section', svg('<text><![CDATA[x]]></text>'), /CDATA/],
    ['a processing instruction', svg('<?xml-stylesheet href="x.css"?>'), /processing instruction/],
    ['a document type', `<!DOCTYPE svg [<!ENTITY x "y">]>${svg('')}`, /document type/],
    ['a root that is not svg', '<g/>', /root is <g>/],
    ['two roots', `${svg('')}<svg viewBox="0 0 1 1"/>`, /more than one root/],
    ['no viewBox', '<svg xmlns="http://www.w3.org/2000/svg"/>', /no viewBox/],
    ['malformed XML', svg('<rect>'), /not well-formed/],
    ['a repeated attribute', svg('<rect x="1" x="2"/>'), /not well-formed/],
  ])('rejects %s', (_, source, reason) => {
    expect(() => cleanDrawing(source, 'x')).toThrow(reason);
  });

  it('keeps a quote that would close an attribute inside the value', () => {
    const clean = cleanDrawing(svg('<text font-family="A&quot;&gt;B">x</text>'), 'x').svg;
    expect(clean).toContain('font-family="A&quot;&gt;B"');
  });
});
