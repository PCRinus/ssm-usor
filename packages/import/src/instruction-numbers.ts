const romanValues: Record<string, number> = { i: 1, v: 5, x: 10, l: 50, c: 100 };

export function roman(word: string) {
  if (!/^[ivxlc]+$/u.test(word)) return null;
  let total = 0;
  for (let index = 0; index < word.length; index++) {
    const value = romanValues[word[index]!]!;
    const next = romanValues[word[index + 1] ?? ''] ?? 0;
    total += value < next ? -value : value;
  }
  return total;
}
