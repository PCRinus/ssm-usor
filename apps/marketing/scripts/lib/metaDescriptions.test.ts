import { describe, expect, it } from 'vitest';

import { metaDescriptionProblem } from './metaDescriptions';

const description = (content: string) => `<meta name="description" content="${content}">`;
const page = (...tags: string[]) =>
  `<html><head><meta charset="UTF-8">${tags.join('')}<meta property="og:description" content="x"></head></html>`;

describe('meta description of a built page', () => {
  it.each([25, 160])('accepts %i characters', (length) => {
    expect(metaDescriptionProblem(page(description('ș'.repeat(length))))).toBeUndefined();
  });

  it.each([0, 24, 161])('refuses %i characters', (length) => {
    expect(metaDescriptionProblem(page(description('ș'.repeat(length))))).toContain(
      `of ${length} characters`
    );
  });

  it('counts an escaped character once', () => {
    expect(
      metaDescriptionProblem(page(description(`${'a'.repeat(157)}&#34;&amp;&#x27;`)))
    ).toBeUndefined();
  });

  it('refuses a missing or repeated description', () => {
    expect(metaDescriptionProblem(page())).toBe('has no meta description');
    const valid = description('a'.repeat(100));
    expect(metaDescriptionProblem(page(valid, valid))).toBe('has more than one meta description');
  });

  it('leaves out a page closed to search engines', () => {
    expect(
      metaDescriptionProblem(page('<meta name="robots" content="noindex, nofollow">'))
    ).toBeUndefined();
  });
});
