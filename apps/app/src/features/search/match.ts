import { searchTerms } from '@ssm-usor/contracts';

export interface MatchableItem {
  label: string;
  keywords?: readonly string[];
}

// Mid-word matches of one or two letters are mostly noise ("ab" in "Tabelul").
const shortTerm = 3;

function termRank(term: string, label: string, labelWords: string[], keywords: string[][]) {
  if (label.startsWith(term)) return 0;
  if (labelWords.some((word) => word.startsWith(term))) return 1;
  if (term.length >= shortTerm && label.includes(term)) return 2;
  const keywordWords = keywords.flat();
  if (keywordWords.some((word) => word.startsWith(term))) return 3;
  if (term.length >= shortTerm && keywords.some((words) => words.join(' ').includes(term))) {
    return 3;
  }
  return undefined;
}

export function matchStaticItems<Item extends MatchableItem>(
  items: readonly Item[],
  query: string,
  limit: number
): Item[] {
  const terms = searchTerms(query);
  if (terms.length === 0) return [];

  const ranked: { item: Item; rank: number; length: number; index: number }[] = [];
  items.forEach((item, index) => {
    const labelWords = searchTerms(item.label);
    const label = labelWords.join(' ');
    const keywords = (item.keywords ?? []).map(searchTerms);
    let rank = 0;
    for (const term of terms) {
      const termRanked = termRank(term, label, labelWords, keywords);
      if (termRanked === undefined) return;
      rank += termRanked;
    }
    ranked.push({ item, rank, length: label.length, index });
  });

  return ranked
    .sort((a, b) => a.rank - b.rank || a.length - b.length || a.index - b.index)
    .slice(0, limit)
    .map(({ item }) => item);
}
