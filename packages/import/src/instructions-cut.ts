import {
  bodyCharacters,
  foldText,
  type InstructionBlock,
  instructionBodySchema,
  type InstructionCategory,
  type InstructionContinuation,
  type InstructionDomain,
  type InstructionLocation,
  lastNumberedArticleIndex,
  maxInstructionArticles,
  maxInstructionCharacters,
  maxInstructionHeadingCharacters,
  type SplitArticle,
  type SplitFlag,
  splitInstruction,
} from '@ssm-usor/contracts';

import { roman } from './instruction-numbers';
import type { DocxParagraph, InstructionsDocx } from './instructions-docx';
import type { InstructionsAnswer } from './instructions-request';

export interface InstructionsFile extends InstructionsDocx {
  path: string;
  scannedParagraphs?: Map<number, string>;
}

export type CutFlag =
  | { kind: 'scan_transcript' }
  | { kind: 'end_not_found' }
  | { kind: 'end_extended' }
  | { kind: 'possible_continuation' }
  | { kind: 'excluded_passage' };

export interface CutInstruction {
  key: string;
  file: string;
  number: string;
  title: string;
  category: InstructionCategory;
  location: InstructionLocation;
  continuation?: InstructionContinuation;
  body: { blocks: InstructionBlock[] };
  articles: SplitArticle[];
  flags: (SplitFlag | CutFlag)[];
}

export const unreadReasons = [
  'file_not_found',
  'start_not_found',
  'no_articles',
  'too_many_articles',
  'body_too_long',
  'heading_too_long',
  'paragraph_too_long',
  'invalid_text',
] as const;

export type UnreadReason = (typeof unreadReasons)[number];

export interface UnreadInstruction {
  key: string;
  file: string;
  number: string;
  title: string;
  category: InstructionCategory;
  reason: UnreadReason;
}

export interface Cuts {
  instructions: CutInstruction[];
  unread: UnreadInstruction[];
}

interface Words {
  tokens: string[];
  starts: number[];
}

const wordPattern = /[\p{L}\p{M}\p{N}]+/gu;
const marks = /\p{M}/gu;

// The model may write a paragraph's printed number or leave it out ("Art. 288.", "a)", "1."),
// so numbers of up to three digits, single letters and "art" are matched on neither side.
const ignored = (token: string) =>
  token.length === 1 || /^\d{1,3}$/u.test(token) || token === 'art';

function wordsOf(text: string): Words {
  const words: Words = { tokens: [], starts: [] };
  for (const match of text.matchAll(wordPattern)) {
    const token = match[0].normalize('NFD').replace(marks, '').toLowerCase();
    if (token === '' || ignored(token)) continue;
    words.tokens.push(token);
    words.starts.push(match.index);
  }
  return words;
}

const tokensOf = (quote: string) => wordsOf(quote).tokens;

function matchesAt(haystack: string[], needle: string[], at: number) {
  for (let index = 0; index < needle.length; index++) {
    if (haystack[at + index] !== needle[index]) return false;
  }
  return true;
}

function placesOf(haystack: string[], needle: string[]) {
  const places: number[] = [];
  if (needle.length === 0) return places;
  for (let at = 0; at + needle.length <= haystack.length; at++) {
    if (haystack[at] === needle[0] && matchesAt(haystack, needle, at)) places.push(at);
  }
  return places;
}

function firstAtLeast(sorted: readonly number[], value: number) {
  let low = 0;
  let high = sorted.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (sorted[middle]! < value) low = middle + 1;
    else high = middle;
  }
  return low;
}

const fewestWords = 8;

// A quote with a word the model got wrong is looked for again by its end or its beginning alone.
function variants(needle: string[], keep: 'first' | 'last') {
  const lengths = [needle.length, 12, fewestWords].filter(
    (length, index) => index === 0 || (length < needle.length && length >= fewestWords)
  );
  return lengths.map((length) =>
    keep === 'first' ? needle.slice(0, length) : needle.slice(needle.length - length)
  );
}

interface Needles {
  start: string[][];
  end: string[][];
}

const needlesOf = (entry: { startWords: string; endWords: string }): Needles => ({
  start: variants(tokensOf(entry.startWords), 'first'),
  end: variants(tokensOf(entry.endWords), 'last'),
});

const tableOfContentsLine = /(?:\.{3,}|…|_{3,}|\t)\s*\d{1,4}\s*$/u;

// A PSI annex holds subchapters of its own ("Subcapitolul II.I."), so only a heading of the same
// family as the instruction's own opens another one.
const headingFamilies = [
  /^\s*(?:subcapitolul|i[\W_]{0,3}p[\W_]{0,3}s[\W_]{0,3}s[\W_]{0,3}m\b[\s.]*\d)/iu,
  /^\s*(?:anexa\b|i[\W_]{0,3}p[\W_]{0,3}s[\W_]{0,3}u\b[\s.]*\d)/iu,
];

interface Layout {
  words: Words;
  lineOfWord: number[];
  sectionEnd: number[];
  contentsLines: boolean[];
  firstBodyHeading: number;
  // The family of the nearest instruction heading at or above each line; -1 below none.
  familyOver: number[];
  headingLines: number[][];
  chapters: (Chapter | undefined)[];
  places: Map<string, number[]>;
  startPlaces: Map<string, number[]>;
}

function chapterKey(label: Chapter) {
  return (
    (label.sub ? 'sub:' : 'chapter:') +
    label.number
      .split('.')
      .map((part) => chapterRank(part) ?? part)
      .join('.')
  );
}

function markUnpagedContents(
  lines: string[],
  chapters: Layout['chapters'],
  contentsLines: boolean[],
  from: number,
  to: number
) {
  const opening: { line: number; label: Chapter; hasText: boolean }[] = [];
  let labelled = false;
  for (let line = from; line < to; line++) {
    const text = lines[line]!;
    if (contentsLines[line] || /^(?:cuprins|tabla de materii)\b/iu.test(text.trim())) {
      labelled = true;
      continue;
    }
    const label = chapters[line];
    if (label) {
      opening.push({ line, label, hasText: false });
      continue;
    }
    if (!opening.length || /^art(?:icolul|\.)?\s*\d+\s+din\b/iu.test(text)) continue;
    if (articleLabel.test(text) || /[.;!?]$/u.test(text.trim())) break;
    if (text.trim()) opening[opening.length - 1]!.hasText = true;
  }
  if (!opening.length) return -1;
  if (
    labelled &&
    to < lines.length &&
    opening.at(-1)!.line === to - 1 &&
    opening.every((h) => !h.hasText)
  )
    return -1;
  if (opening.length === 1) return opening[0]!.line;

  // Chapter numbers can restart inside an activity. Its own heading needs a
  // second activity heading, not just an inner heading with the same number.
  const key = (label: Chapter) => {
    const title = foldedLine(label.title);
    const subject = labelled
      ? instructionTitle.test(title)
        ? 'activity'
        : 'chapter'
      : foldText(title);
    return chapterKey(label) + ':' + subject;
  };
  const last = new Map<string, number>();
  for (let i = from; i < to; i++) {
    const label = chapters[i];
    if (label && !contentsLines[i]) last.set(key(label), i);
  }

  const keys = opening.map((h) => key(h.label));
  const repeats = (i: number) => (last.get(keys[i]!) ?? -1) > opening[i]!.line;
  const seen = new Set<string>();
  let body = opening.length - 1;
  for (let i = 0; i < body; i++) {
    // A topic in the contents can look exactly like a rule. Treat it as a
    // topic only when both surrounding headings support that reading.
    const next = opening[i + 1]!.label;
    const restarts =
      !next.sub && chapterRank(next.number) === 1 && chapterRank(opening[i]!.label.number) !== 1;
    const listed =
      repeats(i) && !seen.has(keys[i]!) && (repeats(i + 1) || seen.has(keys[i + 1]!) || restarts);
    if (opening[i]!.hasText && !listed) {
      body = i;
      break;
    }
    seen.add(keys[i]!);
  }
  while (body > 0 && nestedUnder(opening[body - 1]!.label, opening[body]!.label)) body--;
  let start = opening[body]!.line;
  for (let i = body - 1; i >= 0; i--) {
    if (repeats(i)) contentsLines[opening[i]!.line] = true;
    else start = opening[i]!.line;
  }
  return start;
}

function layoutOf(file: InstructionsFile, starts: number[]): Layout {
  const { text } = file;
  const words = wordsOf(text);
  const lines = text.split('\n');
  const contentsLines = lines.map(
    (line, i) => file.paragraphs[i]?.contents || tableOfContentsLine.test(line)
  );
  const chapters = lines.map(chapterOf);
  const sectionEnd = new Array<number>(lines.length);
  let from = 0;
  let firstBodyHeading = -1;
  for (const to of [...(file.gaps ?? []), lines.length]) {
    if (to <= from) continue;
    const heading = markUnpagedContents(lines, chapters, contentsLines, from, to);
    if (firstBodyHeading === -1) firstBodyHeading = heading;
    sectionEnd.fill(to - 1, from, to);
    from = to;
  }
  const headingLines = headingFamilies.map((): number[] => []);
  const familyOver: number[] = [];
  lines.forEach((line, index) => {
    const family = contentsLines[index]
      ? -1
      : headingFamilies.findIndex((pattern) => pattern.test(line));
    familyOver.push(
      family === -1 && !file.gaps?.has(index) ? (familyOver[index - 1] ?? -1) : family
    );
    if (family !== -1) headingLines[family]!.push(index);
  });
  const lineOfWord: number[] = [];
  let line = 0;
  for (const offset of words.starts) {
    while (line + 1 < starts.length && starts[line + 1]! <= offset) line++;
    lineOfWord.push(line);
  }
  return {
    words,
    lineOfWord,
    sectionEnd,
    contentsLines,
    firstBodyHeading,
    familyOver,
    headingLines,
    chapters,
    places: new Map(),
    startPlaces: new Map(),
  };
}

function placesIn(layout: Layout, needle: string[]) {
  const key = needle.join(' ');
  let places = layout.places.get(key);
  if (!places) {
    places = placesOf(layout.words.tokens, needle).filter(
      (at) =>
        layout.sectionEnd[layout.lineOfWord[at]!] ===
        layout.sectionEnd[layout.lineOfWord[at + needle.length - 1]!]
    );
    layout.places.set(key, places);
  }
  return places;
}

// The start quote also matches the instruction's line in a table of contents, which comes first.
function startPlacesIn(layout: Layout, needle: string[]) {
  const key = needle.join(' ');
  let places = layout.startPlaces.get(key);
  if (!places) {
    places = placesIn(layout, needle).filter((at) => !layout.contentsLines[layout.lineOfWord[at]!]);
    layout.startPlaces.set(key, places);
  }
  return places;
}

function lastStart(
  layout: Layout,
  needles: string[][],
  from: number,
  to: number,
  missingEnd = false
) {
  for (const needle of needles) {
    const places = startPlacesIn(layout, needle);
    if (missingEnd && layout.firstBodyHeading !== -1) {
      const first = places[firstAtLeast(places, from)];
      if (
        first !== undefined &&
        first + needle.length <= to &&
        layout.lineOfWord[first] === layout.firstBodyHeading
      )
        return first;
    }
    const at = places[firstAtLeast(places, to - needle.length + 1) - 1];
    if (at !== undefined && at >= from) return at;
  }
  return null;
}

function opensAnotherBetween(layout: Layout, start: number, end: number) {
  const first = layout.lineOfWord[start]!;
  const last = layout.lineOfWord[end - 1]!;
  if (layout.sectionEnd[first] !== layout.sectionEnd[last]) return true;
  if (last <= first + 1) return false;
  const own = layout.familyOver[first]!;
  const parent = layout.chapters[first];
  return layout.headingLines.some((lines, family) => {
    if (own !== -1 && own !== family) return false;
    for (let i = firstAtLeast(lines, first + 1); i < lines.length && lines[i]! < last; i++) {
      if (!nestedUnder(parent, layout.chapters[lines[i]!])) return true;
    }
    return false;
  });
}

// A cut over the heading of another instruction took a start quote or an end quote that belongs
// to a neighbour, often a closing sentence the pack repeats; the next match is tried instead.
function locate(layout: Layout, needles: Needles, cursor: number) {
  for (const startNeedle of needles.start) {
    for (const endNeedle of needles.end) {
      const ends = placesIn(layout, endNeedle);
      for (let index = firstAtLeast(ends, cursor); index < ends.length; index++) {
        const end = ends[index]! + endNeedle.length;
        const start = lastStart(layout, [startNeedle], cursor, end);
        if (start === null || opensAnotherBetween(layout, start, end)) continue;
        return { start, end };
      }
    }
  }
  return null;
}

function lineStarts(text: string) {
  const starts = [0];
  for (let index = text.indexOf('\n'); index !== -1; index = text.indexOf('\n', index + 1)) {
    starts.push(index + 1);
  }
  return starts;
}

const articleLabel = /^art(?:icolul|\.)?\s*(\d{1,4})\b/iu;

export function printedArticle(paragraph: DocxParagraph) {
  const label = paragraph.numbered?.label;
  const match =
    (label ? articleLabel.exec(label.trim()) : null) ?? articleLabel.exec(paragraph.text);
  return match ? Number(match[1]) : null;
}

const siteField =
  /^(?:(?:punct(?:ul)? de lucru|sediu(?:l)? social|adresa|loc(?:ul)? de adunare|punct(?:ul)? de adunare|periodicitate(?:a)?|program(?:ul)? de instruire)\s*[:·–—-]|(?:strada|str\.|bulevardul)\s+.+\d)/iu;

const instructionTitle = /^instructiuni (?:proprii|specifice|de aparare)\b/iu;
const documentHeading =
  /^(?:evaluarea riscurilor|tematica|decizi[ae]|plan(?:ul)? de prevenire|proces[- ]verbal|regulament(?:ul)? intern|intocmit|aprobat|avizat|semnatura)\b/iu;
const foldedLine = (text: string) => text.trim().normalize('NFD').replace(/\p{M}/gu, '');
const chapter = /^(?:sub)?capitolul\b\.?\s*(?:([\dIVXLCDM]+(?:\.[\dIVXLCDM]+)*)\b)?[\s.:–—-]*/iu;

interface Chapter {
  number: string;
  sub: boolean;
  title: string;
}

function chapterOf(text: string): Chapter | undefined {
  const match = chapter.exec(text);
  if (!match?.[1]) return undefined;
  return {
    number: match[1].toUpperCase(),
    sub: /^subcapitolul/iu.test(text),
    title: text.slice(match[0].length),
  };
}

function nestedUnder(parent: Chapter | undefined, next: Chapter | undefined) {
  if (!parent || !next?.sub || documentHeading.test(foldedLine(next.title))) return false;
  return next.number.startsWith(parent.number + '.') || (!parent.sub && !next.number.includes('.'));
}

function internalChapter(text: string, parent: Chapter | undefined) {
  if (!chapter.test(text)) return false;
  const title = text.replace(chapter, '');
  return (
    !documentHeading.test(title) &&
    (!instructionTitle.test(title) || nestedUnder(parent, chapterOf(text)))
  );
}

function activityDomain(title: string): InstructionDomain | null {
  const lead = title.split(/\bprivind\b/iu, 1)[0]!;
  const ssm =
    /\b(?:(?:ip)?ssm|(?:securitat\w+ si sanat\w+|sanat\w+ si securitat\w+) in munca|securitatea muncii)\b/iu.test(
      lead
    );
  const su = /\b(?:(?:ip)?su|psi|situatiilor de urgenta|aparare impotriva incendiilor)\b/iu.test(
    lead
  );
  if (ssm === su) return null;
  return ssm ? 'ssm' : 'su';
}

function listPoint(row: DocxParagraph, previous: DocxParagraph) {
  if (/;$/u.test(row.text.trim())) return true;
  if (
    /^\p{Ll}.*\.$/u.test(row.text.trim()) &&
    (previous.numbered || listMarker.test(previous.text) || /[:;]$/u.test(previous.text))
  )
    return true;
  if (row.numbered) return row.numbered.level > 0 || !/^[IVXLCDM]+\.$/u.test(row.numbered.label);
  return /^(?:[•–—-]|(?:\d+|\p{Ll}|[ivxlcdm]+)[.)]|\p{Lu}\))\s*/u.test(row.text);
}

function separateDomain(text: string, domain: InstructionDomain) {
  const title = text
    .replace(chapter, '')
    .replace(/^([ivxlcdm]+|\d+)[.)]\s+/iu, '')
    .replace(/\bp\.\s*s\.\s*i\.?/iu, 'psi')
    .replace(/\bs\.\s*s\.\s*m\.?/iu, 'ssm')
    .replace(/\bs\.\s*u\.?/iu, 'su');
  const label = title
    .replace(
      /\b(?:apararea|prevenirea si stingerea|prevenire si stingere) (?:impotriva )?incendiilor\b/iu,
      'psi'
    )
    .replace(/\bsituatii de urgenta\b/iu, 'su')
    .replace(/\bprotectia muncii\b/iu, 'ssm');
  const other = activityDomain(label);
  if (!other || other === domain) return false;
  if (/^(?:instructiuni (?:proprii )?)?(?:(?:ip)?ssm|(?:ip)?su|psi)$/iu.test(label)) return true;
  if (!/^(?:instructiuni|masuri|norme|reguli|(?:ip)?ssm|(?:ip)?su|psi)\b/iu.test(label))
    return false;
  if (/\bse\s+\p{L}/iu.test(title) && /[.;!?]$/u.test(title)) return false;
  return /\b(?:pentru|privind|la|in)\s+\p{L}/iu.test(title) || /^norme\b/iu.test(title);
}

interface Activity {
  firstLine: number;
  limit: number;
  firstArticle: number;
  number: string;
  title: string;
  domain: InstructionDomain;
}

function chapterRank(number: string) {
  const root = number.split('.')[0]!;
  return /^\d+$/u.test(root) ? Number(root) : roman(root.toLowerCase());
}

// The inner sequence can restart at I and continue past the outer chapter's number.
function activityLimit(
  file: InstructionsFile,
  first: number,
  parent: Chapter | undefined,
  domain: InstructionDomain
) {
  let inner: number | null = null;
  for (let i = first + 1; i < file.paragraphs.length; i++) {
    if (file.gaps?.has(i)) return i - 1;
    const row = file.paragraphs[i]!;
    if (printedArticle(row) !== null || row.table || listPoint(row, file.paragraphs[i - 1]!))
      continue;
    const text = foldedLine(row.text);
    const next = chapterOf(text);
    if (separateDomain(text, domain) && (!next || !next.sub || !next.number.includes('.')))
      return i - 1;
    if (parent?.sub && next && !next.sub) return i - 1;
    if (parent && next && !next.sub && !next.number.startsWith(parent.number + '.')) {
      const rank = chapterRank(next.number);
      const outer = chapterRank(parent.number);
      if (rank === null || outer === null || !internalChapter(text, parent)) return i - 1;
      if (rank === 1 || (inner !== null && rank === inner + 1)) inner = rank;
      else if (rank >= outer) return i - 1;
    }
    const following = file.gaps?.has(i + 1) ? undefined : file.paragraphs[i + 1];
    if (startsDocument(row, following, parent, true)) return i - 1;
  }
  return file.paragraphs.length - 1;
}

function explicitActivities(
  file: InstructionsFile,
  selected: ReadonlySet<number>,
  contentsLines: readonly boolean[]
) {
  const entries: Activity[] = [];
  let parent: Chapter | undefined;
  let parentEnd = -1;
  for (const [index, paragraph] of file.paragraphs.entries()) {
    if (file.gaps?.has(index)) parent = undefined;
    if (contentsLines[index]) continue;
    const heading = paragraph.text;
    const current = chapterOf(heading);
    const number = current?.number;
    if (index > parentEnd) parent = undefined;
    if (nestedUnder(parent, current)) continue;
    if (current && selected.has(index)) {
      parent = current;
      parentEnd = file.paragraphs.length - 1;
    }
    if (!number && selected.size > 0) continue;
    const title = current?.title ?? heading.replace(chapter, '');
    const folded = foldedLine(title);
    if (
      !instructionTitle.test(folded) ||
      !/\b(?:pentru|privind|la)\s+\p{L}/iu.test(folded) ||
      (!number && !/\b(?:ipssm|ssm|ipsu|psi|su)\b/iu.test(folded)) ||
      paragraph.table ||
      printedArticle(paragraph) !== null
    )
      continue;
    const domain = activityDomain(folded);
    if (!domain) continue;
    const limit = activityLimit(file, index, current, domain);
    let at = index + 1;
    while (at <= limit && internalChapter(foldedLine(file.paragraphs[at]!.text), current)) at++;
    const start = file.paragraphs[at];
    if (at > limit || !start || printedArticle(start) === null) continue;
    parent = current;
    parentEnd = limit;
    entries.push({
      firstLine: index,
      firstArticle: at,
      limit,
      number: number ?? '',
      title,
      domain,
    });
  }
  return entries;
}

const assemblyPointSentence = /^(?:locul|punctul) de adunare\b.{0,60}\b(?:este|se afla)\b/iu;
const trainingScheduleSentence =
  /^(?:pentru postul .{1,80},\s*)?instruirea periodica\b.{0,50}\b(?:are loc|se face|se efectueaza|la fiecare)\b/iu;

const listMarker = /^(?:[•–—-]|(?:\d+|\p{L})[.)])\s*/u;

const registerHeading =
  /^(?:tabel(?:ul)? nominal|lista nominala|registru(?:l)? de evidenta|am luat la cunostinta)(?=$|\s*[:–—-]|\s+(?:cu|al?|pentru|privind|din|nr\.)\s)/iu;

function registerRow(row: DocxParagraph | undefined) {
  if (!row || printedArticle(row) !== null || (row.numbered && row.numbered.level !== 0))
    return false;
  const text = foldedLine(row.text).replace(/^\d+\s*[.)–|-]\s*/, '');
  return (
    (row.table && /\b(?:nume(?:le)?|prenume(?:le)?|semnatura)\b/iu.test(text)) ||
    /^(?:nr\.? crt\.?\s+)?nume(?:le)? (?:si )?prenume/iu.test(text) ||
    /^\p{Lu}[\p{L}'’-]+(?:\s+\p{Lu}[\p{L}'’-]+){1,4}(?:$|\s+[–|-])/u.test(text)
  );
}

function startsDocument(
  paragraph: DocxParagraph,
  following: DocxParagraph | undefined,
  subchapter: Chapter | undefined,
  uncertain: boolean
) {
  if (printedArticle(paragraph) !== null || (paragraph.numbered && paragraph.numbered.level !== 0))
    return false;
  const text = foldedLine(paragraph.text);
  const title = text.replace(chapter, '');
  if (registerHeading.test(title)) {
    if (registerRow(following)) return true;
    if (following?.numbered && following.numbered.level > 0) return false;
    return uncertain && !paragraph.numbered && !/[.;!?]$/u.test(title);
  }
  if (!uncertain) return false;
  if (
    paragraph.numbered &&
    !/^[ivxlcdm]+[.)]?$/iu.test(paragraph.numbered.label) &&
    !/^[^a-z]+$/u.test(title) &&
    !/^decizi[ae] nr\b/iu.test(title)
  )
    return false;
  const next = chapterOf(text);
  if (subchapter && next?.sub && !nestedUnder(subchapter, next)) return true;
  if (internalChapter(text, subchapter)) return false;
  return (
    instructionTitle.test(title) || documentHeading.test(title) || instructionHeading.test(text)
  );
}

function siteDetail(text: string) {
  return (
    siteField.test(text) || assemblyPointSentence.test(text) || trainingScheduleSentence.test(text)
  );
}

function boundedEnd(item: Placed, domain: InstructionDomain) {
  const {
    file: { paragraphs },
    firstLine: first,
    quotedEnd,
    lastLine,
    limit,
  } = item;
  const begin = first + 1;
  const annexTitle =
    quotedEnd === null &&
    begin <= limit &&
    /^anexa(?:\s+nr\.?)?\s*\d+\s*[.:–-]?$/iu.test(paragraphs[first]!.text.trim()) &&
    instructionTitle.test(foldedLine(paragraphs[begin]!.text)) &&
    !separateDomain(foldedLine(paragraphs[begin]!.text), domain);
  const subchapter = chapterOf(paragraphs[first]!.text);
  let documentEnd = limit;
  for (let at = annexTitle ? begin + 1 : begin; at <= limit; at++) {
    const following = at < limit ? paragraphs[at + 1] : undefined;
    if (
      startsDocument(paragraphs[at]!, following, subchapter, quotedEnd === null || at > quotedEnd)
    ) {
      documentEnd = at - 1;
      break;
    }
  }
  const end = Math.min(lastLine, documentEnd);
  // The same labels can introduce a rule between articles or a site field after the last article.
  const finalArticle = lastNumberedArticleIndex(paragraphs.slice(first, end + 1));
  for (let at = begin + Math.max(0, finalArticle); at <= end; at++) {
    const paragraph = paragraphs[at]!;
    if (paragraph.numbered) continue;
    const text = foldedLine(paragraph.text);
    const uncertain = quotedEnd === null || at > quotedEnd;
    if (
      siteDetail(text) ||
      (uncertain && paragraph.table && registerRow(paragraph)) ||
      (uncertain && finalArticle !== -1 && headingLike(paragraph) && !listMarker.test(text))
    ) {
      return {
        lastLine: at - 1,
        possibleContinuation: false,
        interruptedArticle: at === documentEnd && item.file.gaps?.has(at + 1) && !!chapterOf(text),
      };
    }
  }
  if (end === quotedEnd && end < documentEnd && finalArticle !== -1) {
    const previous = paragraphs[first + finalArticle]!;
    const printed = printedArticle(previous);
    let at = end + 1;
    let nextChapter = false;
    for (; at <= documentEnd; at++) {
      const paragraph = paragraphs[at]!;
      if (!paragraph.numbered && siteDetail(foldedLine(paragraph.text))) break;
      if (chapterOf(paragraph.text)) nextChapter = true;
      const next = printedArticle(paragraph);
      if (next !== null)
        return {
          lastLine: end,
          possibleContinuation:
            printed !== null && (next === printed + 1 || (nextChapter && next === 1)),
          continuation:
            nextChapter && printed !== null && next === printed + 1
              ? finalChapter(item, end, previous, domain)
              : undefined,
        };
    }
    if (printed === null && first + lastNumberedArticleIndex(paragraphs.slice(first, at)) > end)
      return { lastLine: end, possibleContinuation: true };
    if (at > documentEnd && item.file.gaps?.has(at))
      return { lastLine: end, possibleContinuation: false, interruptedArticle: true };
  }
  return { lastLine: end, possibleContinuation: false };
}

const instructionHeading =
  /^\s*(?:subcapitolul|anexa\b|i[\W_]{0,3}p[\W_]{0,3}s[\W_]{0,3}(?:s[\W_]{0,3}m|u)\b[\s.]*\d)/iu;
const headingLike = (paragraph: DocxParagraph) =>
  !paragraph.numbered &&
  !paragraph.table &&
  paragraph.text.length <= 120 &&
  !/[.;:!?)]$/u.test(paragraph.text.trim());

// Two of the pack's instructions follow each other with at most a chapter's heading between
// them. Articles between them mean the model quoted an end inside the first instruction, which
// then runs on; unless an instruction's heading stands there too, one the answer left out.
function extendedEnd(
  paragraphs: DocxParagraph[],
  firstLine: number,
  lastLine: number,
  nextFirstLine: number,
  internalThrough: number | undefined
) {
  const gap = paragraphs.slice(lastLine + 1, nextFirstLine);
  if (!gap.some((paragraph) => printedArticle(paragraph) !== null)) return null;
  const parent = chapterOf(paragraphs[firstLine]!.text);
  if (
    gap.some(
      (paragraph) =>
        ((internalThrough === undefined || internalThrough < nextFirstLine - 1) &&
          /^capitolul\b/iu.test(paragraph.text)) ||
        (instructionHeading.test(paragraph.text) && !nestedUnder(parent, chapterOf(paragraph.text)))
    )
  )
    return null;
  let end = nextFirstLine - 1;
  while (end > lastLine && headingLike(paragraphs[end]!)) end--;
  return end;
}

type Answered = InstructionsAnswer['instructions'][number];

interface Placed {
  key: string;
  entry: Answered;
  file: InstructionsFile;
  lineStarts: number[];
  firstLine: number;
  quotedEnd: number | null;
  lastLine: number;
  limit: number;
}

function finalChapter(
  item: Placed,
  end: number,
  previous: DocxParagraph,
  domain: InstructionDomain
): InstructionContinuation | undefined {
  const { file, limit, lineStarts } = item;
  const first = end + 1;
  if (limit !== file.paragraphs.length - 1 || first >= limit || file.gaps?.has(limit + 1)) return;
  const printed = printedArticle(previous)!;
  const row = file.paragraphs[first]!;
  const heading = chapterOf(row.text);
  if (
    !heading ||
    heading.sub ||
    row.table ||
    row.numbered ||
    siteDetail(foldedLine(heading.title)) ||
    instructionHeading.test(heading.title) ||
    separateDomain(foldedLine(row.text), domain)
  )
    return;
  const tail = file.paragraphs.slice(first + 1);
  if (
    tail.some(
      (p, i) =>
        p.table ||
        printedArticle(p) !== printed + i + 1 ||
        p.numbered?.level !== previous.numbered?.level
    )
  )
    return;
  if (file.scannedParagraphs && [...file.scannedParagraphs.keys()].some((at) => at >= first))
    return;
  const split = splitInstruction(tail);
  if (split.flags.length || split.articles.length !== tail.length) return;
  const articles = split.body.blocks.flatMap((block, i) =>
    block.kind === 'article' &&
    block.paragraphs.length === 1 &&
    split.articles[i]?.sourceNumber === printed + i + 1
      ? [{ number: printed + i + 1, text: block.paragraphs[0]! }]
      : []
  );
  if (articles.length !== tail.length) return;
  return {
    heading: row.text,
    articles,
    location: {
      file: file.path,
      start: lineStarts[first]!,
      end: file.text.length,
      firstParagraph: first,
      lastParagraph: limit,
    },
  };
}

function splitLongHeading(block: InstructionBlock): InstructionBlock[] {
  if (block.kind !== 'heading' || block.text.length <= maxInstructionHeadingCharacters)
    return [block];
  const headings: InstructionBlock[] = [];
  let text = block.text;
  while (text.length > maxInstructionHeadingCharacters) {
    const space = text.lastIndexOf(' ', maxInstructionHeadingCharacters);
    if (space <= 0) return [block];
    headings.push({ kind: 'heading', text: text.slice(0, space) });
    text = text.slice(space + 1);
  }
  return [...headings, { kind: 'heading', text }];
}

// ADR 034, "Code cuts": the end is the first match of the end quote after the previous
// instruction, the start the last match of the start quote before it, which passes over the
// title's earlier appearance in a table of contents.
export function cutInstructions(
  domain: InstructionDomain,
  files: readonly InstructionsFile[],
  answer: readonly Answered[]
): Cuts {
  const unread: UnreadInstruction[] = [];
  const placed: Placed[] = [];
  const keyed = answer.map((entry, index) => ({
    entry,
    key: `${domain}-${index + 1}`,
  }));
  const unreadOf = ({ entry, key }: (typeof keyed)[number], reason: UnreadReason) =>
    unread.push({
      key,
      file: entry.file,
      number: entry.number,
      title: entry.title,
      category: entry.category,
      reason,
    });

  for (const item of keyed.filter(({ entry }) => !files.some((file) => file.path === entry.file))) {
    unreadOf(item, 'file_not_found');
  }
  for (const file of files) {
    const starts = lineStarts(file.text);
    const layout = layoutOf(file, starts);
    const { words } = layout;
    const spans: {
      item: (typeof keyed)[number];
      needles: Needles;
      from: number;
      start: number | null;
      end: number | null;
    }[] = [];
    let cursor = 0;
    for (const item of keyed.filter(({ entry }) => entry.file === file.path)) {
      const needles = needlesOf(item.entry);
      const found = locate(layout, needles, cursor);
      spans.push({
        item,
        needles,
        from: cursor,
        start: found?.start ?? null,
        end: found?.end ?? null,
      });
      if (found) cursor = found.end;
    }
    spans.forEach((span, index) => {
      if (span.start !== null) return;
      const next = spans.slice(index + 1).find((later) => later.start !== null);
      span.start = lastStart(
        layout,
        span.needles.start,
        span.from,
        next?.start ?? words.tokens.length,
        true
      );
    });
    const selected = new Set(
      spans.flatMap(({ start }) => (start === null ? [] : [layout.lineOfWord[start]!]))
    );
    const activities = explicitActivities(file, selected, layout.contentsLines);
    const inFile: {
      item: (typeof keyed)[number];
      firstLine: number;
      quotedEnd: number | null;
      activity?: Activity;
    }[] = [];
    const nestedEnds = new Map<Activity, number | null>();
    for (const span of spans) {
      if (span.start === null) {
        const { number, title } = span.item.entry;
        if (
          number &&
          activities.some(
            (a) =>
              a.number === number.trim().replace(/\.$/u, '').toUpperCase() &&
              foldText(a.title) === foldText(title)
          )
        )
          continue;
        unreadOf(span.item, 'start_not_found');
        continue;
      }
      const line = layout.lineOfWord[span.start]!;
      const enclosing = activities.find((a) => a.firstLine <= line && line <= a.limit);
      const activity = enclosing && line <= enclosing.firstArticle ? enclosing : undefined;
      if (enclosing) {
        const row = file.paragraphs[line]!;
        const parent = chapterOf(file.paragraphs[enclosing.firstLine]!.text);
        if (nestedUnder(parent, chapterOf(row.text))) {
          if (enclosing.domain === domain) {
            nestedEnds.set(enclosing, span.end === null ? null : layout.lineOfWord[span.end - 1]!);
          }
          continue;
        }
        // An inferred end alone cannot veto a reader-selected title from another domain.
        if (enclosing.domain !== domain && (activity || printedArticle(row) !== null)) continue;
      }
      const firstLine = activity?.firstLine ?? line;
      if (inFile.some((item) => item.firstLine === firstLine)) continue;
      inFile.push({
        item: span.item,
        firstLine,
        activity,
        quotedEnd: span.end === null ? null : layout.lineOfWord[span.end - 1]!,
      });
    }
    for (const activity of activities) {
      const { firstLine, firstArticle, number, title } = activity;
      if (
        activity.domain !== domain ||
        inFile.some(
          (item) =>
            item.firstLine === firstLine ||
            (item.firstLine < firstLine &&
              item.quotedEnd !== null &&
              item.quotedEnd >= firstArticle)
        )
      )
        continue;
      const entry: Answered = {
        file: file.path,
        number,
        title,
        category: domain === 'ssm' ? 'work_activity' : 'premises_activity',
        startWords: file.paragraphs[firstLine]!.text,
        endWords: '',
      };
      const key = `${domain}-${keyed.length + 1}`;
      keyed.push({ entry, key });
      inFile.push({ item: { entry, key }, firstLine, quotedEnd: null, activity });
    }
    inFile.sort((a, b) => a.firstLine - b.firstLine);
    inFile.forEach(({ item, firstLine, activity, quotedEnd }, index) => {
      const next = inFile[index + 1];
      const foreign = activities.find((a) => a.domain !== domain && a.firstLine > firstLine);
      const childEnd = activity && nestedEnds.get(activity);
      let limit = file.paragraphs.length - 1;
      if (activity && (quotedEnd === null || childEnd !== undefined)) limit = activity.limit;
      // A child's end quote can close the parent only if no later article is left outside it.
      if (childEnd !== undefined) {
        const last = childEnd === null ? null : Math.max(quotedEnd ?? childEnd, childEnd);
        quotedEnd =
          last !== null &&
          last <= limit &&
          !file.paragraphs.slice(last + 1, limit + 1).some((p) => printedArticle(p) !== null)
            ? last
            : null;
      }
      limit = Math.min(limit, layout.sectionEnd[firstLine]!);
      if (next) limit = Math.min(limit, next.firstLine - 1);
      if (foreign) limit = Math.min(limit, foreign.firstLine - 1);
      let lastLine = quotedEnd ?? limit;
      if (
        quotedEnd !== null &&
        next &&
        next.firstLine === limit + 1 &&
        !file.gaps?.has(next.firstLine)
      ) {
        lastLine =
          extendedEnd(file.paragraphs, firstLine, quotedEnd, next.firstLine, activity?.limit) ??
          quotedEnd;
      }
      if (
        lastLine === quotedEnd &&
        lastLine < limit &&
        /:$/u.test(file.paragraphs[lastLine]!.text)
      ) {
        while (lastLine < limit) {
          const row = file.paragraphs[lastLine + 1]!;
          if (!row.table || registerRow(row)) break;
          lastLine++;
        }
      }
      placed.push({ ...item, file, lineStarts: starts, firstLine, quotedEnd, limit, lastLine });
    });
  }

  const instructions: CutInstruction[] = [];
  for (const item of placed) {
    const { file, entry, firstLine, lineStarts: starts } = item;
    const { lastLine, possibleContinuation, continuation, interruptedArticle } = boundedEnd(
      item,
      domain
    );
    const split = splitInstruction(file.paragraphs.slice(firstLine, lastLine + 1), {
      title: entry.title,
    });
    if (split.articles.length === 0) {
      unreadOf(item, 'no_articles');
      continue;
    }
    split.body.blocks = split.body.blocks.flatMap(splitLongHeading);
    const parsed = instructionBodySchema.safeParse(split.body);
    if (!parsed.success) {
      const oversized = parsed.error.issues.find((issue) => issue.code === 'too_big');
      if (oversized?.path[2] === 'text') unreadOf(item, 'heading_too_long');
      else if (oversized?.path[2] === 'paragraphs') unreadOf(item, 'paragraph_too_long');
      else if (split.articles.length > maxInstructionArticles) unreadOf(item, 'too_many_articles');
      else if (bodyCharacters(split.body) > maxInstructionCharacters)
        unreadOf(item, 'body_too_long');
      else unreadOf(item, 'invalid_text');
      continue;
    }
    const end = lastLine + 1 < starts.length ? starts[lastLine + 1]! - 1 : file.text.length;
    instructions.push({
      ...(continuation &&
      split.articles.at(-1)!.sourceNumber === continuation.articles[0]!.number - 1
        ? { continuation }
        : {}),
      key: item.key,
      file: file.path,
      number: entry.number,
      title: entry.title,
      category: entry.category,
      location: {
        file: file.scannedParagraphs?.get(firstLine) ?? file.path,
        start: starts[firstLine]!,
        end,
        firstParagraph: firstLine,
        lastParagraph: lastLine,
      },
      body: split.body,
      articles: split.articles,
      flags: [
        ...(file.scannedParagraphs &&
        Array.from(file.scannedParagraphs.keys()).some((at) => at >= firstLine && at <= lastLine)
          ? [{ kind: 'scan_transcript' as const }]
          : []),
        ...(interruptedArticle || file.gaps?.has(firstLine) || file.gaps?.has(lastLine + 1)
          ? [{ kind: 'excluded_passage' as const }]
          : []),
        ...(possibleContinuation ? [{ kind: 'possible_continuation' as const }] : []),
        ...(item.quotedEnd === null || lastLine < item.lastLine
          ? [{ kind: 'end_not_found' as const }]
          : []),
        ...(item.quotedEnd !== null && lastLine === item.lastLine && lastLine > item.quotedEnd
          ? [{ kind: 'end_extended' as const }]
          : []),
        ...split.flags,
      ],
    });
  }
  const order = new Map(keyed.map(({ key }, index) => [key, index]));
  unread.sort((a, b) => order.get(a.key)! - order.get(b.key)!);
  return { instructions, unread };
}
