import { BookOpen, FileSearch, Folder, FolderOpen } from 'lucide-react';

import type { ImportDetail } from '@/api/generated/api';

import { filesLabel } from './import-format';
import { ReadingCard } from './reading-card';
import { clientReadingStatus } from './reading-status';
import { isHeic } from './use-import-image';

const phases = [
  { label: 'Pregătire' },
  { label: 'Sortare' },
  { label: 'Citirea datelor', short: 'Citire' },
  { label: 'Verificare' },
];

export function ClientReading({
  detail,
  current,
  documents,
  scans,
}: {
  detail: ImportDetail;
  current: number;
  documents: number;
  scans: ImportDetail['files'];
}) {
  const kept = detail.files.filter(
    (file) =>
      file.state !== 'other_company' &&
      file.state !== 'uploading' &&
      (!isHeic(file.mimeType) || file.hasDerived)
  );
  const stats = [
    { icon: FileSearch, count: documents + scans.length, label: 'pentru datele firmei' },
    {
      icon: BookOpen,
      count: kept.filter((file) => file.documentKind === 'own_instructions').length,
      label: 'cu instrucțiuni proprii',
    },
    {
      icon: Folder,
      count: kept.filter(
        (file) =>
          file.documentKind === 'cover' ||
          file.documentKind === 'blank_form' ||
          file.documentKind === 'generic_text'
      ).length,
      label: 'cu coperți, formulare sau texte generale',
    },
  ].filter((stat) => stat.count > 0);
  const sorted = current >= 2;
  return (
    <ReadingCard
      steps={phases}
      current={current}
      testId="import-steps"
      status={clientReadingStatus(detail, documents, scans)}
    >
      <div className="flex items-start gap-3 px-4 py-3 text-sm @2xl:px-[22px] @2xl:py-4">
        <FolderOpen aria-hidden="true" className="mt-0.5 size-[18px] shrink-0" />
        <div>
          <p className="font-semibold">
            {sorted
              ? `La confirmare, ${kept.length === 1 ? 'rămâne' : 'rămân'} ${filesLabel(kept.length)} la client.`
              : 'Unde rămân fișierele?'}
          </p>
          <p className="mt-1 text-[13px] text-muted-foreground">
            Păstrăm fișierele firmei în „Alte documente”, inclusiv pe cele din care nu extragem
            date.
            {sorted && stats.length > 1 && ' Un fișier poate apărea în mai multe categorii.'}
          </p>
        </div>
      </div>
      {sorted && stats.length > 0 && (
        <ul className="grid gap-3 px-4 py-3 @2xl:grid-flow-col @2xl:auto-cols-fr @2xl:px-[22px] @2xl:py-3.5">
          {stats.map(({ icon: Icon, label, count }) => (
            <li key={label} className="flex items-start gap-2 text-sm">
              <Icon aria-hidden="true" className="mt-0.5 size-[18px] shrink-0" />
              <div>
                <strong className="mr-1.5 font-semibold tabular-nums @2xl:block @2xl:text-base">
                  {count}
                </strong>
                <span className="text-[13px] text-muted-foreground">{label}</span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </ReadingCard>
  );
}
