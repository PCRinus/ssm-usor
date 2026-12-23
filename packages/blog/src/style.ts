import { citedArticles, type Draft, linkTargets } from './checks';

const imageLines = (body: string) =>
  body
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => /^!\[.*\]\(.*\)$/.test(line));

const numbers = (text: string) => text.match(/[0-9]+|[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g) ?? [];

const headings = (body: string) => body.match(/^#{1,6}[ \t]/gm)?.length ?? 0;

const listItems = (body: string) => body.match(/^[ \t]*(?:[-*+]|\d+[.)])[ \t]/gm)?.length ?? 0;

function tally(values: string[]) {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return counts;
}

function missingFrom(from: string[], other: string[]) {
  const left = tally(other);
  const missing: string[] = [];
  for (const value of from) {
    const count = left.get(value) ?? 0;
    if (count === 0) missing.push(value);
    else left.set(value, count - 1);
  }
  return missing;
}

const listed = (values: string[]) => (values.length ? values.join(', ') : 'none');

export function styleChanges(before: Draft, after: Draft): string[] {
  const reasons: string[] = [];
  const imagesBefore = imageLines(before.body);
  const imagesAfter = imageLines(after.body);
  if (imagesBefore.join('\n') !== imagesAfter.join('\n')) {
    reasons.push(
      `the image lines differ (${imagesBefore.length} before, ${imagesAfter.length} after)`
    );
  }
  const linksBefore = linkTargets(before.body);
  const linksAfter = linkTargets(after.body);
  const lostLinks = missingFrom(linksBefore, linksAfter);
  const newLinks = missingFrom(linksAfter, linksBefore);
  if (lostLinks.length > 0 || newLinks.length > 0) {
    reasons.push(`the links differ (lost: ${listed(lostLinks)}; added: ${listed(newLinks)})`);
  }
  const citedBefore = citedArticles(before.body);
  const citedAfter = citedArticles(after.body);
  const lostArticles = citedBefore.filter((article) => !citedAfter.includes(article));
  const newArticles = citedAfter.filter((article) => !citedBefore.includes(article));
  if (lostArticles.length > 0 || newArticles.length > 0) {
    reasons.push(
      `the cited articles differ (lost: ${listed(lostArticles)}; added: ${listed(newArticles)})`
    );
  }
  const numbersBefore = numbers(`${before.lede}\n${before.body}`);
  const numbersAfter = numbers(`${after.lede}\n${after.body}`);
  const lostNumbers = missingFrom(numbersBefore, numbersAfter);
  const newNumbers = missingFrom(numbersAfter, numbersBefore);
  if (lostNumbers.length > 0 || newNumbers.length > 0) {
    reasons.push(`the numbers differ (lost: ${listed(lostNumbers)}; added: ${listed(newNumbers)})`);
  }
  const headingsBefore = headings(before.body);
  const headingsAfter = headings(after.body);
  if (headingsBefore !== headingsAfter) {
    reasons.push(`the headings went from ${headingsBefore} to ${headingsAfter}`);
  }
  const itemsBefore = listItems(before.body);
  const itemsAfter = listItems(after.body);
  if (itemsBefore !== itemsAfter) {
    reasons.push(`the list items went from ${itemsBefore} to ${itemsAfter}`);
  }
  return reasons;
}
