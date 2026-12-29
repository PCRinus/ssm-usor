import { trainingMonths } from '@ssm-usor/contracts';

import { listed } from '../../lib/romanian';

/** Where each chapter's first article falls in a document's one numbered list of articles. */
export type ChapterStructure = { chapterStarts: readonly number[]; articleCount: number };

// Each is held to its template by scripts/lib/template-facts.test.ts.
export const ownInstructionsChapters: ChapterStructure = {
  chapterStarts: [1, 10, 45, 47, 57, 64, 96, 160, 180, 195, 236, 256],
  articleCount: 290,
};

export const generalTrainingChapters: ChapterStructure = {
  chapterStarts: [1, 7, 14, 16, 28, 82, 98, 110, 122, 153, 212, 237, 271, 281, 294, 303, 328],
  articleCount: 328,
};

export const fireOwnInstructionsChapters: ChapterStructure = {
  chapterStarts: [
    1, 7, 15, 65, 70, 74, 77, 92, 105, 119, 121, 130, 131, 140, 147, 150, 153, 215, 236, 241, 242,
    246, 253,
  ],
  articleCount: 257,
};

export const monthNames = [
  'ianuarie',
  'februarie',
  'martie',
  'aprilie',
  'mai',
  'iunie',
  'iulie',
  'august',
  'septembrie',
  'octombrie',
  'noiembrie',
  'decembrie',
] as const;

/** The months decision 1.9 plans its checks in; held to it by scripts/lib/template-facts.test.ts. */
export const fireControlMonths = {
  quarterly: [3, 6, 9, 12],
  weighing: [6, 12],
  yearly: [1],
} as const;

export type ArticleRange = { from: number; to: number };

export function dealChapters(document: ChapterStructure, sessions: number): ArticleRange[] {
  const { chapterStarts, articleCount } = document;
  const chapters = chapterStarts.length;
  if (!Number.isInteger(sessions) || sessions < 1 || sessions > chapters) {
    throw new RangeError(`Between 1 and ${chapters} training sessions, not ${sessions}.`);
  }
  const articlesBefore = [...chapterStarts.map((start) => start - 1), articleCount];
  const articlesIn = (first: number, last: number) =>
    articlesBefore[last + 1]! - articlesBefore[first]!;

  const smallestLargest: number[][] = Array.from({ length: chapters }, () => []);
  for (let first = chapters - 1; first >= 0; first -= 1) {
    smallestLargest[first]![1] = articlesIn(first, chapters - 1);
    for (let groups = 2; groups <= Math.min(sessions, chapters - first); groups += 1) {
      let best = Infinity;
      for (let last = first; last <= chapters - groups; last += 1) {
        const largest = Math.max(articlesIn(first, last), smallestLargest[last + 1]![groups - 1]!);
        best = Math.min(best, largest);
      }
      smallestLargest[first]![groups] = best;
    }
  }

  // Of the equally even deals, the one that cuts earliest, so that a document always deals the same.
  const ranges: ArticleRange[] = [];
  let first = 0;
  for (let groups = sessions; groups >= 1; groups -= 1) {
    let last = chapters - 1;
    if (groups > 1) {
      last = first;
      while (
        Math.max(articlesIn(first, last), smallestLargest[last + 1]![groups - 1]!) >
        smallestLargest[first]![groups]!
      ) {
        last += 1;
      }
    }
    ranges.push({ from: chapterStarts[first]!, to: articlesBefore[last + 1]! });
    first = last + 1;
  }
  return ranges;
}

export type CitedModule = { title: string; articleCount: number };

export const articles = (from: number, to: number) =>
  from === to ? `Art.\u00a0${from}` : `Art.\u00a0${from}\u00a0–\u00a0${to}`;

// A file without a numbered list counts no articles, and "Art. 1 – 0" would cite nothing.
export const citation = (module: CitedModule) =>
  module.articleCount > 0
    ? `I.P.S.S.M. ${module.title}, ${articles(1, module.articleCount)}`
    : `I.P.S.S.M. ${module.title}`;

export type TrainingSession = { month: string; content: string; duration: string };

export function trainingSessions({
  firstMonth,
  intervalMonths,
  periodicTrainingMinutes,
  modules,
}: {
  firstMonth: number;
  intervalMonths: number;
  periodicTrainingMinutes: number;
  modules: readonly CitedModule[];
}): TrainingSession[] {
  const months = trainingMonths(firstMonth, intervalMonths);
  const ranges = dealChapters(ownInstructionsChapters, months.length);
  return months.map((month, index) => {
    const range = ranges[index]!;
    const parts = [`I.P.S.S.M. ${articles(range.from, range.to)}`, ...modules.map(citation)];
    return {
      month: monthNames[month - 1]!.toLocaleUpperCase('ro'),
      content: parts.join('; '),
      duration: `${periodicTrainingMinutes} min`,
    };
  });
}

/** "S.C. SSM S.R.L. – Dan MARIN": the provider through its specialist. */
export const providerTrainer = (provider: string, specialist: string) =>
  `${provider.trim()} – ${specialist.trim()}`;

/**
 * At least one name. `space` joins the words of "loc de muncă": a no-break one by default, for
 * a line that ends on them and would otherwise leave "muncă" alone on the last line.
 */
export function workplaceManagersTrainer(names: readonly string[], space = '\u00a0') {
  return names.length === 1
    ? `${names[0]} – conducătorul locului${space}de${space}muncă`
    : `${listed(names)} – conducătorii locurilor${space}de${space}muncă`;
}

export function themeIntervalLabel(months: number | null) {
  if (months === null) return '—';
  return months === 1 ? '1 LUNĂ' : `${months} LUNI`;
}

export type OwnInstructionsRevision = {
  revisionId: string;
  revisionNumber: number;
  /** In the revision's annex order. */
  annexes: { moduleId: string; versionId: string; title: string; articleCount: number }[];
};

export type ThemesContext = {
  /** Never printed: what makes the themes out of date when the own instructions change. */
  ownInstructionsRevision: { id: string; number: number; versionIds: string[] };
  annexTitles: string;
  hasAnnexes: boolean;
  positions: {
    name: string;
    /** Where the post works, or the client's name for a post without a work zone. */
    workZone: string;
    trainer: string;
    modules: { citation: string }[];
    intervalLabel: string;
    sessions: TrainingSession[];
  }[];
};

// A module the revision does not annex waits for the own instructions to be generated again.
export function trainingThemes({
  ownInstructions,
  positions,
  firstMonth,
  periodicTrainingMinutes,
}: {
  ownInstructions: OwnInstructionsRevision;
  positions: readonly {
    name: string;
    workZone: string;
    /** Null for a category the client does not train. */
    intervalMonths: number | null;
    moduleIds: readonly string[];
    /** As the block prints it, „Instruire efectuată de”. */
    trainer: string;
  }[];
  firstMonth: number;
  periodicTrainingMinutes: number;
}): ThemesContext {
  const annexes = ownInstructions.annexes.map((annex) => ({
    ...annex,
    title: annex.title.trim(),
  }));
  return {
    ownInstructionsRevision: {
      id: ownInstructions.revisionId,
      number: ownInstructions.revisionNumber,
      // A draft generated again keeps its id; new module versions still date the themes.
      versionIds: ownInstructions.annexes.map((annex) => annex.versionId),
    },
    annexTitles:
      annexes.length === 0 ? '—' : annexes.map((annex) => `I.P.S.S.M. ${annex.title}`).join('; '),
    hasAnnexes: annexes.length > 0,
    positions: positions.map((position) => {
      const modules = annexes.filter((annex) => position.moduleIds.includes(annex.moduleId));
      return {
        name: position.name.trim(),
        workZone: position.workZone,
        trainer: position.trainer,
        modules: modules.map((module) => ({ citation: citation(module) })),
        intervalLabel: themeIntervalLabel(position.intervalMonths).toLocaleLowerCase('ro'),
        sessions:
          position.intervalMonths === null
            ? []
            : trainingSessions({
                firstMonth,
                intervalMonths: position.intervalMonths,
                periodicTrainingMinutes,
                modules,
              }),
      };
    }),
  };
}
