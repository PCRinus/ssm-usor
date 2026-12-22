import console from 'node:console';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import process from 'node:process';

import { ArticleError, collectTopics, readArticles } from './lib/articles';
import {
  brokenLinks,
  builtTextFiles,
  leakedMetadata,
  missingAnchors,
  readBuiltText,
} from './lib/build';
import { distDirectory, docsDirectory } from './lib/paths';

try {
  const articles = readArticles(docsDirectory);
  const topics = collectTopics(articles);
  const files = builtTextFiles(distDirectory);
  const pages = new Map(
    files
      .filter((file) => file.endsWith(`${sep}index.html`))
      .map((file) => {
        const path = relative(distDirectory, dirname(file)).split(sep).join('/');
        return [path ? `/${path}/` : '/', readFileSync(file, 'utf8')];
      })
  );
  const problems = [
    ...brokenLinks(
      pages,
      (path) => statSync(join(distDirectory, path), { throwIfNoEntry: false })?.isFile() ?? false
    ),
    ...missingAnchors(topics, (path) => {
      const file = join(distDirectory, path, 'index.html');
      return existsSync(file) ? readFileSync(file, 'utf8') : undefined;
    }),
    ...leakedMetadata(
      articles,
      files.map((file) => ({
        name: relative(distDirectory, file),
        text: readBuiltText(file),
      }))
    ),
  ];
  if (problems.length) {
    console.error(`The built help site does not match its articles:\n${problems.join('\n')}`);
    process.exitCode = 1;
  } else {
    console.log(
      `Checked the help topics (${Object.keys(topics).length}) and the links between ${pages.size} pages.`
    );
  }
} catch (error) {
  if (!(error instanceof ArticleError)) throw error;
  console.error(`The help articles' topics are not valid:\n${error.message}`);
  process.exitCode = 1;
}
