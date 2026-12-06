import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

type Rule = { find: string; replace: string } | { pattern: string; replace: string };

const wording = JSON.parse(readFileSync(new URL('wording.ro.json', import.meta.url), 'utf8')) as {
  words: Record<string, string>;
  context: Rule[];
  restore: Rule[];
};

const applied = (text: string, rule: Rule) =>
  'find' in rule
    ? text.replaceAll(rule.find, rule.replace)
    : text.replace(new RegExp(rule.pattern, 'gu'), rule.replace);

// The order and the word rule of `wording_replacements` in import_templates.py, which imports
// LibreOffice's modules and so cannot be tested on its own.
function wordingPass(text: string) {
  let result = wording.context.reduce(applied, text);
  for (const [source, target] of Object.entries(wording.words)) {
    for (const [find, replace] of [
      [source, target],
      [source.toUpperCase(), target.toUpperCase()],
    ] as const) {
      result = applied(result, {
        pattern: `(?<![\\p{L}{])(?<![A-Za-z]\\.)${find}(?![\\p{L}}])(?!\\.[A-Za-z])`,
        replace,
      });
    }
  }
  return wording.restore.reduce(applied, result);
}

describe("the import's wording pass", () => {
  // Some 5,600 patterns compiled one by one, as the import runs them: about a second alone, past
  // the default five under a full turbo run.
  it('keeps the ordinal "a doua" while it spells the number "două"', { timeout: 30_000 }, () => {
    expect(wordingPass('A doua oară, după doua ore, a doua victimă; A DOUA ZI, DOUA ORE')).toBe(
      'A doua oară, după două ore, a doua victimă; A DOUA ZI, DOUĂ ORE'
    );
  });
});
