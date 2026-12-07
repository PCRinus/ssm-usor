import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { countyCodes } from './counties';
import { itmDirectory, itmDirectoryCheckedOn } from './itm-directory';

const webUrl = z.url({ protocol: /^https?$/ });

describe('ITM directory', () => {
  it('covers exactly the 42 Romanian county codes', () => {
    const codes = Object.keys(itmDirectory);
    expect(codes).toHaveLength(42);
    expect(codes.sort()).toEqual([...countyCodes].sort());
    expect(z.iso.date().safeParse(itmDirectoryCheckedOn).success).toBe(true);
  });

  it.each(countyCodes)('records well-formed links and email addresses for %s', (code) => {
    const { website, eventFormUrl, registryEmail, eventEmail } = itmDirectory[code];
    expect(webUrl.safeParse(website.value).success).toBe(true);
    if (eventFormUrl) expect(webUrl.safeParse(eventFormUrl.value).success).toBe(true);
    for (const email of [registryEmail, eventEmail]) {
      if (email) expect(z.email().safeParse(email.value).success).toBe(true);
    }

    for (const field of Object.values(itmDirectory[code])) {
      if (field) {
        expect(field.value.trim()).not.toBe('');
        expect(webUrl.safeParse(field.sourceUrl).success).toBe(true);
      }
    }
  });
});
