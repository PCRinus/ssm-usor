import { describe, expect, it } from 'vitest';

import { checkMetaDescription } from './metaDescription';

describe('meta description length', () => {
  it.each([25, 160])('accepts %i characters', (length) => {
    expect(() => checkMetaDescription('ș'.repeat(length), '/preturi/')).not.toThrow();
  });

  it.each([0, 24, 161])('refuses %i characters and names the page', (length) => {
    expect(() => checkMetaDescription('ș'.repeat(length), '/preturi/')).toThrow(
      `/preturi/ has ${length} characters`
    );
  });
});
