import { parsePhoneNumberFromString } from 'libphonenumber-js';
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

  it.each(countyCodes)('records well-formed links and contact details for %s', (code) => {
    const { eventFormNeedsEmployerAccount, ...contacts } = itmDirectory[code];
    const { website, eventFormUrl, registryEmail, eventEmail, registryPhone, eventPhone } =
      contacts;
    expect(webUrl.safeParse(website.value).success).toBe(true);
    if (eventFormUrl) expect(webUrl.safeParse(eventFormUrl.value).success).toBe(true);
    if (eventFormNeedsEmployerAccount) expect(eventFormUrl).not.toBeNull();
    expect(z.email().safeParse(registryEmail?.value).success).toBe(true);
    if (eventEmail) expect(z.email().safeParse(eventEmail.value).success).toBe(true);
    expect(parsePhoneNumberFromString(registryPhone.value, 'RO')?.isValid()).toBe(true);
    if (eventPhone) {
      expect(parsePhoneNumberFromString(eventPhone.value, 'RO')?.isValid()).toBe(true);
      expect(eventPhone.value).not.toBe(registryPhone.value);
    }

    for (const field of Object.values(contacts)) {
      if (field) {
        expect(field.value.trim()).not.toBe('');
        expect(webUrl.safeParse(field.sourceUrl).success).toBe(true);
      }
    }
  });

  it('flags the Alba and Timiș employer sign-ins', () => {
    expect(countyCodes.filter((code) => itmDirectory[code].eventFormNeedsEmployerAccount)).toEqual([
      'AB',
      'TM',
    ]);
  });

  it('lists Galați and Prahova accident-reporting lines', () => {
    expect(itmDirectory.GL.eventPhone?.value).toBe('0793 944 405');
    expect(itmDirectory.PH.eventPhone?.value).toBe('0745 121 565');
  });
});
