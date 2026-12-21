import console from 'node:console';
import { globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import { metaDescriptionProblem } from './lib/metaDescriptions';

const dist = fileURLToPath(new URL('../dist/', import.meta.url));
const pages = globSync('**/*.html', { cwd: dist });
const problems = pages.flatMap((page) => {
  const problem = metaDescriptionProblem(readFileSync(join(dist, page), 'utf8'));
  return problem ? [`${page} ${problem}`] : [];
});

if (!pages.length) {
  console.error('The marketing build has no pages to check.');
  process.exitCode = 1;
} else if (problems.length) {
  console.error(`The built marketing pages have invalid descriptions:\n${problems.join('\n')}`);
  process.exitCode = 1;
} else {
  console.log(`Checked the meta descriptions of the built pages (${pages.length}).`);
}
