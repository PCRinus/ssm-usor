import { parsePhoneNumberFromString } from 'libphonenumber-js';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { countyCodes } from './counties';
import { itmDirectory } from './itm-directory';

const webUrl = z.url({ protocol: /^https?$/ });

describe('ITM directory', () => {
  it('covers exactly the 42 Romanian county codes', () => {
    const codes = Object.keys(itmDirectory);
    expect(codes).toHaveLength(42);
    expect(codes.sort()).toEqual([...countyCodes].sort());
  });

  it.each(countyCodes)('records well-formed links and contact details for %s', (code) => {
    const { eventFormNeedsEmployerAccount, ...contacts } = itmDirectory[code];
    const { website, eventFormUrl, registryEmail, eventEmail, registryPhone, eventPhone } =
      contacts;
    expect(webUrl.safeParse(website).success).toBe(true);
    if (eventFormUrl) expect(webUrl.safeParse(eventFormUrl).success).toBe(true);
    if (eventFormNeedsEmployerAccount) expect(eventFormUrl).not.toBeNull();
    expect(z.email().safeParse(registryEmail).success).toBe(true);
    if (eventEmail) expect(z.email().safeParse(eventEmail).success).toBe(true);
    expect(parsePhoneNumberFromString(registryPhone, 'RO')?.isValid()).toBe(true);
    if (eventPhone) {
      expect(parsePhoneNumberFromString(eventPhone, 'RO')?.isValid()).toBe(true);
      expect(eventPhone).not.toBe(registryPhone);
    }

    for (const field of Object.values(contacts)) {
      if (field !== null) expect(field.trim()).not.toBe('');
    }
  });

  it('flags the Alba and Timiș employer sign-ins', () => {
    expect(countyCodes.filter((code) => itmDirectory[code].eventFormNeedsEmployerAccount)).toEqual([
      'AB',
      'TM',
    ]);
  });

  it('lists Galați and Prahova accident-reporting lines', () => {
    expect(itmDirectory.GL.eventPhone).toBe('0793 944 405');
    expect(itmDirectory.PH.eventPhone).toBe('0745 121 565');
  });
});
