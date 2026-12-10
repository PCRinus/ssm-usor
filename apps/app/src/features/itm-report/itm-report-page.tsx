import {
  countOf,
  type ItmReport,
  type ItmReportFormat,
  itmReportFormatRules,
  type ItmReportRow,
  type ItmReportSemester,
  type ItmReportSummary,
} from '@ssm-usor/contracts';
import { Button } from '@ssm-usor/ui/components/button';
import { NativeSelect, NativeSelectOption } from '@ssm-usor/ui/components/native-select';
import { Skeleton } from '@ssm-usor/ui/components/skeleton';
import { saveFile } from '@ssm-usor/ui/lib/save-file';
import { toast } from '@ssm-usor/ui/lib/toast';
import { cn } from '@ssm-usor/ui/lib/utils';
import { Check, Columns3, FileDown, FileX2, LoaderCircle, Plus, Undo2 } from 'lucide-react';
import { type ReactNode, useState } from 'react';

import { useApi } from '@/api/use-api';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { EmptyState } from '@/components/empty-state';
import { Field } from '@/components/form-field';
import { HelpLink } from '@/components/help-link';
import { LoadFailed } from '@/components/load-failed';
import { whiteBlock } from '@/components/page-spacing';
import { SectionCard } from '@/components/section-card';
import { formatRomanianDay, romanianTodayIso } from '@/lib/dates';

import { AddClientDialog } from './add-client-dialog';
import {
  downloadItmReport,
  type ItmReportFileOutput,
  useItmReport,
  useItmReports,
  useUnmarkItmReportSent,
  useUpdateItmReport,
} from './api';
import { CellDialog } from './cell-dialog';
import { reportFailure } from './failures';
import { FillColumnDialog } from './fill-column-dialog';
import {
  fileKindLabel,
  formatOptionLabel,
  formatOrigin,
  itmOf,
  longDay,
  sameSemester,
  semesterFromKey,
  semesterKey,
  semesterName,
  semesterOptionLabel,
} from './labels';
import { MarkSentDialog } from './mark-sent-dialog';
import { ReportHeaderSection } from './report-header-section';
import { ReportNumberDialog } from './report-number-dialog';
import { type CellTarget, ReportTable } from './report-table';
import { RowDialog } from './row-dialog';

export function ItmReportPage({
  semester: requested,
  onSemester,
}: {
  semester: string | undefined;
  onSemester: (key: string) => void;
}) {
  const list = useItmReports();
  const wanted = semesterFromKey(requested);
  const items = list.data?.items ?? [];
  const chosen =
    (wanted && items.find((item) => sameSemester(item.semester, wanted))) ?? items[0] ?? null;
  const report = useItmReport(chosen?.semester ?? null);

  if (list.isPending) return <Skeleton className="h-96 w-full" />;
  if (list.isError) {
    return (
      <LoadFailed error={list.error} busy={list.isFetching} onRetry={() => void list.refetch()}>
        Nu am putut încărca rapoartele pentru ITM.
      </LoadFailed>
    );
  }
  if (!chosen) {
    return (
      <div className={cn(whiteBlock, 'px-5 py-12')}>
        <EmptyState icon={FileX2} title="Niciun raport încă" data-testid="itm-report-none">
          Primul raport apare după ce se încheie un semestru.
        </EmptyState>
      </div>
    );
  }

  return (
    <div className="grid gap-8" data-testid="itm-report-page">
      {report.isPending ? (
        <Skeleton className="h-96 w-full" />
      ) : report.isError ? (
        <LoadFailed
          error={report.error}
          busy={report.isFetching}
          onRetry={() => void report.refetch()}
        >
          Nu am putut încărca raportul.
        </LoadFailed>
      ) : (
        <Report
          report={report.data.report}
          semesters={items}
          onSemester={(semester) => onSemester(semesterKey(semester))}
        />
      )}
    </div>
  );
}

function Report({
  report,
  semesters,
  onSemester,
}: {
  report: ItmReport;
  semesters: readonly ItmReportSummary[];
  onSemester: (semester: ItmReportSemester) => void;
}) {
  const [cell, setCell] = useState<CellTarget | null>(null);
  const [rowOpen, setRowOpen] = useState<string | null>(null);
  const [dialog, setDialog] = useState<'fill' | 'sent' | 'unsend' | 'number' | 'add' | null>(null);
  const frozen = report.frozenAt !== null || report.state === 'sent';
  const frozenOn = report.frozenAt ? formatRomanianDay(report.frozenAt) : null;
  const included = report.rows.filter((row) => row.included);
  const excludedByHand = report.rows.filter((row) => !row.included && row.includedComputed);
  const candidates = report.rows.filter((row) => !row.included && !row.includedComputed);
  const openRow = report.rows.find((row) => row.clientId === rowOpen) ?? null;
  const closeDialog = () => setDialog(null);

  return (
    <>
      <StateBlock
        report={report}
        semesters={semesters}
        frozen={frozen}
        frozenOn={frozenOn}
        empty={included.length === 0}
        onSemester={onSemester}
        onMarkSent={() => setDialog('sent')}
        onUnsend={() => setDialog('unsend')}
      />
      <ReportHeaderSection
        report={report}
        frozen={frozen}
        frozenOn={frozenOn}
        onEditNumber={() => setDialog('number')}
      />
      <SectionCard
        data-testid="itm-report-clients"
        help="organizatie.raport-itm-clienti"
        helpLabel="Ajutor: Clienții din semestru"
        title={
          <>
            Clienții din semestru
            {included.length > 0 && (
              <span className="ml-2 text-sm font-normal text-muted-foreground">
                {countOf(included.length, 'client', 'clienți')}
              </span>
            )}
          </>
        }
        action={
          !frozen &&
          included.length > 0 && (
            <Button
              variant="secondary"
              data-testid="itm-report-fill-open"
              className="max-sm:w-full"
              onClick={() => setDialog('fill')}
            >
              <Columns3 aria-hidden="true" />
              Completează o coloană
            </Button>
          )
        }
        actionClassName="max-sm:w-full"
        className={included.length > 0 ? 'gap-0 overflow-clip py-0' : undefined}
      >
        {included.length > 0 ? (
          <div className="grid">
            <ReportTable
              report={report}
              rows={included}
              frozen={frozen}
              onCell={setCell}
              onRow={(row) => setRowOpen(row.clientId)}
            />
            {(excludedByHand.length > 0 || (!frozen && candidates.length > 0)) && (
              <OutsideRows
                frozen={frozen}
                excluded={excludedByHand}
                canAdd={!frozen && candidates.length > 0}
                report={report}
                onAdd={() => setDialog('add')}
              />
            )}
          </div>
        ) : (
          <EmptyState
            icon={FileX2}
            title={`Niciun client în ${semesterName(report.semester)}`}
            data-testid="itm-report-empty"
            actions={
              !frozen &&
              candidates.length > 0 && (
                <Button variant="secondary" onClick={() => setDialog('add')}>
                  <Plus aria-hidden="true" />
                  Adaugă un client
                </Button>
              )
            }
          >
            Raportul se trimite și așa, „pe 0”: cu antetul completat și tabelul fără rânduri, cu
            TOTAL 0.
            {!frozen &&
              candidates.length > 0 &&
              ' Dacă ai lucrat pentru cineva care nu apare aici, adaugă-l.'}
          </EmptyState>
        )}
        {excludedByHand.length > 0 && included.length === 0 && (
          <OutsideRows frozen={frozen} excluded={excludedByHand} canAdd={false} report={report} />
        )}
      </SectionCard>
      {!frozen && (
        <>
          <CellDialog report={report} target={cell} onClose={() => setCell(null)} />
          <RowDialog report={report} row={openRow} onClose={() => setRowOpen(null)} />
          <FillColumnDialog
            report={report}
            rows={included}
            open={dialog === 'fill'}
            onClose={closeDialog}
          />
          <ReportNumberDialog report={report} open={dialog === 'number'} onClose={closeDialog} />
          <AddClientDialog
            report={report}
            candidates={candidates}
            open={dialog === 'add'}
            onClose={closeDialog}
          />
        </>
      )}
      {report.state !== 'sent' && (
        <MarkSentDialog report={report} open={dialog === 'sent'} onClose={closeDialog} />
      )}
      <UnsendDialog report={report} open={dialog === 'unsend'} onClose={closeDialog} />
    </>
  );
}

function OutsideRows({
  report,
  frozen,
  excluded,
  canAdd,
  onAdd,
}: {
  report: ItmReport;
  frozen: boolean;
  excluded: readonly ItmReportRow[];
  canAdd: boolean;
  onAdd?: () => void;
}) {
  const update = useUpdateItmReport(report.semester);
  async function putBack(row: ItmReportRow) {
    try {
      await update.mutateAsync({ rows: [{ clientId: row.clientId, inclusion: 'computed' }] });
    } catch (cause) {
      toast.error(reportFailure(cause, 'Nu am putut pune clientul înapoi. Încearcă din nou.'));
    }
  }
  return (
    <div
      data-testid="itm-report-outside"
      className="-mx-6 grid gap-3 border-t px-6 py-3.5 text-sm sm:flex sm:flex-wrap sm:items-center sm:gap-x-4"
    >
      {excluded.length > 0 && (
        <span className="text-muted-foreground">
          {frozen ? 'Scos din raport:' : 'Scos din raport de tine:'}
        </span>
      )}
      {excluded.map((row) => (
        <span
          key={row.clientId}
          data-testid="itm-report-excluded"
          className="grid gap-2 sm:flex sm:items-center sm:gap-3"
        >
          <span className="font-medium">{row.cells.beneficiary.value}</span>
          {!frozen && (
            <Button
              variant="secondary"
              size="sm"
              className="max-sm:w-full"
              data-testid="itm-report-put-back"
              disabled={update.isPending}
              onClick={() => void putBack(row)}
            >
              <Undo2 aria-hidden="true" />
              Pune înapoi
            </Button>
          )}
        </span>
      ))}
      {canAdd && (
        <Button
          variant="secondary"
          size="sm"
          className="max-sm:w-full sm:ml-auto"
          data-testid="itm-report-add-open"
          onClick={onAdd}
        >
          <Plus aria-hidden="true" />
          Adaugă un client
        </Button>
      )}
    </div>
  );
}

function StateBlock({
  report,
  semesters,
  frozen,
  frozenOn,
  empty,
  onSemester,
  onMarkSent,
  onUnsend,
}: {
  report: ItmReport;
  semesters: readonly ItmReportSummary[];
  frozen: boolean;
  frozenOn: string | null;
  empty: boolean;
  onSemester: (semester: ItmReportSemester) => void;
  onMarkSent: () => void;
  onUnsend: () => void;
}) {
  const { request } = useApi();
  const update = useUpdateItmReport(report.semester);
  const [downloading, setDownloading] = useState<ItmReportFileOutput | null>(null);
  const itm = itmOf(report.header.countyCode);
  const fileKind = fileKindLabel(report.format);
  const overdue = romanianTodayIso() > report.deadline;
  const sent = report.state === 'sent';

  async function download(output: ItmReportFileOutput) {
    setDownloading(output);
    try {
      const file = await downloadItmReport(report.semester, output, request);
      const extension = output === 'pdf' ? 'pdf' : itmReportFormatRules[report.format].file;
      saveFile(
        file,
        file instanceof File
          ? file.name
          : `Raport-ITM-S${report.semester.half}-${report.semester.year}.${extension}`
      );
    } catch (cause) {
      toast.error(reportFailure(cause, 'Nu am putut descărca raportul. Încearcă din nou.'));
    } finally {
      setDownloading(null);
    }
  }

  async function changeFormat(format: ItmReportFormat) {
    try {
      await update.mutateAsync({ format: format === report.defaultFormat ? null : format });
    } catch (cause) {
      toast.error(reportFailure(cause, 'Nu am putut schimba modelul. Încearcă din nou.'));
    }
  }

  const downloadButton = (output: ItmReportFileOutput, label: string, main: boolean) => (
    <Button
      variant={main ? 'default' : 'secondary'}
      className="max-sm:w-full"
      data-testid={`itm-report-download-${output}`}
      disabled={downloading !== null}
      onClick={() => void download(output)}
    >
      {downloading === output ? (
        <LoaderCircle aria-hidden="true" className="animate-spin" />
      ) : (
        <FileDown aria-hidden="true" />
      )}
      {label}
    </Button>
  );

  let state: ReactNode;
  let note: string;
  if (sent) {
    state = (
      <>
        <span className="font-semibold text-success-foreground">Trimis</span>
        {report.sentOn && ` · pe ${longDay(report.sentOn)}`}
        {report.registrationNumber && `, înregistrat la ${itm} cu nr. ${report.registrationNumber}`}
      </>
    );
    note = `Valorile sunt cele din ${frozenOn ?? 'ziua trimiterii'}. Ce s-a schimbat în aplicație de atunci nu mai intră în raport.`;
  } else {
    state = (
      <>
        <span className="font-semibold">Ciornă</span> ·{' '}
        <span className={overdue ? 'text-destructive' : 'text-warning-foreground'}>
          {overdue
            ? `termenul a trecut pe ${longDay(report.deadline)}`
            : `de trimis la ${itm} până pe ${longDay(report.deadline)}`}
        </span>
      </>
    );
    note = overdue
      ? 'ITM poate amenda lipsa raportului. Trimite-l cât mai repede.'
      : empty
        ? 'Fără clienți, raportul pleacă „pe 0”.'
        : 'Valorile urmează datele din aplicație până marchezi raportul ca trimis.';
  }

  return (
    <div className={cn(whiteBlock, 'grid gap-5 p-5 sm:p-6')} data-testid="itm-report-state-block">
      <div className="text-lg leading-snug">
        <h2 className="inline font-semibold">Raportul semestrial pentru ITM</h2>
        <HelpLink
          topic="organizatie.raport-itm"
          label="Ajutor: Raportul semestrial pentru ITM"
          className="ml-1"
        />
      </div>
      <div className="grid gap-4 sm:flex sm:flex-wrap sm:items-start sm:gap-x-6">
        <Field id="itm-report-semester" label="Semestrul" className="sm:w-80">
          <NativeSelect
            id="itm-report-semester"
            data-testid="itm-report-semester"
            value={semesterKey(report.semester)}
            onChange={(event) => {
              const next = semesterFromKey(event.target.value);
              if (next) onSemester(next);
            }}
          >
            {semesters.map(({ semester }) => (
              <NativeSelectOption key={semesterKey(semester)} value={semesterKey(semester)}>
                {semesterOptionLabel(semester)}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </Field>
        {frozen ? (
          <div className="grid gap-2 text-sm sm:w-80">
            <p className="leading-none font-medium">
              Modelul raportului
              <HelpLink
                topic="organizatie.raport-itm-model"
                label="Ajutor: Modelul raportului"
                className="ml-1"
              />
            </p>
            <p className="flex min-h-9 items-center" data-testid="itm-report-format-fixed">
              {formatOptionLabel(report.format)}
            </p>
            <p className="text-xs text-muted-foreground">Rămâne cel cu care l-ai trimis.</p>
          </div>
        ) : (
          <Field
            id="itm-report-format"
            label="Modelul raportului"
            help="organizatie.raport-itm-model"
            hint={formatOrigin({ ...report, countyCode: report.header.countyCode })}
            className="sm:w-80"
          >
            <NativeSelect
              id="itm-report-format"
              data-testid="itm-report-format"
              value={report.format}
              disabled={update.isPending || report.offeredFormats.length < 2}
              aria-describedby="itm-report-format-hint"
              onChange={(event) => void changeFormat(event.target.value as ItmReportFormat)}
            >
              {report.offeredFormats.map((format) => (
                <NativeSelectOption key={format} value={format}>
                  {formatOptionLabel(format)}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </Field>
        )}
      </div>
      <div className="h-px bg-row-rule" />
      <div className="grid gap-4 lg:flex lg:flex-wrap lg:items-center lg:justify-between lg:gap-x-6">
        <div className="min-w-64 flex-1 text-sm" data-testid="itm-report-state">
          <p>
            {state}
            <HelpLink
              topic="organizatie.raport-itm-termen"
              label="Ajutor: Termenul"
              className="ml-1"
            />
          </p>
          <p className="mt-0.5 text-muted-foreground">{note}</p>
        </div>
        <div className="grid gap-2 sm:flex sm:flex-wrap">
          {sent ? (
            <>
              {downloadButton('pdf', 'Descarcă PDF', false)}
              {downloadButton('file', `Descarcă ${fileKind}`, false)}
              <Button
                variant="secondary"
                className="max-sm:w-full"
                data-testid="itm-report-unsend"
                onClick={onUnsend}
              >
                <Undo2 aria-hidden="true" />
                Anulează „trimis”
              </Button>
            </>
          ) : (
            <>
              {downloadButton('pdf', 'Descarcă PDF pentru semnare', true)}
              {downloadButton('file', `Descarcă ${fileKind}`, false)}
              <Button
                variant="secondary"
                className="max-sm:w-full"
                data-testid="itm-report-mark-sent"
                onClick={onMarkSent}
              >
                <Check aria-hidden="true" />
                Marchează ca trimis
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function UnsendDialog({
  report,
  open,
  onClose,
}: {
  report: ItmReport;
  open: boolean;
  onClose: () => void;
}) {
  const unsend = useUnmarkItmReportSent(report.semester);
  const [error, setError] = useState<string | null>(null);
  return (
    <ConfirmDialog
      open={open}
      testId="itm-report-unsend"
      title="Anulezi „trimis”?"
      confirmLabel="Anulează „trimis”"
      pendingLabel="Se anulează…"
      destructive={false}
      error={error}
      onConfirm={async () => {
        setError(null);
        try {
          await unsend.mutateAsync();
          onClose();
        } catch (cause) {
          setError(reportFailure(cause, 'Nu am putut anula. Încearcă din nou.'));
        }
      }}
      onClose={() => {
        setError(null);
        onClose();
      }}
    >
      Raportul redevine ciornă, iar valorile lui urmează din nou datele din aplicație. Ce ai
      modificat de mână rămâne.
    </ConfirmDialog>
  );
}
