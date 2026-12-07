import { describe, expect, it } from 'vitest';

import {
  hasAddress,
  hasEmail,
  hasName,
  hasPhone,
  hasUrl,
  normalizePage,
} from './itm-directory-matchers.ts';

const pageUrl = 'https://example.test/contact';
const page = (html: string) => normalizePage(html, pageUrl);

describe('ITM directory page normalization', () => {
  it('decodes entities, preserves inline words, separates blocks and skips hidden markup', () => {
    const content = page(`
      <title>ConTact</title>
      <div title="1 > 0">INSPEC<span>ȚIA</span>&nbsp; Muncii<br>Arge&#537;</div>
      <!-- old text --><script>hidden script</script><style>hidden styles</style>
    `);
    expect(content.text).toBe('contact inspectia muncii arges');
  });
});

describe('ITM directory matchers', () => {
  it('matches the complete inspectorate name with folded accents and punctuation', () => {
    const content = page('<h1>Inspectoratul Teritorial de Muncă Bistrița - Năsăud</h1>');
    expect(hasName(content, 'Inspectoratul Teritorial de Muncă Bistrița-Năsăud')).toBe(true);
    expect(hasName(content, 'Inspectoratul Teritorial de Muncă Bistrița')).toBe(true);
    expect(hasName(content, 'Inspectoratul Teritorial de Muncă Bistriț')).toBe(false);
  });

  it('matches complete email addresses in text and mailto links', () => {
    const content = page(`
      <p>Registratură: ITM&#64;example.test.</p>
      <a href="MAILTO:EVENIMENTE@example.test?subject=Notificare">Comunică un eveniment</a>
      <p>other-itm@sub.example.test</p>
    `);
    expect(hasEmail(content, 'itm@example.test')).toBe(true);
    expect(hasEmail(content, 'evenimente@example.test')).toBe(true);
    expect(hasEmail(content, 'itm@sub.example.test')).toBe(false);
    expect(hasEmail(content, 'itm@example')).toBe(false);
  });

  it('compares complete phone numbers across country codes and separators', () => {
    const content = page(`
      <p>Tel. +40 (244) 510-372</p>
      <a href="tel:+40244510373">Linie directă</a>
      <p>Fax 0244 510 3745</p>
    `);
    expect(hasPhone(content, '0244 510 372')).toBe(true);
    expect(hasPhone(content, '0244 510 373')).toBe(true);
    expect(hasPhone(content, '0244 510 374')).toBe(false);
    expect(hasPhone(content, '0244 510 37')).toBe(false);
  });

  it('matches the street, full number and locality together with flexible formatting', () => {
    const content = page('<p>Strada Muncitorilor, nr. 12 - 14<br>Sfântu-Gheorghe, cod 520032</p>');
    expect(hasAddress(content, 'Str. Muncitorilor nr. 12–14, Sfântu Gheorghe, 520032')).toBe(true);
    expect(hasAddress(content, 'Str. Muncitorilor nr. 12, Sfântu Gheorghe')).toBe(false);
    expect(hasAddress(content, 'Str. Muncitorilor nr. 12–14, Brașov')).toBe(false);
    expect(hasAddress(content, 'Str. Muncitorilor nr. 13–14, Sfântu Gheorghe')).toBe(false);
  });

  it('handles street numbers with letters and addresses identified by a block number', () => {
    const content = page(`
      <p>Aleea Tineretului, numărul 1A, Slatina.</p>
      <p>Bd Independenței, bloc 111, sc. C, parter, Giurgiu</p>
    `);
    expect(hasAddress(content, 'Aleea Tineretului nr. 1A, Slatina, 230053')).toBe(true);
    expect(hasAddress(content, 'Aleea Tineretului nr. 1, Slatina, 230053')).toBe(false);
    expect(
      hasAddress(content, 'Bd. Independenței, bl. 111, sc. C, parter și mezanin, Giurgiu')
    ).toBe(true);
  });

  it('accepts a preceding locality, abbreviated first names and a separated number suffix', () => {
    const content = page('<h2>Piatra Neamț, str. dr. Gh. Iacomi, nr. 8 A</h2>');
    expect(hasAddress(content, 'Str. Dr. Gheorghe Iacomi nr. 8A, Piatra Neamț')).toBe(true);
    expect(hasAddress(content, 'Str. Dr. Grigore Iacomi nr. 8A, Piatra Neamț')).toBe(false);
  });

  it('matches complete URLs and resolves relative links against the source', () => {
    const content = page('<a href="/form?type=1&amp;county=PH">Formular</a>');
    expect(hasUrl(content, 'https://example.test/form?type=1&county=PH', pageUrl)).toBe(true);
    expect(hasUrl(content, 'https://example.test/form', pageUrl)).toBe(false);
  });
});
