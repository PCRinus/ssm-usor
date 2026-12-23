import { plural } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import type { TrainingDomain } from '@ssm-usor/contracts';
import { ExternalLink, FileText } from 'lucide-react';

import type { PortalTrainingSheetsResponse } from '@/api/generated/api';
import { DocumentRow, OpeningFailure, OpeningTrigger } from '@/components/document-opening';
import { Rows } from '@/components/rows';
import type { DocumentOpening } from '@/components/use-preview';
import { useMissingSheetDataSentence } from '@/features/training/missing-sheet-data';
import { signedSheet } from '@/features/training/signed-sheet';
import {
  type SheetAccess,
  storedSequenceOf,
  useSheetActions,
  useStoredSheetLink,
} from '@/features/training/use-sheet-actions';
import { trainingDomainMessages } from '@/lib/labels';

// Null trainings: their list could not be loaded, and the sheet goes by its readiness alone.
export type SheetOfDomain = { domain: TrainingDomain; trainings: number | null };

export function TrainingSheetRows({
  sheets,
  access,
}: {
  sheets: SheetOfDomain[];
  access: SheetAccess & { sheets: PortalTrainingSheetsResponse };
}) {
  return (
    <Rows>
      {sheets.map((each) => (
        <TrainingSheetRow key={each.domain} {...each} access={access} />
      ))}
    </Rows>
  );
}

function TrainingSheetRow({
  domain,
  trainings,
  access,
}: SheetOfDomain & { access: SheetAccess & { sheets: PortalTrainingSheetsResponse } }) {
  const { t, i18n } = useLingui();
  const missingSentence = useMissingSheetDataSentence();
  const sheet = access.sheets[domain];
  const storedSequence = sheet.ready ? storedSequenceOf(sheet) : null;
  const link = useStoredSheetLink(domain, storedSequence, sheet, access, 'inline');
  const { busy, failure, open } = useSheetActions(domain, access.loadSheet, access.onStale);
  const label = i18n._(trainingDomainMessages[domain]);
  const files = sheet.sequences.length;
  const originals = sheet.ready && files > 1 ? sheet.sequences : [];

  const opening: DocumentOpening | null = !sheet.ready
    ? null
    : storedSequence !== null
      ? { kind: 'link', link }
      : { kind: 'drawn', open: () => void open(), busy: busy === 'open', failure };
  const count =
    trainings !== null &&
    t({
      message: plural(trainings, {
        one: '# instruire',
        few: '# instruiri',
        other: '# de instruiri',
      }),
    });
  const kept =
    files > 1
      ? t({
          message: plural(files, {
            2: 'în două fișiere',
            few: 'în # fișiere',
            other: 'în # de fișiere',
          }),
        })
      : signedSheet(sheet) && t`semnată electronic`;

  return (
    <DocumentRow
      opening={opening}
      testId={`documents-sheet-${domain}`}
      icon={FileText}
      title={t`Fișa ${label}`}
      description={
        sheet.ready ? [count, kept].filter(Boolean).join(', ') : missingSentence(sheet.missing)
      }
    >
      {originals.length > 0 && (
        <div className="grid gap-1 px-4 pb-2 pl-12 text-sm">
          <p data-replay-copy className="text-muted-foreground">
            <Trans>
              Se deschide o copie de citire. Semnăturile se verifică pe fișele originale:
            </Trans>
          </p>
          <ul className="flex flex-wrap gap-x-5">
            {originals.map((sequence) => (
              <li key={sequence}>
                <OriginalLink domain={domain} sequence={sequence} access={access} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </DocumentRow>
  );
}

function OriginalLink({
  domain,
  sequence,
  access,
}: {
  domain: TrainingDomain;
  sequence: number;
  access: SheetAccess;
}) {
  const { t } = useLingui();
  const link = useStoredSheetLink(domain, sequence, access.sheets?.[domain], access, 'inline');
  const opening: DocumentOpening = { kind: 'link', link };
  return (
    <>
      <OpeningTrigger
        opening={opening}
        testId={`documents-sheet-${domain}-original`}
        className="inline-flex min-h-11 items-center gap-1.5 rounded-sm font-medium underline underline-offset-4 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
      >
        <ExternalLink aria-hidden="true" className="size-4 text-muted-foreground" />
        {sequence === 1 ? t`Fișa 1` : t`Fișa ${sequence} (continuare)`}
      </OpeningTrigger>
      <OpeningFailure opening={opening} />
    </>
  );
}
