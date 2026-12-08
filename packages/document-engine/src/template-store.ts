import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import {
  type Citation,
  templateCitations,
  type TemplateSet,
  type TemplateSource,
} from './citations';
import type { ResolvedLegalChange, TemplateChange } from './template-change';

// The tests check an edited copy of the folder when DOCUMENT_TEMPLATES_DIR names one, as the
// replacement of a quote does before its pull request is opened (ADR 017).
const override = process.env.DOCUMENT_TEMPLATES_DIR;
export const templatesUrl = override
  ? pathToFileURL(`${resolve(override)}/`)
  : new URL('../templates/', import.meta.url);

export const templateSets = [
  { set: 'ssm', folder: '' },
  { set: 'fire', folder: 'fire/' },
  { set: 'other', folder: 'other/' },
] as const satisfies readonly { set: TemplateSet; folder: string }[];

export interface ManifestEntry {
  /** Absent on a template that belongs to no set (see `belongsToSet`). */
  number?: string;
  stage?: number;
  perEmployee?: true;
  /** A document of an accident case (ADR 050), drafted for the case, not for the client's set. */
  perCase?: true;
  /** The provider's document the template was imported from. */
  original?: string;
  originals?: string[];
  typeKey: string;
  title: string;
  /** The file's name in its set's folder. */
  file: string;
  /** Required of every entry; absent only in a broken manifest, which the manifest tests name. */
  change?: Omit<TemplateChange, 'resolves'> & { resolves?: ResolvedLegalChange[] };
}

/**
 * Whether the template is one of its set's documents. A per-employee sheet (ADR 021) and a
 * document of an accident case (ADR 050) sit in a set's folder and are registered with it, but
 * are never generated with the set.
 */
export const belongsToSet = (entry: ManifestEntry) => !entry.perEmployee && !entry.perCase;

export interface TemplateEntry extends ManifestEntry {
  set: TemplateSet;
  /** The file's path in the templates folder: "fire/1.1_fire_decision_organization.docx". */
  path: string;
}

const listedResolves = ({ resolves, ...change }: TemplateChange): ManifestEntry['change'] =>
  resolves === undefined
    ? change
    : { ...change, resolves: Array.isArray(resolves) ? resolves : [resolves] };

export function manifestEntries(base: URL = templatesUrl): TemplateEntry[] {
  return templateSets.flatMap(({ set, folder }) => {
    const { templates } = JSON.parse(
      readFileSync(new URL(`${folder}manifest.json`, base), 'utf8')
    ) as { templates: (Omit<ManifestEntry, 'change'> & { change?: TemplateChange })[] };
    return templates.map((entry) => ({
      ...entry,
      set,
      path: `${folder}${entry.file}`,
      change: entry.change && listedResolves(entry.change),
    }));
  });
}

export function templateSources(base = templatesUrl): TemplateSource[] {
  return manifestEntries(base).map(({ set, path, typeKey }) => ({
    manifest: set,
    file: path,
    typeKey,
    source: new Uint8Array(readFileSync(new URL(path, base))),
  }));
}

export interface CitationIndex {
  citations: Citation[];
}

export function buildCitationIndex(sources = templateSources()): CitationIndex {
  return { citations: sources.flatMap(templateCitations) };
}

export function serializeIndex(index: CitationIndex) {
  return `${JSON.stringify(index, null, 2)}\n`;
}
