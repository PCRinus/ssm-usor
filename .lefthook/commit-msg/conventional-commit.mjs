import console from 'node:console';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import process from 'node:process';

const types = [
  'feat',
  'fix',
  'refactor',
  'test',
  'docs',
  'chore',
  'ci',
  'perf',
  'style',
  'build',
  'copy',
  'revert',
];
const scope = '[a-z0-9]+(?:-[a-z0-9]+)*';
const prefix = new RegExp(`^(?:${types.join('|')})(?:\\(${scope}(?:, ?${scope})*\\))?!?: \\S`);

export function validCommitMessage(message) {
  const subject = message.split(/\r?\n/).find((line) => line.trim());
  return !!subject && prefix.test(subject) && !subject.trimEnd().endsWith('.');
}

if (import.meta.main) {
  const file = process.argv[2];
  const merging = existsSync(join(dirname(file), 'MERGE_HEAD'));
  if (!merging && !validCommitMessage(readFileSync(file, 'utf8'))) {
    console.error(
      `Use "type(scope): description" or "type: description" without a trailing period.
Use lowercase words separated by hyphens in each scope.
Allowed types: ${types.join(', ')}
Example: fix(import): keep internal chapters when splitting instructions`
    );
    process.exitCode = 1;
  }
}
