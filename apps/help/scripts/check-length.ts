import { execFileSync } from 'node:child_process';
import console from 'node:console';
import { appendFileSync } from 'node:fs';
import { relative, sep } from 'node:path';
import process from 'node:process';

import { lengthAnnotation, lengthSummary, longTexts } from './lib/length';
import { docsDirectory, repositoryRoot } from './lib/paths';

const git = (...args: string[]) =>
  execFileSync('git', args, { cwd: repositoryRoot, encoding: 'utf8' });

// Only ever a warning: a legal procedure or a long form may need the room (ADR 028).
try {
  const base = process.argv[2];
  if (!base) throw new Error('Pass the commit to compare with, such as HEAD^1.');
  const from = git('merge-base', base, 'HEAD').trim();
  const docs = relative(repositoryRoot, docsDirectory).split(sep).join('/');
  const changes = git('diff', '--name-status', '--find-renames', '-z', from, 'HEAD', '--', docs)
    .split('\0')
    .filter(Boolean);
  const texts = [];
  while (changes.length) {
    const status = changes.shift() ?? '';
    const oldFile = changes.shift() ?? '';
    const file = status.startsWith('R') ? (changes.shift() ?? '') : oldFile;
    if (status === 'D' || !/\.mdx?$/.test(file)) continue;
    const before = status === 'A' ? '' : git('show', `${from}:${oldFile}`);
    texts.push(...longTexts(file, before, git('show', `HEAD:${file}`)));
  }
  for (const text of texts) console.log(lengthAnnotation(text));
  const summary = process.env.GITHUB_STEP_SUMMARY;
  if (summary && texts.length) appendFileSync(summary, lengthSummary(texts));
  if (!texts.length) console.log('This change makes no help article too long.');
} catch (error) {
  console.log(
    `::warning title=Help length check did not run::${error instanceof Error ? error.message : String(error)}`
  );
}
