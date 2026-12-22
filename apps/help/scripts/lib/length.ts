export const sectionLimit = 150;
export const sectionLimitWithSeveralActs = 250;
export const articleLimit = 1000;

export interface Section {
  /** Empty for the text before the first heading. */
  heading: string;
  words: number;
  /** The different acts it cites. */
  acts: number;
}

export interface LongText {
  file: string;
  /** Null for the article as a whole. */
  heading: string | null;
  words: number;
  before: number;
  limit: number;
}

const act = String.raw`(?:H\.?G\.?|O\.?U\.?G\.?|O\.?G\.?|O\.?M\.?A\.?I\.?|Legea|Legii|Ordinul(?:ui)?|Regulamentul(?:ui)?)(?:\s+(?!nr)[\p{L}()]+){0,6}\s+(?:nr\.\s*)?(?<number>\d[\d.]*/\d{4})|(?<code>Codul (?:muncii|civil|penal|fiscal))`;

const numbersOf = (text: string) =>
  [...text.matchAll(new RegExp(act, 'gu'))].map(
    ({ groups }) => groups?.number?.replaceAll('.', '') ?? groups?.code ?? ''
  );

const citesLaw = (text: string) =>
  numbersOf(text).length > 0 || /\b(?:art|alin|lit|pct)\. /u.test(text);

const visibleText = (markdown: string) =>
  markdown
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\((?:[^()]|\([^()]*\))*\)/g, '$1')
    .replace(/<\/?[a-zA-Z!][^<>]*>/g, ' ')
    .replace(/^\s*\d+\.\s+/gm, '');

// "lit. g)" closes a bracket it never opened, which would end the citation around it early.
const withoutCitations = (text: string) =>
  text
    .replace(/(?<![(\p{L}])(\p{L}\d?)\)/gu, '$1')
    .replace(/\((?:[^()]|\([^()]*\))*\)/g, (group) => (citesLaw(group) ? ' ' : group));

export function countWords(markdown: string): number {
  const text = withoutCitations(visibleText(markdown));
  return text.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word)).length;
}

export function sectionsOf(source: string): Section[] {
  const body = source.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '');
  return `\n${body}`
    .split(/\n(?=#{1,6} )/)
    .map((part) => {
      const [, heading = '', text = ''] = /^#{1,6} ([^\n]*)([\s\S]*)$/.exec(part) ?? ['', '', part];
      return {
        heading: heading.trim(),
        words: countWords(text),
        acts: new Set(numbersOf(visibleText(text))).size,
      };
    })
    .filter((section) => section.heading || section.words);
}

/**
 * What the change made longer than the help-articles skill allows. Text that was already too long
 * and did not grow is left alone: every article written before the skill would be named. A heading
 * the article did not have may be an old one reworded, split or moved, so it counts only when the
 * article grew.
 */
export function longTexts(file: string, before: string, after: string): LongText[] {
  const old = sectionsOf(before);
  const current = sectionsOf(after);
  const wordsBefore = new Map<string, number>();
  for (const { heading, words } of old) {
    wordsBefore.set(heading, Math.max(words, wordsBefore.get(heading) ?? 0));
  }
  const total = (sections: Section[]) => sections.reduce((sum, { words }) => sum + words, 0);
  const grew = total(current) > total(old);
  return [
    ...current
      .filter(({ heading }) => grew || wordsBefore.has(heading))
      .map(({ heading, words, acts }) => ({
        file,
        heading,
        words,
        before: wordsBefore.get(heading) ?? 0,
        limit: acts > 1 ? sectionLimitWithSeveralActs : sectionLimit,
      })),
    { file, heading: null, words: total(current), before: total(old), limit: articleLimit },
  ].filter(({ words, before: earlier, limit }) => words > limit && words > earlier);
}

const place = ({ heading }: LongText) =>
  heading === null ? 'The article' : heading ? `The section "${heading}"` : 'The introduction';

const growth = ({ words, before, limit }: LongText) =>
  `${words} words${before ? `, ${words - before} more than before` : ''}; the limit is ${limit}`;

export function lengthAnnotation(text: LongText): string {
  return `::warning file=${text.file},title=Help article too long::${place(text)} has ${growth(text)}. See .agents/skills/help-articles/SKILL.md: new text replaces old text.`;
}

export function lengthSummary(texts: LongText[]): string {
  if (!texts.length) return '';
  return [
    '### Help articles this change makes too long',
    '',
    'The `help-articles` skill sets the limits. Shorten the text, move it to the article it belongs to, or say in the pull request why it needs the room.',
    '',
    ...texts.map((text) => `- \`${text.file}\`: ${place(text)}: ${growth(text)}`),
    '',
  ].join('\n');
}
