import {
  capitalized,
  countOf,
  type InstructionBody,
  instructionCategoriesByDomain,
  type InstructionCategory,
  type InstructionDomain,
  type InstructionEnding,
  type InstructionsPart as PartName,
  instructionWithEnding,
  isInstructionsPart,
  isOpenLibraryPartStatus,
  splitFlagMessages,
} from '@ssm-usor/contracts';

import type {
  ImportLibraryPart,
  ImportLibraryPartsResponse,
  InstructionsLibraryPart,
  InstructionsProposalInstructionsItem,
  InstructionsProposalPositionsItem,
  InstructionsProposalUnreadItem,
} from '@/api/generated/api';
import { dayMonthFormat } from '@/lib/dates';

export type LibraryPart = InstructionsLibraryPart;
export type LibraryPost = ImportLibraryPartsResponse['posts'][number];
export type ProposedInstruction = InstructionsProposalInstructionsItem;
export type ProposedPosition = InstructionsProposalPositionsItem;
export type PartStatus = LibraryPart['status'];
export type Choice = 'use_existing' | 'add_new';

export type InstructionChange = {
  included?: boolean;
  title?: string;
  category?: InstructionCategory;
  choice?: Choice;
  ending?: InstructionEnding;
  posts?: string[];
  body?: InstructionBody;
};

export function withChange<K extends keyof InstructionChange>(
  current: InstructionChange,
  key: K,
  value: InstructionChange[K] | undefined
): InstructionChange {
  const next = { ...current };
  if (value === undefined) delete next[key];
  else next[key] = value;
  return next;
}

export type LibraryChanges = { instructions: Record<string, InstructionChange> };

// The risk evaluations' part has a review of its own.
export const isInstructionsLibraryPart = (part: ImportLibraryPart): part is LibraryPart =>
  isInstructionsPart(part.part);

export const hasInstructionsParts = (parts: readonly { part: ImportLibraryPart['part'] }[]) =>
  parts.some((part) => isInstructionsPart(part.part));

export function partsNoun(parts: readonly { part: ImportLibraryPart['part'] }[]) {
  const names = [
    ...(hasInstructionsParts(parts) ? ['instrucțiunile proprii'] : []),
    ...(parts.some((part) => part.part === 'risk_evaluations') ? ['evaluările de risc'] : []),
  ];
  if (names.length === 0) return null;
  const text = names.join(' și ');
  return capitalized(text);
}

export const partOfDomain: Record<InstructionDomain, PartName> = {
  ssm: 'instructions_ssm',
  su: 'instructions_su',
};

export const partLabels: Record<PartName, string> = {
  instructions_ssm: 'IPSSM',
  instructions_su: 'IPSU',
};

export const partOrder: readonly PartName[] = ['instructions_ssm', 'instructions_su'];

export const statusLabels: Record<PartStatus, string> = {
  reading: 'Se citește',
  to_review: 'De verificat',
  nothing_new: 'Nimic nou',
  failed: 'Nu s-a putut citi',
  confirmed: 'Confirmat',
};

export const libraryDay = (iso: string) => dayMonthFormat.format(new Date(iso));

type PartTiming = { status: PartStatus; expiresAt: string | null };

export const isExpired = (part: PartTiming, now = Date.now()) =>
  part.status !== 'confirmed' && part.expiresAt !== null && Date.parse(part.expiresAt) <= now;

/** A part the member still has to confirm: neither confirmed nor past its 14 days. */
export const isOpenPart = (part: PartTiming, now = Date.now()) =>
  isOpenLibraryPartStatus(part.status) && !isExpired(part, now);

export const changesOf = (stored: LibraryPart['changes'] | undefined): LibraryChanges => ({
  instructions: (stored?.instructions ?? {}) as Record<string, InstructionChange>,
});

export const isReviewable = (status: PartStatus) =>
  status === 'to_review' || status === 'nothing_new';

export function defaultPosts(
  instruction: Pick<ProposedInstruction, 'posts'>,
  positionPosts: Record<string, string | null>
) {
  return [
    ...new Set(
      instruction.posts.flatMap((key) => (positionPosts[key] ? [positionPosts[key]] : []))
    ),
  ];
}

export type RowState = {
  instruction: ProposedInstruction;
  included: boolean;
  choice: Choice | null;
  choicePicked: boolean;
  ending: InstructionEnding;
  // Whether confirming takes the library's module as it is.
  usesLibrary: boolean;
  title: string;
  category: InstructionCategory;
  body: InstructionBody;
  posts: string[];
  edited: { title: boolean; category: boolean; body: boolean; posts: boolean };
};

export function rowState(
  proposed: ProposedInstruction,
  change: InstructionChange | undefined,
  positionPosts: Record<string, string | null>
): RowState {
  const instruction = instructionWithEnding(proposed, change?.ending);
  const choice = instruction.status === 'similar' ? (change?.choice ?? instruction.choice) : null;
  return {
    instruction,
    included: change?.included !== false,
    choice,
    choicePicked: change?.choice !== undefined,
    ending: change?.ending,
    usesLibrary:
      instruction.status === 'identical' ||
      (instruction.status === 'similar' && choice !== 'add_new'),
    title:
      instruction.status === 'identical' && instruction.match
        ? instruction.match.title
        : (change?.title ?? instruction.title),
    category: change?.category ?? instruction.category,
    body: change?.body ?? instruction.body,
    posts: change?.posts ?? defaultPosts(instruction, positionPosts),
    edited: {
      title: change?.title !== undefined && change.title !== instruction.title,
      category: change?.category !== undefined && change.category !== instruction.category,
      body: change?.body !== undefined,
      posts: change?.posts !== undefined,
    },
  };
}

export function instructionPending(
  row: RowState,
  postsById: ReadonlyMap<string, LibraryPost>,
  titleTaken: boolean
) {
  if (!row.included) return [];
  return [
    ...(titleTaken && !row.usesLibrary ? ['title'] : []),
    ...(row.instruction.continuation && !row.ending ? ['finalul instrucțiunii'] : []),
    ...(row.instruction.status === 'similar' && !row.choicePicked ? ['ce primesc posturile'] : []),
    ...(row.posts.some((post) => postsById.has(post)) ? [] : ['posturile']),
  ];
}

export const assignmentTitle = (row: RowState) =>
  row.usesLibrary && row.instruction.match ? row.instruction.match.title : row.title;

export type AssignmentGroup = { primary: RowState; rows: RowState[] };

// Confirmation unites the jobs of all rows that reuse one library module.
export function assignmentGroups(rows: RowState[]) {
  const groups = new Map<string, AssignmentGroup>();
  for (const row of rows) {
    if (!row.included) continue;
    const moduleId = row.usesLibrary && row.instruction.match?.moduleId;
    const key = moduleId ? 'library-' + moduleId : 'pack-' + row.instruction.key;
    const group = groups.get(key);
    if (!group) groups.set(key, { primary: row, rows: [row] });
    else if (
      row.instruction.status === 'identical' &&
      group.primary.instruction.status === 'similar'
    ) {
      group.primary = row;
      group.rows.unshift(row);
    } else group.rows.push(row);
  }
  return [...groups.values()];
}

export const samePostIds = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((id) => b.includes(id));

export const matchesPost = (id: string, post: LibraryPost) =>
  id === post.id || id === post.jobPositionId;

export const categoriesOf = (domain: InstructionDomain) => instructionCategoriesByDomain[domain];

export const instructionsLabel = (count: number) => countOf(count, 'instrucțiune', 'instrucțiuni');

export function identicalSentence(count: number) {
  return count === 1
    ? 'O instrucțiune din pachet este deja în biblioteca ta'
    : `${instructionsLabel(count)} din pachet sunt deja în biblioteca ta`;
}

const newLabel = (count: number) => (count === 1 ? 'una nouă' : countOf(count, 'nouă', 'noi'));

const similarLabel = (count: number) =>
  count === 1 ? 'una asemănătoare' : countOf(count, 'asemănătoare', 'asemănătoare');

export function partDescription(part: LibraryPart, clientConfirmed: boolean, now = Date.now()) {
  if (isExpired(part, now)) {
    return `A expirat pe ${libraryDay(part.expiresAt!)}, la 14 zile după crearea clientului.`;
  }
  switch (part.status) {
    case 'reading':
      return clientConfirmed
        ? 'Citirea instrucțiunilor este în lucru.'
        : 'Le citim din pachet. Verifici clientul între timp.';
    case 'failed':
      return part.failureReason ?? 'Citirea instrucțiunilor proprii s-a oprit.';
    case 'confirmed':
      return part.confirmedAt ? `Confirmate pe ${libraryDay(part.confirmedAt)}.` : 'Confirmate.';
    case 'nothing_new':
    case 'to_review': {
      const counts = part.counts ?? { identical: 0, similar: 0, new: 0, unread: 0 };
      if (
        part.status === 'to_review' &&
        counts.new === 0 &&
        counts.similar === 0 &&
        counts.identical > 0 &&
        counts.unread === 0
      )
        return 'Verifică dacă textul din bibliotecă acoperă toate punctele din document.';
      const asked = [
        ...(counts.new > 0 ? [newLabel(counts.new)] : []),
        ...(counts.similar > 0 ? [similarLabel(counts.similar)] : []),
      ];
      const unread =
        counts.unread === 1
          ? 'O instrucțiune necitită.'
          : `${instructionsLabel(counts.unread)} necitite.`;
      if (asked.length === 0 && counts.unread === 0)
        return 'Nimic nou: toate sunt deja în biblioteca ta.';
      const description = [
        asked.length > 0 && `${asked.join(' și ')}.`,
        counts.unread > 0 && unread,
        counts.identical > 0 && `${counts.identical} deja în bibliotecă.`,
      ]
        .filter(Boolean)
        .join(' ');
      return capitalized(description);
    }
  }
}

const unreadReasons: Record<InstructionsProposalUnreadItem['reason'], string> = {
  file_not_found: 'fișierul ei nu este în import',
  start_not_found: 'nu am putut găsi textul în document',
  no_articles: 'nu am găsit niciun articol în textul ei',
  too_many_articles:
    'textul selectat are peste 400 de articole. Verifică unde începe și unde se termină instrucțiunea',
  body_too_long:
    'textul selectat are peste 200.000 de caractere. Verifică unde începe și unde se termină instrucțiunea',
  heading_too_long:
    'un titlu de secțiune are peste 300 de caractere. Verifică dacă titlul cuprinde și text din articol',
  paragraph_too_long:
    'un paragraf are peste 20.000 de caractere. Verifică alineatele și rândurile de tabel din document',
  invalid_text: 'un caracter din text nu poate fi salvat. Verifică caracterele neobișnuite',
};

export const unreadReason = (reason: InstructionsProposalUnreadItem['reason']) =>
  unreadReasons[reason];

export const exceedsInstructionLimit = ({ reason }: InstructionsProposalUnreadItem) =>
  reason === 'too_many_articles' ||
  reason === 'body_too_long' ||
  reason === 'heading_too_long' ||
  reason === 'paragraph_too_long';

const endSentence = (text: string) => (/[.!?]$/u.test(text) ? text : `${text}.`);

function tableRowsLine(articles: readonly number[]) {
  const names = joinNames(
    articles.map((article, index) => `${index === 0 ? 'Art.' : 'art.'} ${article}`)
  );
  return articles.length === 1
    ? `${names} avea un tabel în document. L-am trecut ca text, cu celulele despărțite de o liniuță: verifică-l.`
    : `${names} aveau tabele în document. Le-am trecut ca text, cu celulele despărțite de o liniuță: verifică-le.`;
}

export function flagText(flag: ProposedInstruction['flags'][number]) {
  switch (flag.kind) {
    case 'no_numbering':
      return `${splitFlagMessages.no_numbering}: am făcut câte un articol din fiecare paragraf.`;
    case 'no_articles':
      return `${splitFlagMessages.no_articles}.`;
    case 'text_before_first_article':
      return `${splitFlagMessages.text_before_first_article}.`;
    case 'table_row':
      return tableRowsLine([flag.article]);
    case 'empty_article':
      return `Art. ${flag.number} din pachet nu are text, poate doar o imagine, și nu a fost preluat. Articolele de după el au aici numărul cu unu mai mic.`;
    case 'scan_transcript':
      return 'Text transcris dintr-o imagine. Compară fiecare articol cu pagina scanată înainte de confirmare.';
    case 'end_not_found':
      return 'Verifică în document unde se termină instrucțiunea și corectează textul dacă e nevoie.';
    case 'excluded_passage':
      return 'Am lăsat deoparte un pasaj care pare să țină de altă firmă. Un articol poate fi incomplet. Verifică instrucțiunea în document înainte să confirmi.';
    case 'possible_continuation':
      return 'În document urmează și alte puncte numerotate. Verifică dacă fac parte din instrucțiune înainte să confirmi.';
    case 'end_extended':
      return 'Sfârșitul citat apare și în interiorul instrucțiunii, așa că textul merge până la instrucțiunea următoare.';
    case 'client_name':
      return `Textul numește clientul ${endSentence(flag.name)} Instrucțiunea se aplică și altor clienți.`;
  }
}

// The splitter flags every table row; one line per instruction names the articles they went into.
export function flagLines(flags: readonly ProposedInstruction['flags'][number][]) {
  const rows = flags.flatMap((flag) => (flag.kind === 'table_row' ? [flag.article] : []));
  const articles = [...new Set(rows)];
  const lines = [...new Set(flags.filter((flag) => flag.kind !== 'table_row').map(flagText))];
  if (articles.length > 0) lines.unshift(tableRowsLine(articles));
  return lines;
}

export function sourceArticles(numbers: readonly (number | null)[]) {
  const ranges: string[] = [];
  for (let index = 0; index < numbers.length; index++) {
    const start = numbers[index];
    if (start === null || start === undefined) continue;
    let end = start;
    while (numbers[index + 1] === end + 1) {
      end++;
      index++;
    }
    ranges.push(start === end ? String(start) : `${start}–${end}`);
  }
  if (!ranges.length) return 'Fără numerotare';
  return `Art. ${ranges.join(', ')}${numbers.includes(null) ? ' și text fără număr' : ''}`;
}

export function undecidedReasons(
  position: ProposedPosition,
  titleOf: (key: string) => string | undefined
): string[] {
  if (position.resolution.kind === 'resolved') {
    return position.clientPost === null
      ? ['Postul din tematică nu se potrivește cu niciunul dintre posturile clientului.']
      : [];
  }
  const reasons = position.resolution.reasons.map((reason) => {
    switch (reason.kind) {
      case 'number_twice': {
        const where =
          reason.scope.kind === 'main'
            ? 'în document'
            : reason.scope.kind === 'own'
              ? `în blocul ${reason.scope.number}`
              : `în ${reason.scope.file}`;
        return `Art. ${reason.number} apare în mai multe locuri ${where}. Verifică la care se referă tematica.`;
      }
      case 'cuts_instruction': {
        const title = titleOf(reason.instruction);
        return title
          ? `Nu putem confirma că intervalul citat acoperă toată instrucțiunea „${title}”.`
          : 'Nu putem confirma că intervalul citat acoperă toată instrucțiunea.';
      }
      case 'number_shared':
        return `Mai multe instrucțiuni au numărul ${reason.number}.`;
      case 'missing_reference':
        return `Tematica citează ${reason.reference}, care nu este în pachet.`;
      case 'unread_citation':
        return `Nu am putut citi citarea din tematică: „${reason.citation}”.`;
    }
  });
  return reasons.length > 0
    ? [...new Set(reasons)]
    : ['Citarea din tematică nu ne-a spus ce instrucțiuni ia.'];
}

export function undecidedPositions(positions: readonly ProposedPosition[]) {
  return positions.filter(
    (position) => position.resolution.kind === 'undecided' || position.clientPost === null
  );
}

/** The posts an instruction can go on: once the client is confirmed, only those it kept. */
export const pickablePosts = (posts: readonly LibraryPost[], clientConfirmed: boolean) =>
  clientConfirmed ? posts.filter((post) => post.jobPositionId !== null) : [...posts];

/** A row names a post by its id or, once the client is confirmed, by its job position's. */
export function postsByReference(posts: readonly LibraryPost[]) {
  const byReference = new Map(posts.map((post) => [post.id, post]));
  for (const post of posts) {
    if (post.jobPositionId) byReference.set(post.jobPositionId, post);
  }
  return byReference;
}

export function joinNames(names: readonly string[]) {
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} și ${names.at(-1)}`;
}

// The viewer marks a quote, not a range, so the cut is shown by where it starts.
export function instructionSources(instruction: ProposedInstruction) {
  const quote = sourceQuote(instruction.body);
  return [instruction.location, ...(instruction.otherLocations ?? [])].map(({ file }) => ({
    file,
    quote,
  }));
}

export function sourceQuote(body: InstructionBody) {
  const first = body.blocks.find((block) => block.kind === 'article');
  const text = first?.kind === 'article' ? first.paragraphs[0]! : '';
  return text.split(/\s+/u).slice(0, 30).join(' ');
}

export type ConfirmSummary = { created: number; used: number; posts: number };

/** `posts` holds the posts confirming applies to, by `postsByReference`. */
export function confirmSummary(
  instructions: readonly ProposedInstruction[],
  changes: LibraryChanges,
  positionPosts: Record<string, string | null>,
  posts: ReadonlyMap<string, LibraryPost>
): ConfirmSummary {
  const summary = { created: 0, used: 0, posts: new Set<string>() };
  for (const instruction of instructions) {
    const row = rowState(instruction, changes.instructions[instruction.key], positionPosts);
    if (!row.included) continue;
    if (row.usesLibrary) summary.used += 1;
    else summary.created += 1;
    for (const reference of row.posts) {
      const post = posts.get(reference);
      if (post) summary.posts.add(post.id);
    }
  }
  return { created: summary.created, used: summary.used, posts: summary.posts.size };
}
