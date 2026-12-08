import { printedDate } from '@ssm-usor/contracts';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@ssm-usor/ui/components/table';
import { useState } from 'react';

import { getListWorkplacesQueryKey, useListWorkplaces } from '@/api/generated/api';
import { useApi } from '@/api/use-api';
import { replayMask } from '@/app/observability/replay-masking';
import { CellEmpty, CellNote } from '@/components/data-table/cell-note';
import { EditAction, SectionCard } from '@/components/section-card';
import { SummaryList, SummaryNote, SummaryRow } from '@/features/clients/details/summary-list';

import { CaseFactsDialog } from './case-facts-dialog';
import { EvidenceDownload } from './evidence-section';
import type { AccidentCase } from './steps/step-parts';
import { VictimDialog } from './victim-dialog';
import type { Victim } from './victim-input';
import { investigatorLabel, momentText, stepTitle } from './work-accident-format';
import {
  answerLabels,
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
  const { request, key } = useApi();
  const [editing, setEditing] = useState(false);
  const workplaces = useListWorkplaces(accident.clientId, {
    request,
    query: { queryKey: key(getListWorkplacesQueryKey(accident.clientId)) },
  });
  const place = accident.place;
  const workplace =
    place.type === 'client_workplace'
      ? workplaces.data?.items.find(({ id }) => id === place.workplaceId)
      : undefined;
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
        <SummaryRow label="Locul">
          {place.type === 'client_workplace' ? (
            (workplace?.name ?? null)
          ) : (
            <>
              {place.address}
              <SummaryNote>{place.companyName}</SummaryNote>
            </>
          )}
        </SummaryRow>
        <SummaryRow label="Locul exact">{accident.exactPlace}</SummaryRow>
        <SummaryRow label="Descriere">
          <span className="whitespace-pre-line" {...replayMask}>
            {accident.description}
          </span>
        </SummaryRow>
        <SummaryRow label="Cercetează">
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
  if (accident.victims.length === 0) return null;
  return (
    <SectionCard title="Persoanele implicate" data-testid="work-accident-victims-section">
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
      <VictimDialog accident={accident} victim={editing} onClose={() => setEditing(null)} />
    </SectionCard>
  );
}

const soon = <span className="text-muted-foreground">în curând</span>;

export function OpisSection({ accident }: { accident: AccidentCase }) {
  const dossier =
    accident.route === 'commission' ||
    (accident.route === 'minor' && accident.minorDossierRequested);
  if (!dossier) return null;
  const generated = [
    'Opisul dosarului',
    'Procesul-verbal de cercetare',
    'Nota de constatare la fața locului',
    'Declarațiile',
  ];
  const after = [
    'Decizia de numire a comisiei',
    'Comunicarea evenimentului (anexa 13)',
    ...(accident.sceneChanged ? ['Procesul-verbal al modificărilor la locul evenimentului'] : []),
  ];
  const rows = [
    ...generated.map((name) => ({ name, file: null })),
    ...accident.files.map((file) => ({ name: file.fileName, file })),
    ...after.map((name) => ({ name, file: null })),
  ];
  return (
    <SectionCard title="Opisul dosarului" data-testid="work-accident-opis">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-14">Nr.</TableHead>
            <TableHead className="w-full min-w-56">Piesa</TableHead>
            <TableHead>Pagini</TableHead>
            <TableHead>Stare</TableHead>
            <TableHead className="text-right">
              <span className="sr-only">Acțiuni</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row, index) => (
            <TableRow key={row.file?.id ?? row.name} data-testid="work-accident-opis-row">
              <TableCell className="tabular-nums">{index + 1}</TableCell>
              <TableCell className="whitespace-normal">
                {row.name}
                {row.file && <CellNote>{row.file.explanation}</CellNote>}
              </TableCell>
              <TableCell>
                <CellEmpty />
              </TableCell>
              <TableCell>{row.file ? 'Încărcat' : soon}</TableCell>
              <TableCell className="text-right">
                {row.file && <EvidenceDownload accident={accident} file={row.file} />}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </SectionCard>
  );
}

export function SendingsSection({ accident }: { accident: AccidentCase }) {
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
          </TableRow>
        </TableHeader>
        <TableBody>
          {accident.sendings.map((sending) => {
            const files = accident.files.filter(({ id }) => sending.evidenceFileIds.includes(id));
            return (
              <TableRow key={sending.id} data-testid="work-accident-sending-row">
                <TableCell className="tabular-nums">{printedDate(sending.sentOn)}</TableCell>
                <TableCell className="whitespace-normal">
                  {stepTitle(sending, accident.victims)}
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
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </SectionCard>
  );
}
