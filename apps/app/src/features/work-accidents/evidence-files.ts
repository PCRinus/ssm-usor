import type { AccidentCase } from './steps/step-parts';

type Evidence = AccidentCase['files'][number];

export function replacedEvidenceIds(files: readonly Evidence[]) {
  return new Set(files.flatMap((file) => (file.replacesId ? [file.replacesId] : [])));
}

// The files a dossier or a sending can carry: uploaded whole and not replaced by a newer one.
export function currentEvidence(files: readonly Evidence[]) {
  const replaced = replacedEvidenceIds(files);
  return files.filter((file) => file.state === 'ready' && !replaced.has(file.id));
}
