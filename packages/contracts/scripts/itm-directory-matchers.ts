import { findPhoneNumbersInText, parsePhoneNumberFromString } from 'libphonenumber-js';
import { type DefaultTreeAdapterTypes, parse } from 'parse5';

type HtmlNode = DefaultTreeAdapterTypes.Node;

const hiddenElements = new Set(['script', 'style', 'template', 'noscript']);
const blockElements = new Set([
  'address',
  'article',
  'br',
  'dd',
  'div',
  'dl',
  'dt',
  'footer',
  'form',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'header',
  'hr',
  'li',
  'main',
  'nav',
  'ol',
  'p',
  'section',
  'table',
  'td',
  'th',
  'title',
  'tr',
  'ul',
]);

function normalize(value: string) {
  return value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[\u00ad\u200b]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function pageParts(node: HtmlNode, parts: string[], links: string[]) {
  if ('value' in node) parts.push(node.value);
  if (!('childNodes' in node)) return;
  const tag = 'tagName' in node ? node.tagName : '';
  if (hiddenElements.has(tag)) return;

  if ('attrs' in node) {
    const href = node.attrs.find((attribute) => attribute.name === 'href');
    if (href) links.push(href.value);
  }
  if (blockElements.has(tag)) parts.push('\n');
  for (const child of node.childNodes) pageParts(child, parts, links);
  if (blockElements.has(tag)) parts.push('\n');
}

const words = (value: string) =>
  normalize(value)
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

function asUrl(value: string, base: string) {
  try {
    return new URL(value, base).href;
  } catch {
    return null;
  }
}

export function normalizePage(html: string, pageUrl: string) {
  const parts: string[] = [];
  const links: string[] = [];
  pageParts(parse(html), parts, links);
  return normalizeText(parts.join(''), pageUrl, links);
}

export function normalizeText(rawText: string, pageUrl: string, links: string[] = []) {
  const text = normalize(rawText);
  const emails = new Set(
    [
      text,
      ...links
        .filter((link) => /^mailto:/i.test(link))
        .map((link) => normalize(link.slice(7).split('?')[0] ?? '')),
    ].flatMap(
      (value) => value.match(/[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@(?:[a-z0-9-]+\.)+[a-z0-9-]+/g) ?? []
    )
  );
  const phones = new Set(
    rawText
      .split('\n')
      .flatMap((line) => findPhoneNumbersInText(line, 'RO').map((match) => match.number.number))
  );
  for (const link of links) {
    if (!/^tel:/i.test(link)) continue;
    const phone = parsePhoneNumberFromString(link, 'RO');
    if (phone) phones.add(phone.number);
  }
  const urls = new Set(
    [...links, ...(rawText.match(/https?:\/\/[^\s<>"']+/gi) ?? [])].map((link) =>
      asUrl(link, pageUrl)
    )
  );
  return { text, words: words(text), emails, phones, urls };
}

type NormalizedPage = ReturnType<typeof normalizePage>;

export function hasName(page: NormalizedPage, value: string) {
  return ` ${page.words} `.includes(` ${words(value)} `);
}

export function hasEmail(page: NormalizedPage, value: string) {
  return page.emails.has(normalize(value));
}

export function hasPhone(page: NormalizedPage, value: string) {
  const phone = parsePhoneNumberFromString(value, 'RO');
  return phone !== undefined && page.phones.has(phone.number);
}

export function hasUrl(page: NormalizedPage, value: string, pageUrl: string) {
  const url = asUrl(value, pageUrl);
  return url !== null && page.urls.has(url);
}

export function hasAddress(page: NormalizedPage, value: string) {
  const parts = value.split(',').map(words);
  if (/^\d{6}$/.test(parts.at(-1) ?? '')) parts.pop();
  const locality = parts.pop();
  const streetAndNumber = parts.join(' ');
  const street = streetAndNumber.match(
    /^(?:(?:str(?:ada)?|bd|bld|bulevardul|sos(?:eaua)?|calea|aleea) )?(.+?) (nr|bl) (\d+[a-z]?(?: \d+[a-z]?)?)\b/
  );
  if (!street || !locality) return false;

  const [, name = '', marker, number = ''] = street;
  const streetWords = name.replace(/^dr /, '').split(' ');
  const [first, ...rest] = streetWords;
  const abbreviatedName =
    rest.length > 0 && first && /^[a-z]{3,}$/.test(first)
      ? `(?:${first}|${first === 'gheorghe' ? 'gh|g' : first[0]}) ${rest.join(' ')}`
      : streetWords.join(' ');
  const streetNumber = number.replace(/(\d)([a-z])/g, '$1 ?$2');
  const numberLabel = marker === 'bl' ? '(?:bl|bloc(?:ul)?) ' : '(?:(?:nr|numarul) )?';
  const streetPattern = `\\b${abbreviatedName} ${numberLabel}${streetNumber}(?![a-z0-9]| \\d)`;
  const localityPattern = `\\b${locality}\\b`;
  const nearby = '[a-z0-9 ]{0,70}?';
  return new RegExp(
    `${streetPattern}${nearby}${localityPattern}|${localityPattern}${nearby}${streetPattern}`
  ).test(page.words);
}
