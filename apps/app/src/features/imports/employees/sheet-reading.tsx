import { Button } from '@ssm-usor/ui/components/button';
import { cn } from '@ssm-usor/ui/lib/utils';
import { Check, CircleAlert } from 'lucide-react';

import type { ImportDetail } from '@/api/generated/api';
import { Masked } from '@/components/replay';

import { ImportThumbnail } from '../import-thumbnail';
import { ReadingCard } from '../reading-card';
import { sheetFileLabel, sheetFileState, sheetReadingStatus } from '../reading-status';
import { onlyPhotos } from './review-format';

type ImportFile = ImportDetail['files'][number];

const steps = [
  { label: 'Pregătire' },
  { label: 'Citirea fișelor', short: 'Citire' },
  { label: 'Grupare și verificare', short: 'Verificare' },
];

export function SheetReading({
  detail,
  files,
  shown,
  failed,
  read,
  onPreview,
  onExpand,
}: {
  detail: ImportDetail;
  files: ImportFile[];
  shown: ImportFile[];
  failed: ImportFile[];
  read: number;
  onPreview: (id: string) => void;
  onExpand: () => void;
}) {
  const photos = onlyPhotos(files);
  const pending =
    detail.status === 'reading' ? files.find((file) => file.state === 'prepared') : undefined;
  const sample = pending ?? files.find((file) => file.state === 'read');
  const current = detail.status === 'checking' ? 2 : detail.status === 'reading' ? 1 : 0;
  return (
    <ReadingCard
      steps={steps}
      current={current}
      testId="employee-processing-steps"
      status={sheetReadingStatus(detail, photos, read)}
      image={
        sample?.mimeType.startsWith('image/') ? (
          <ImportThumbnail
            key={sample.id}
            importId={detail.id}
            file={sample}
            className="size-full rounded-[3px]"
          />
        ) : undefined
      }
    >
      <p className="sr-only" role="status">
        Pasul {current + 1} din {steps.length}: {steps[current]!.label}.
      </p>
      {files.length > 0 && (
        <div
          className="grid gap-3 p-4 @2xl:px-6 @2xl:py-[21px]"
          data-testid="employee-processing-photos"
        >
          <ul
            className="grid grid-cols-7 gap-2.5 @2xl:grid-cols-[repeat(14,minmax(0,1fr))]"
            aria-label="Fișierele fișelor de instruire"
          >
            {shown.map((file, index) => {
              const state = sheetFileState(file);
              const done = state === 'read';
              const error = state === 'failed';
              const highlighted = file === pending;
              const label = photos ? 'Fotografia' : 'Fișierul';
              return (
                <li key={file.id} data-testid="employee-processing-photo" className="min-w-0">
                  <button
                    type="button"
                    className={cn(
                      'relative flex w-full rounded-[5px] outline-offset-2 transition-opacity hover:opacity-100 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none',
                      highlighted && 'outline-2 outline-primary',
                      !highlighted && !done && !error && 'opacity-50'
                    )}
                    title={file.fileName}
                    aria-label={`Deschide ${file.fileName}`}
                    aria-describedby={`photo-${file.id}`}
                    onClick={() => onPreview(file.id)}
                  >
                    <ImportThumbnail
                      importId={detail.id}
                      file={file}
                      className="aspect-[3/4] h-auto w-full rounded-[5px] border"
                    />
                    {done && (
                      <span className="reading-tick absolute -right-0.5 -bottom-0.5 grid size-[17px] place-items-center rounded-full border border-card bg-success-border">
                        <Check className="size-3" strokeWidth={3} aria-hidden="true" />
                      </span>
                    )}
                    {error && (
                      <CircleAlert
                        aria-hidden="true"
                        className="absolute -right-0.5 -bottom-0.5 size-[17px] rounded-full bg-card text-destructive"
                      />
                    )}
                  </button>
                  <span className="sr-only" id={`photo-${file.id}`}>
                    {label} {index + 1}. {sheetFileLabel(file, photos)}
                  </span>
                </li>
              );
            })}
          </ul>
          {shown.length < files.length && (
            <Button variant="ghost" size="sm" className="w-fit" onClick={onExpand}>
              Arată toate cele {files.length}
            </Button>
          )}
          {failed.map((file) => (
            <p key={file.id} className="text-sm wrap-anywhere text-destructive">
              <Masked>{file.fileName}</Masked> · {file.reason ?? 'Nu se poate citi'}
            </p>
          ))}
        </div>
      )}
    </ReadingCard>
  );
}
