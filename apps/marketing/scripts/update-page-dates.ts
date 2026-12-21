import console from 'node:console';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { todayInRomania } from '../src/components/extinguishers/maintenance';
import { datedPages, pageDatesFile, readPageDates } from './lib/builtSite';
import { pageDateProblems, refreshPageDates } from './lib/pageDates';

const saved = readPageDates();
const fingerprints = datedPages(fileURLToPath(new URL('../dist/', import.meta.url)));
const changes = pageDateProblems(saved, fingerprints);

writeFileSync(
  pageDatesFile,
  `${JSON.stringify(refreshPageDates(saved, fingerprints, todayInRomania()), null, 2)}\n`
);
console.log(changes.length ? changes.join('\n') : 'Every page keeps its date.');
