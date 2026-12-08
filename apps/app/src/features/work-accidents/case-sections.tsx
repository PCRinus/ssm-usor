import { countyNames, hasWorkAccidentDossier, printedDate } from '@ssm-usor/contracts';
import { Button } from '@ssm-usor/ui/components/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@ssm-usor/ui/components/table';
import { UserPlus } from 'lucide-react';
import { type ReactNode, useState } from 'react';

import type { WorkAccidentCaseDocumentsResponse } from '@/api/generated/api';
import { replayMask } from '@/app/observability/replay-masking';
import { CellEmpty, CellNote } from '@/components/data-table/cell-note';
import { LoadFailed } from '@/components/load-failed';
import { EditAction, SectionCard } from '@/components/section-card';
import { SummaryList, SummaryNote, SummaryRow } from '@/features/clients/details/summary-list';

import { AddVictimDialog } from './add-victim-dialog';
import { type CaseDocument, revisionState, useCaseDocuments } from './case-documents';
import { CaseFactsDialog } from './case-facts-dialog';
import { EvidenceDownload } from './evidence-section';
import { SendingAnswerDialog } from './sending-answer-dialog';
import { statementStateLabels } from './statements/statement-format';
import type { AccidentCase } from './steps/step-parts';
import { VictimDialog } from './victim-dialog';
import type { Victim } from './victim-input';
import { investigatorLabel, momentText, stepTitle } from './work-accident-format';
import {
  answerLabels,
  caseDocumentTitles,
  channelLabels,
  consequenceLabels,
  incapacityOutcomeLabels,
  kindLabels,
} from './work-accident-labels';

const yesNo = (value: boolean) => (value ? 'Da' : 'Nu');

export function CaseFactsSection({
  accident,
  readOnly,
  itmName,
}: {
  accident: AccidentCase;
  readOnly: boolean;
  itmName: string | null;
}) {
  const [editing, setEditing] = useState(false);
  const place = accident.place;
  return (
    <SectionCard
      title="Ce s-a întâmplat"
      data-testid="work-accident-facts"
      action={
        !readOnly && (
          <EditAction data-testid="work-accident-facts-edit" onClick={() => setEditing(true)} />
        )
      }
    >
      <SummaryList>
        <SummaryRow label="Data și ora">{momentText(accident.occurredAt)}</SummaryRow>
        <SummaryRow label="Felul">{kindLabels[accident.kind]}</SummaryRow>
        <SummaryRow label="Locul" testId="work-accident-place">
          {place.type === 'client_workplace' ? (
            <>
              {place.name}
              {place.archived && <SummaryNote>Punct de lucru arhivat</SummaryNote>}
            </>
          ) : (
            <>
              {place.address}
              <SummaryNote>
                {place.companyName}
                {place.countyCode && ` · județul ${countyNames[place.countyCode]}`}
              </SummaryNote>
            </>
          )}
        </SummaryRow>
        <SummaryRow label="Locul exact">{accident.exactPlace}</SummaryRow>
        <SummaryRow label="Descriere">
          <span className="whitespace-pre-line" {...replayMask}>
            {accident.description}
          </span>
        </SummaryRow>
        <SummaryRow
          label="Cercetează"
          help={
            accident.route === 'minor' ? 'accidente.accident-usor' : 'accidente.cine-cerceteaza'
          }
        >
          {investigatorLabel(accident.route, itmName)}
          {accident.routeOverride && accident.suggestedRoute !== 'itm' && (
            <SummaryNote>Ales de tine</SummaryNote>
          )}
        </SummaryRow>
        <SummaryRow label="Locul a fost schimbat">{yesNo(accident.sceneChanged)}</SummaryRow>
        {accident.route === 'minor' && (
          <>
            <SummaryRow label="Declarații luate">{yesNo(accident.minorStatementsTaken)}</SummaryRow>
            <SummaryRow label="Dosar cerut de ITM">
              {yesNo(accident.minorDossierRequested)}
            </SummaryRow>
          </>
        )}
        <SummaryRow label="Ore lucrate în ziua respectivă">
          {accident.hoursWorked?.toLocaleString('ro-RO')}
        </SummaryRow>
        <SummaryRow label="Schimburi lucrate">{accident.shiftsWorked?.toString()}</SummaryRow>
        <SummaryRow label="CAEN-ul unității">{accident.unitCaen}</SummaryRow>
        <SummaryRow label="Forma de proprietate">{accident.ownershipForm}</SummaryRow>
      </SummaryList>
      <CaseFactsDialog accident={accident} open={editing} onClose={() => setEditing(false)} />
    </SectionCard>
  );
}

function periodsText(victim: Victim) {
  return victim.incapacityPeriods.map(
    (period) =>
      `${printedDate(period.startedOn)} – ${
        period.endedOn
          ? `${printedDate(period.endedOn)}${period.outcome ? `, ${incapacityOutcomeLabels[period.outcome].toLocaleLowerCase('ro')}` : ''}`
          : 'în curs'
      }`
  );
}

export function VictimsSection({
  accident,
  readOnly,
}: {
  accident: AccidentCase;
  readOnly: boolean;
}) {
  const [editing, setEditing] = useState<Victim | null>(null);
  const [adding, setAdding] = useState(false);
  if (accident.victims.length === 0 && readOnly) return null;
  return (
    <SectionCard
      title="Persoanele implicate"
      data-testid="work-accident-victims-section"
      action={
        !readOnly && (
          <Button
            variant="secondary"
            size="sm"
            data-testid="work-accident-victim-add"
            onClick={() => setAdding(true)}
          >
            <UserPlus aria-hidden="true" />
            Adaugă o persoană
          </Button>
        )
      }
    >
      {accident.victims.length === 0 ? (
        <p className="text-sm text-muted-foreground" data-testid="work-accident-victims-empty">
          Nicio persoană trecută în dosar.
        </p>
      ) : (
        <SummaryList {...replayMask}>
          {accident.victims.map((victim) => (
            <SummaryRow
              key={victim.id}
              label={victim.displayName}
              testId="work-accident-victim"
              action={
                !readOnly && (
                  <EditAction
                    data-testid="work-accident-victim-edit"
                    aria-label={`Modifică urmările pentru ${victim.displayName}`}
                    onClick={() => setEditing(victim)}
                  />
                )
              }
            >
              {consequenceLabels[victim.consequence]}
              <SummaryNote>
                {victim.registration.type === 'client'
                  ? 'Înregistrează clientul'
                  : `Înregistrează ${victim.registration.employerName}`}
                {victim.person.type === 'outside' && ` · lucrează la ${victim.person.employerName}`}
              </SummaryNote>
              {periodsText(victim).map((text) => (
                <SummaryNote key={text}>Incapacitate {text}</SummaryNote>
              ))}
            </SummaryRow>
          ))}
        </SummaryList>
      )}
      <VictimDialog accident={accident} victim={editing} onClose={() => setEditing(null)} />
      <AddVictimDialog accident={accident} open={adding} onClose={() => setAdding(false)} />
    </SectionCard>
  );
}

type OpisRow = {
  key: string;
  name: string;
  file: AccidentCase['files'][number] | null;
  annex: string | null;
  pages: string | null;
  state: ReactNode;
};

const pageRange = (first: number, last: number) =>
  first === last ? String(first) : `${first}–${last}`;

function planRows(
  accident: AccidentCase,
  documents: CaseDocument[],
  items: WorkAccidentCaseDocumentsResponse['dossierItems']
): OpisRow[] {
  return items.map((item) => {
    switch (item.kind) {
      case 'document': {
        const document = item.documentId
          ? documents.find(({ id }) => id === item.documentId)
          : documents.find(({ typeKey }) => typeKey === item.typeKey);
        return {
          key: item.id,
          name: item.title,
          file: null,
          annex: null,
          pages: null,
          state: revisionState(document),
        };
      }
      case 'evidence':
        return {
          key: item.id,
          name: item.title,
          file: accident.files.find(({ id }) => id === item.fileId) ?? null,
          annex: null,
          pages: null,
          state: 'Încărcat',
        };
      case 'statement':
        return {
          key: item.id,
          name: item.title,
          file: null,
          annex: null,
          pages: null,
          state: statementStateLabels[item.state],
        };
      case 'training':
        return {
          key: item.id,
          name: item.title,
          file: null,
          annex: null,
          pages: null,
          state: item.ready ? (
            'Din fișele semnate'
          ) : (
            <span className="text-muted-foreground">Lipsește</span>
          ),
        };
      case 'missing':
        return {
          key: item.id,
          name: item.title,
          file: null,
          annex: null,
          pages: null,
          state: (
            <span className="text-muted-foreground">
              {item.reason === 'not_requested' ? 'Niciuna cerută' : 'Lipsește'}
            </span>
          ),
        };
    }
  });
}

function dossierRows(
  accident: AccidentCase,
  index: NonNullable<WorkAccidentCaseDocumentsResponse['dossierIndex']>
): OpisRow[] {
  const state = index.status === 'draft' ? 'În ciorna dosarului' : 'În dosarul emis';
  return [
    {
      key: 'index',
      name: caseDocumentTitles.accident_dossier_index,
      file: null,
      annex: null,
      pages: pageRange(1, index.indexPages),
      state,
    },
    ...index.entries.map((entry) => ({
      key: entry.id,
      name: entry.title,
      file: accident.files.find(({ id }) => id === entry.id) ?? null,
      annex: entry.annex,
      pages: pageRange(entry.firstPage, entry.lastPage),
      state,
    })),
  ];
}

export function OpisSection({ accident }: { accident: AccidentCase }) {
  const documents = useCaseDocuments(accident);
  if (!hasWorkAccidentDossier(accident)) return null;
  const index = documents.data?.dossierIndex ?? null;
  const rows = index
    ? dossierRows(accident, index)
    : planRows(accident, documents.data?.documents ?? [], documents.data?.dossierItems ?? []);
  return (
    <SectionCard title="Opisul dosarului" data-testid="work-accident-opis">
      {documents.isError ? (
        <div className="p-3">
          <LoadFailed
            testId="work-accident-documents-load-error"
            size="sm"
            retryClassName="max-sm:h-11"
            error={documents.error}
            onRetry={() => void documents.refetch()}
          >
            Nu am putut încărca documentele.
          </LoadFailed>
        </div>
      ) : documents.isPending ? (
        <p className="p-3 text-sm text-muted-foreground">Se încarcă…</p>
      ) : (
        <>
          {index?.stale && (
            <p className="px-4 pt-3 text-sm text-warning-foreground">
              Opisul afișat este cel din ultimul dosar generat.
            </p>
          )}
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-14">Nr.</TableHead>
                <TableHead className="w-full min-w-56">Piesa</TableHead>
                <TableHead>Anexa</TableHead>
                <TableHead>Pagini</TableHead>
                <TableHead className="min-w-36">Stare</TableHead>
                <TableHead className="text-right">
                  <span className="sr-only">Acțiuni</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody {...replayMask}>
              {rows.map((row, position) => (
                <TableRow key={row.key} data-testid="work-accident-opis-row">
                  <TableCell className="tabular-nums">{position + 1}</TableCell>
                  <TableCell className="whitespace-normal">
                    {row.name}
                    {row.file && <CellNote>{row.file.explanation}</CellNote>}
                  </TableCell>
                  <TableCell className="tabular-nums" data-testid="work-accident-opis-annex">
                    {row.annex ?? <CellEmpty />}
                  </TableCell>
                  <TableCell className="tabular-nums" data-testid="work-accident-opis-pages">
                    {row.pages ?? <CellEmpty />}
                  </TableCell>
                  <TableCell className="whitespace-normal" data-testid="work-accident-opis-state">
                    {row.state}
                  </TableCell>
                  <TableCell className="text-right">
                    {row.file && <EvidenceDownload accident={accident} file={row.file} />}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </>
      )}
    </SectionCard>
  );
}

export function SendingsSection({
  accident,
  readOnly,
}: {
  accident: AccidentCase;
  readOnly: boolean;
}) {
  const [answering, setAnswering] = useState<AccidentCase['sendings'][number] | null>(null);
  if (accident.sendings.length === 0) return null;
  return (
    <SectionCard title="Trimiteri" data-testid="work-accident-sendings">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Data</TableHead>
            <TableHead className="w-full min-w-48">Ce s-a trimis</TableHead>
            <TableHead className="min-w-56">Cui</TableHead>
            <TableHead className="min-w-32">Nr. înregistrare</TableHead>
            <TableHead className="min-w-32">Răspuns</TableHead>
            {!readOnly && (
              <TableHead className="text-right">
                <span className="sr-only">Acțiuni</span>
              </TableHead>
            )}
          </TableRow>
        </TableHeader>
        <TableBody {...replayMask}>
          {accident.sendings.map((sending) => {
            const files = accident.files.filter(({ id }) => sending.evidenceFileIds.includes(id));
            const title = stepTitle(sending, accident.victims);
            const answered =
              sending.answer !== null ||
              sending.answerNote !== null ||
              sending.registrationNumber !== null;
            return (
              <TableRow key={sending.id} data-testid="work-accident-sending-row">
                <TableCell className="tabular-nums">{printedDate(sending.sentOn)}</TableCell>
                <TableCell className="whitespace-normal">
                  {title}
                  {files.length > 0 && (
                    <CellNote>{files.map((file) => file.fileName).join(', ')}</CellNote>
                  )}
                </TableCell>
                <TableCell className="whitespace-normal">
                  {sending.recipient}
                  <CellNote>{channelLabels[sending.channel]}</CellNote>
                </TableCell>
                <TableCell>{sending.registrationNumber ?? <CellEmpty />}</TableCell>
                <TableCell className="whitespace-normal">
                  {sending.answer ? answerLabels[sending.answer] : <CellEmpty />}
                  {sending.answerNote && <CellNote>{sending.answerNote}</CellNote>}
                </TableCell>
                {!readOnly && (
                  <TableCell className="text-right">
                    <Button
                      size="sm"
                      variant="secondary"
                      data-testid="work-accident-sending-answer"
                      aria-label={`${answered ? 'Modifică răspunsul' : 'Adaugă răspunsul'}: ${title}, trimis pe ${printedDate(sending.sentOn)}`}
                      onClick={() => setAnswering(sending)}
                    >
                      {answered ? 'Modifică' : 'Adaugă răspunsul'}
                    </Button>
                  </TableCell>
                )}
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
      <SendingAnswerDialog
        accident={accident}
        sending={answering}
        onClose={() => setAnswering(null)}
      />
    </SectionCard>
  );
}
