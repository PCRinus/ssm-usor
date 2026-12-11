import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename } from 'node:path';

import { renderDocument, TemplateError } from '../src/render';
import { signingTypeKeys } from '../src/signing';
import { dutiesAcknowledgementTypeKey } from '../src/ssm-duties';
import { manifestEntries, templateSets } from '../src/template-store';
import { testSheetTypeKey } from '../src/test-sheet';
import { workAccidentTypeKeys } from '../src/work-accidents';
import { workerRiskFactorSheetTypeKey } from '../src/worker-risk-factor-sheets';
import { dutiesAcknowledgementSamples } from './duties-acknowledgement-samples';
import { fiamSamples } from './fiam-samples';
import {
  type KnowledgeTestCode,
  knowledgeTestData,
  knowledgeTestTemplates,
} from './knowledge-test-samples';
import { setSamples } from './set-samples';
import { signingAgreementSamples } from './signing-samples';
import { testSheetSamples } from './test-sheet-samples';
import { trainingSheetSamples } from './training-sheet-samples';
import { workAccidentSamples } from './work-accident-samples';
import { workerRiskFactorSheetSamples } from './worker-risk-factor-sheet-samples';

export interface PreviewDocument {
  /** The template's file name, without its folder. */
  name: string;
  path: string;
  label: string;
  docx: Uint8Array;
}

export interface PreviewDocuments {
  documents: PreviewDocument[];
  /** A sample a template asks a field of that the sample does not give, with the reason. */
  skipped: string[];
}

type Sample = { label: string; data: Record<string, unknown> };

const perCaseSamples = new Map<string, () => Sample[]>([
  ...Object.values(workAccidentTypeKeys).map((typeKey) => [typeKey, workAccidentSamples] as const),
  ...Object.entries(fiamSamples).map(
    ([typeKey, data]) => [typeKey, () => [{ label: 'sample', data }]] as const
  ),
]);

export function previewDocuments(templates: URL): PreviewDocuments {
  const entries = manifestEntries(templates);
  const caseEntries = entries.filter((entry) => entry.perCase);
  const caseTypes = new Map(caseEntries.map((entry) => [entry.path, entry.typeKey]));
  const setFiles = templateSets
    .filter(({ set }) => set !== 'other')
    .filter(({ folder }) => existsSync(new URL(folder, templates)))
    .flatMap(({ folder }) =>
      readdirSync(new URL(folder, templates))
        .filter((file) => file.endsWith('.docx'))
        .map((name) => `${folder}${name}`)
    );
  const files = new Set([...setFiles, ...caseTypes.keys()]);
  const ownSamples = new Map<string, Sample[]>(
    entries
      .filter((entry) => entry.perEmployee)
      .map((entry) => [
        entry.path,
        entry.typeKey === signingTypeKeys.agreement
          ? signingAgreementSamples()
          : entry.typeKey === dutiesAcknowledgementTypeKey
            ? dutiesAcknowledgementSamples()
            : entry.typeKey === testSheetTypeKey
              ? testSheetSamples()
              : entry.typeKey === workerRiskFactorSheetTypeKey
                ? workerRiskFactorSheetSamples()
                : trainingSheetSamples(entry.typeKey.endsWith('_su') ? 'su' : 'ssm'),
      ])
  );
  const knowledgeTestCodes = new Map(
    (Object.entries(knowledgeTestTemplates) as [KnowledgeTestCode, string][]).map(
      ([code, file]) => [file, code]
    )
  );
  const documents: PreviewDocument[] = [];
  const skipped: string[] = [];
  for (const path of files) {
    const caseType = caseTypes.get(path);
    const samples =
      caseType === undefined
        ? (ownSamples.get(path) ?? setSamples)
        : perCaseSamples.get(caseType)?.();
    if (!samples) continue;
    const name = basename(path);
    const template = new Uint8Array(readFileSync(new URL(path, templates)));
    const testCode = knowledgeTestCodes.get(path);
    for (const { label, data } of samples) {
      const merged = testCode
        ? { ...data, ...knowledgeTestData(testCode, label === 'long' ? 12 : 10) }
        : data;
      try {
        documents.push({ name, path, label, docx: renderDocument(template, merged) });
      } catch (error) {
        if (!(error instanceof TemplateError)) throw error;
        skipped.push(`${name} (${label}): ${error.message}`);
      }
    }
  }
  return { documents, skipped };
}
