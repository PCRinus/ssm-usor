import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { renderDocument } from '../src/render';
import { templatesUrl } from '../src/template-store';
import { convert, converter } from '../src/test/converter';
import { fiamSamples } from './fiam-samples';

const destination = process.argv[2];
if (!destination || !converter)
  throw new Error('Provide an output directory and set GOTENBERG_URL.');
await mkdir(destination, { recursive: true });

for (const [typeKey, data] of Object.entries(fiamSamples)) {
  const name = `${typeKey}.docx`;
  const template = await readFile(new URL(`case/${name}`, templatesUrl));
  const pdf = await convert(renderDocument(template, data));
  await writeFile(join(destination, `${typeKey}.pdf`), pdf);
}
