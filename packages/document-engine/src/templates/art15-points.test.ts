import { art15PointsByDocumentType } from '@ssm-usor/contracts';
import { describe, expect, it } from 'vitest';

import { entries, setEntries } from './read';

describe('the points of art. 15 (1) the semi-annual report counts a document as', () => {
  it('name document types the engine has', () => {
    const typeKeys = new Set(entries.map((entry) => entry.typeKey));
    for (const typeKey of Object.keys(art15PointsByDocumentType)) {
      expect(typeKeys).toContain(typeKey);
    }
  });

  it('decide every document of the occupational safety set, covers aside', () => {
    const documents = setEntries('ssm')
      .filter((entry) => !entry.number?.endsWith('.0'))
      .map((entry) => entry.typeKey);
    expect(Object.keys(art15PointsByDocumentType).sort()).toEqual(documents.sort());
  });
});
