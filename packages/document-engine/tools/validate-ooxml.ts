// pnpm --filter @ssm-usor/document-engine validate-ooxml [folder]
//
// Validate the occupational safety set and the case documents with Microsoft's Word schema
// (tools/ooxml, in a .NET container).
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { appendAnnexes, renderAnnex } from '../src/annex';
import { renderDocument } from '../src/render';
import { manifestEntries, templatesUrl } from '../src/template-store';
import { ssmAnnexData, ssmAnnexSample } from './annex-samples';
import { previewDocuments } from './preview-samples';
import { setSamples } from './set-samples';

const image = 'mcr.microsoft.com/dotnet/sdk:8.0';
const out = process.argv[2] ?? mkdtempSync(join(tmpdir(), 'ooxml-'));
const templates = fileURLToPath(templatesUrl);
const templatesToValidate = new Set([
  ...readdirSync(templates).filter((name) => name.endsWith('.docx')),
  ...manifestEntries()
    .filter((entry) => entry.perCase)
    .map((entry) => entry.path),
]);

function save(path: string, docx: Uint8Array) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, docx);
}

for (const path of templatesToValidate)
  save(join(out, 'templates', path), readFileSync(join(templates, path)));
for (const { path, label, docx } of previewDocuments(templatesUrl).documents) {
  if (templatesToValidate.has(path))
    save(join(out, 'merged', `${path.replace(/\.docx$/, '')}.${label}.docx`), docx);
}
const annex = renderAnnex('ssm', ssmAnnexSample, ssmAnnexData);
save(join(out, 'merged', 'annex.ssm.docx'), annex);
for (const { label, data } of setSamples) {
  const common = renderDocument(readFileSync(join(templates, '3.1_own_instructions.docx')), data);
  writeFileSync(
    join(out, 'merged', `3.1_own_instructions.${label}.with-annex.docx`),
    appendAnnexes(common, [annex])
  );
}

const validator = fileURLToPath(new URL('./ooxml/', import.meta.url));
const run = spawnSync(
  'docker',
  [
    'run',
    '--rm',
    '-v',
    `${validator}:/src:ro`,
    '-v',
    `${out}:/docs:ro`,
    '-v',
    'ssm-usor-ooxml-nuget:/root/.nuget/packages',
    image,
    'sh',
    '-c',
    'cp -r /src /tmp/validate && cd /tmp/validate && dotnet run -c Release -- /docs',
  ],
  { stdio: 'inherit' }
);
console.log(`Checked the files in ${out}.`);
process.exit(run.status ?? 1);
