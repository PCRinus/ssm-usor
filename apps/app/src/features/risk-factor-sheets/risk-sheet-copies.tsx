import {
  commuteMinutesRange,
  employeeConflictReasons,
  examRequestRequired,
  formatEmployeeName,
  includesExamRequest,
  type MedicalExam,
  medicalExamLabels,
  medicalExams,
  type RiskSheetCopyReason,
  type RiskSheetCopyRequestReason,
} from '@ssm-usor/contracts';
import { Button } from '@ssm-usor/ui/components/button';
import { Checkbox } from '@ssm-usor/ui/components/checkbox';
import {
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@ssm-usor/ui/components/dialog';
import { Input } from '@ssm-usor/ui/components/input';
import { Label } from '@ssm-usor/ui/components/label';
import { Notice } from '@ssm-usor/ui/components/notice';
import { Skeleton } from '@ssm-usor/ui/components/skeleton';
import { saveFile } from '@ssm-usor/ui/lib/save-file';
import { Link } from '@tanstack/react-router';
import { ArrowRight, FileDown, LoaderCircle } from 'lucide-react';
import { type FormEvent, type ReactNode, useState } from 'react';

import {
  getClientRiskSheetCopiesPdf,
  getEmployeeRiskSheetCopyPdf,
  getGetClientRiskSheetCopiesQueryKey,
  getGetEmployeeRiskSheetCopyQueryKey,
  updateEmployee,
  useGetClientRiskSheetCopies,
  useGetEmployeeRiskSheetCopy,
} from '@/api/generated/api';
import { apiErrorBody, apiErrorReason } from '@/api/http';
import { useApi } from '@/api/use-api';
import { replayMask, replayShow } from '@/app/observability/replay-masking';
import { openedHere } from '@/app/opener';
import { useHoldOpen } from '@/components/close-guard';
import { FormDialog } from '@/components/form-dialog';
import { Field } from '@/components/form-field';
import { HelpLink } from '@/components/help-link';
import { LoadFailed } from '@/components/load-failed';
import { refreshWorkforce } from '@/features/employees/employee-cache';
import {
  birthDateFromCnp,
  type Employee,
  employeeFormSchema,
  employeeMessages,
  toEmployeeForm,
  toUpdateEmployeeRequest,
} from '@/features/employees/employee-form-schema';
import { positionSections } from '@/features/job-positions/position-sections';
import type { ClientDetailsFocus } from '@/features/missing-data/focus';
import { commonFailure } from '@/lib/api-errors';
import { formatDate } from '@/lib/dates';

const copyReasonText: Record<RiskSheetCopyReason, string> = {
  client_archived: 'Clientul este arhivat, așa că fișele nu se mai eliberează.',
  risk_sheets_not_issued: 'Fișa se ia din documentul 14, pe care clientul nu îl are încă emis.',
  risk_sheets_form_changed:
    'Documentul 14 a fost emis pe o formă mai veche a fișei. Generează-l din nou și emite-l.',
  client_address_missing:
    'Fișa tipărește adresa sediului clientului, căreia îi lipsește județul, localitatea sau strada.',
  client_phone_missing:
    'Fișa tipărește telefonul persoanei de contact a clientului, care lipsește.',
  client_representative_missing:
    'Fișa tipărește numele și funcția reprezentantului legal al clientului, care lipsesc.',
  employee_terminated: 'Lucrătorul nu mai lucrează la client.',
  risk_sheet_post_not_issued: 'Documentul 14 emis nu are fișa postului lucrătorului.',
  employee_workplace_archived:
    'Punctul de lucru al lucrătorului este arhivat. Mută-l la un punct de lucru actual.',
  risk_sheet_workplace_not_issued:
    'Fișa postului din documentul 14 emis nu descrie locul unde lucrează lucrătorul. Emite documentul din nou.',
  employee_cnp_missing: 'Fără CNP',
  employee_commute_missing: 'Nu se știe dacă face navetă',
};

// What the download dialog asks and saves to the worker.
const askedInDialog: readonly RiskSheetCopyReason[] = [
  'employee_cnp_missing',
  'employee_commute_missing',
];
const askedText: Partial<Record<RiskSheetCopyReason, string>> = {
  employee_cnp_missing: 'Fișa cere CNP-ul lucrătorului, care lipsește.',
  employee_commute_missing: 'Fișa cere să știe dacă lucrătorul face navetă.',
};

const ionizingNote =
  'partea specială pentru radiații ionizante se tipărește necompletată. O completezi de mână, din evidența dozimetrică individuală a lucrătorului, înainte de semnare.';

const requestReasonText: Record<RiskSheetCopyRequestReason, string> = {
  client_caen_missing:
    'Fișa de solicitare a examenului medical tipărește codul CAEN al clientului, care lipsește.',
};

const downloadFailure = (cause: unknown) => {
  if (apiErrorReason(cause) === 'pdf_unavailable') {
    return 'Convertorul PDF nu este disponibil. Încearcă din nou peste câteva minute.';
  }
  return (
    commonFailure(cause) ?? 'Nu am putut descărca fișa. Verifică conexiunea și încearcă din nou.'
  );
};

function ToDocuments({ clientId }: { clientId: string }) {
  return (
    <Button asChild variant="secondary" size="sm">
      <Link to="/clienti/$clientId/documente-ssm" params={{ clientId }} state={openedHere}>
        Deschide Documentație SSM
        <ArrowRight aria-hidden="true" />
      </Link>
    </Button>
  );
}

const clientDataFocus = {
  client_address_missing: 'company-address',
  client_phone_missing: 'contact-phone',
  client_caen_missing: 'company-caen',
  client_representative_missing: 'legal-representative-name',
} as const satisfies Partial<
  Record<RiskSheetCopyReason | RiskSheetCopyRequestReason, ClientDetailsFocus>
>;

type ClientDataReason = keyof typeof clientDataFocus;

const isClientDataReason = <Reason extends string>(
  reason: Reason
): reason is Extract<Reason, ClientDataReason> => reason in clientDataFocus;

function RequestBlocked({
  clientId,
  reasons,
  readOnly,
}: {
  clientId: string;
  reasons: readonly RiskSheetCopyRequestReason[];
  readOnly: boolean;
}) {
  return (
    <div
      className="grid justify-items-start gap-3 text-sm"
      data-testid="risk-sheet-copy-request-blocked"
    >
      <p>{reasons.map((reason) => requestReasonText[reason]).join(' ')}</p>
      {!readOnly && <ToClientDetails clientId={clientId} reason={reasons[0]!} />}
    </div>
  );
}

function ToClientDetails({ clientId, reason }: { clientId: string; reason: ClientDataReason }) {
  return (
    <Button asChild variant="secondary" size="sm">
      <Link
        to="/clienti/$clientId/detalii"
        params={{ clientId }}
        search={{ focus: clientDataFocus[reason] }}
        state={openedHere}
      >
        Completează datele firmei
        <ArrowRight aria-hidden="true" />
      </Link>
    </Button>
  );
}

function ToEmployeeEdit({
  clientId,
  employeeId,
  children,
}: {
  clientId: string;
  employeeId: string;
  children: ReactNode;
}) {
  return (
    <Button asChild variant="secondary" size="sm">
      <Link
        to="/clienti/$clientId/angajati/$employeeId/editare"
        params={{ clientId, employeeId }}
        state={openedHere}
      >
        {children}
      </Link>
    </Button>
  );
}

function ToPosition({ clientId, jobPositionId }: { clientId: string; jobPositionId: string }) {
  return (
    <Button asChild variant="secondary" size="sm">
      <Link
        to="/clienti/$clientId/posturi/$jobPositionId"
        params={{ clientId, jobPositionId }}
        hash={positionSections.riskFactorSheet}
        state={openedHere}
      >
        Deschide postul
        <ArrowRight aria-hidden="true" />
      </Link>
    </Button>
  );
}

function ExamChoice({
  value,
  disabled,
  onPick,
}: {
  value: MedicalExam;
  disabled: boolean;
  onPick: (exam: MedicalExam) => void;
}) {
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-2 text-sm leading-none">
        Examenul medical
        <HelpLink
          topic="medicina-muncii.examenul"
          label="Ajutor: Examenul medical"
          className="ml-1"
        />
      </legend>
      <div role="radiogroup" className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
        {medicalExams.map((exam) => (
          <label key={exam} className="flex items-center gap-2 text-sm">
            <input
              type="radio"
              name="risk-sheet-copy-exam"
              value={exam}
              data-testid={`risk-sheet-copy-exam-${exam}`}
              className="size-4 accent-primary"
              checked={value === exam}
              disabled={disabled}
              onChange={() => onPick(exam)}
            />
            {medicalExamLabels[exam]}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function RequestChoice({
  exam,
  checked,
  disabled,
  many = false,
  onChange,
}: {
  exam: MedicalExam;
  checked: boolean;
  disabled: boolean;
  many?: boolean;
  onChange: (checked: boolean) => void;
}) {
  if (examRequestRequired(exam)) {
    return (
      <p className="text-sm text-muted-foreground" data-testid="risk-sheet-copy-request-forced">
        Se descarcă împreună cu fișa de solicitare a examenului medical.
        <HelpLink
          topic="medicina-muncii.solicitare"
          label="Ajutor: Fișa de solicitare"
          className="ml-1"
        />
      </p>
    );
  }
  return (
    <div className="flex items-center gap-2">
      <Checkbox
        id="risk-sheet-copy-request"
        data-testid="risk-sheet-copy-request"
        checked={checked}
        disabled={disabled}
        onCheckedChange={(next) => onChange(next === true)}
      />
      <Label htmlFor="risk-sheet-copy-request" className="font-normal">
        {many
          ? 'Adaugă și fișele de solicitare a examenului medical'
          : 'Adaugă și fișa de solicitare a examenului medical'}
      </Label>
      <HelpLink topic="medicina-muncii.solicitare" label="Ajutor: Fișa de solicitare" />
    </div>
  );
}

const fileName = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

// 0 minutes is how „Nu face navetă” is saved, so „Face navetă” needs at least one.
const commutingMinutes = (text: string) =>
  /^\d{1,3}$/.test(text) && Number(text) >= 1 && Number(text) <= commuteMinutesRange.max;

export function EmployeeRiskSheetCopyCard({
  clientId,
  employee,
  readOnly,
}: {
  clientId: string;
  employee: Employee;
  readOnly: boolean;
}) {
  const { request, key, ready } = useApi();
  const copy = useGetEmployeeRiskSheetCopy(clientId, employee.id, {
    request,
    query: {
      queryKey: key(getGetEmployeeRiskSheetCopyQueryKey(clientId, employee.id)),
      enabled: ready,
    },
  });
  const [open, setOpen] = useState(false);
  const data = copy.data;
  const blocking = data?.reasons.filter((reason) => !askedInDialog.includes(reason)) ?? [];
  const downloadable = data !== undefined && (data.ready || (blocking.length === 0 && !readOnly));

  let action: ReactNode = null;
  const clientData = blocking.find(isClientDataReason);
  if (blocking.includes('client_archived') || blocking.includes('employee_terminated')) {
    action = null;
  } else if (clientData) {
    action = <ToClientDetails clientId={clientId} reason={clientData} />;
  } else if (blocking.includes('employee_workplace_archived')) {
    action = (
      <ToEmployeeEdit clientId={clientId} employeeId={employee.id}>
        Schimbă punctul de lucru
      </ToEmployeeEdit>
    );
  } else if (blocking.some((reason) => reason === 'risk_sheet_post_not_issued')) {
    action = <ToPosition clientId={clientId} jobPositionId={employee.jobPosition.id} />;
  } else if (
    blocking.some((reason) =>
      [
        'risk_sheets_not_issued',
        'risk_sheets_form_changed',
        'risk_sheet_workplace_not_issued',
      ].includes(reason)
    )
  ) {
    action = <ToDocuments clientId={clientId} />;
  }

  let status: ReactNode;
  if (copy.isPending) status = <Skeleton className="h-5 w-56" />;
  else if (copy.isError || !data) {
    status = (
      <LoadFailed error={copy.error} busy={copy.isFetching} onRetry={() => void copy.refetch()}>
        Nu am putut afla dacă fișa lucrătorului se poate descărca.
      </LoadFailed>
    );
  } else if (downloadable) {
    status = (
      <p data-testid="employee-risk-sheet-copy-source">
        {data.issueDate
          ? `Din documentul 14, emis la ${formatDate(data.issueDate)}`
          : 'Din documentul 14 emis'}
      </p>
    );
  } else {
    status = (
      <p data-testid="employee-risk-sheet-copy-reason">
        {(blocking.length > 0 ? blocking : data.reasons)
          .map((reason) => askedText[reason] ?? copyReasonText[reason])
          .join(' ')}
      </p>
    );
  }

  return (
    <section
      aria-labelledby="employee-risk-sheet-copy-title"
      className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b px-4 py-4 sm:px-5"
      data-testid="employee-risk-sheet-copy"
    >
      <div className="grid min-w-0 flex-[1_1_16rem] gap-0.5 text-sm">
        <h2 id="employee-risk-sheet-copy-title" className="font-semibold">
          Fișa pentru medicina muncii
          <HelpLink
            topic="medicina-muncii.fisa-lucratorului"
            label="Ajutor: Fișa pentru medicina muncii"
            className="ml-1"
          />
        </h2>
        <div className="text-muted-foreground">{status}</div>
      </div>
      {data && downloadable ? (
        <Button
          variant="secondary"
          size="sm"
          data-testid="employee-risk-sheet-copy-open"
          onClick={() => setOpen(true)}
        >
          <FileDown aria-hidden="true" />
          Descarcă fișa…
        </Button>
      ) : (
        !readOnly && action
      )}
      <FormDialog open={open} onClose={() => setOpen(false)}>
        {open && data && (
          <EmployeeCopyForm
            clientId={clientId}
            employee={employee}
            asksCnp={data.reasons.includes('employee_cnp_missing')}
            asksCommute={data.reasons.includes('employee_commute_missing')}
            ionizing={data.ionizingRadiation}
            requestReasons={data.requestReasons}
            readOnly={readOnly}
            onClose={() => setOpen(false)}
          />
        )}
      </FormDialog>
    </section>
  );
}

function EmployeeCopyForm({
  clientId,
  employee,
  asksCnp,
  asksCommute,
  ionizing,
  requestReasons,
  readOnly,
  onClose,
}: {
  clientId: string;
  employee: Employee;
  asksCnp: boolean;
  asksCommute: boolean;
  ionizing: boolean;
  requestReasons: readonly RiskSheetCopyRequestReason[];
  readOnly: boolean;
  onClose: () => void;
}) {
  const { request, queryClient } = useApi();
  const [exam, setExam] = useState<MedicalExam>('periodic');
  const [withRequest, setWithRequest] = useState(false);
  const [cnp, setCnp] = useState('');
  const [cnpError, setCnpError] = useState<string | null>(null);
  const [commutes, setCommutes] = useState<boolean | null>(null);
  const [minutes, setMinutes] = useState('');
  const [commuteError, setCommuteError] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useHoldOpen(busy);
  const withExamRequest = includesExamRequest({ exam, withRequest });
  const requestBlocked = withExamRequest && requestReasons.length > 0;

  async function saveWorker() {
    const values = toEmployeeForm(employee);
    const parsed = employeeFormSchema.safeParse({
      ...values,
      ...(asksCnp && { cnp, birthDate: values.birthDate || (birthDateFromCnp(cnp) ?? '') }),
      ...(asksCommute && { commuteMinutes: commutes ? minutes : '0' }),
    });
    if (!parsed.success) {
      const issueOf = (...fields: string[]) =>
        parsed.error.issues.find((item) => fields.includes(String(item.path[0])));
      const cnpIssue = asksCnp ? issueOf('cnp', 'birthDate') : undefined;
      const commuteIssue = asksCommute ? issueOf('commuteMinutes') : undefined;
      if (cnpIssue) setCnpError(cnpIssue.message);
      if (commuteIssue) setCommuteError(commuteIssue.message);
      if (!cnpIssue && !commuteIssue)
        setFailure(
          'Datele lucrătorului au o greșeală. Corectează-le în pagina lui, apoi descarcă fișa.'
        );
      return false;
    }
    try {
      await updateEmployee(
        clientId,
        employee.id,
        toUpdateEmployeeRequest(parsed.data, employee),
        request
      );
    } catch (cause) {
      if (apiErrorBody(cause)?.reason === employeeConflictReasons.cnpTaken) {
        setCnpError(employeeMessages.cnpTaken);
        return false;
      }
      throw cause;
    }
    await refreshWorkforce(queryClient, clientId, { employeeId: employee.id });
    return true;
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setFailure(null);
    setCnpError(null);
    setCommuteError(null);
    if (requestBlocked) return;
    const noCnp = asksCnp && cnp.trim() === '';
    if (noCnp) setCnpError('Scrie CNP-ul lucrătorului: fișa nu se eliberează fără el.');
    const commuteProblem = !asksCommute
      ? null
      : commutes === null
        ? 'Alege dacă lucrătorul face navetă: fișa are rubrica „NAVETĂ”.'
        : commutes && minutes.trim() === ''
          ? 'Scrie cât durează drumul, în minute, într-un singur sens.'
          : commutes && !commutingMinutes(minutes.trim())
            ? `Scrie între 1 și ${commuteMinutesRange.max} de minute. Dacă lucrătorul nu face navetă, alege „Nu face navetă”.`
            : null;
    const noCommute = commuteProblem !== null;
    if (commuteProblem) setCommuteError(commuteProblem);
    if (noCnp || noCommute) return;
    setBusy(true);
    try {
      if ((asksCnp || asksCommute) && !(await saveWorker())) return;
      const file = await getEmployeeRiskSheetCopyPdf(
        clientId,
        employee.id,
        { exam, withRequest: String(withExamRequest) },
        request
      );
      saveFile(file, `Fisa-medicina-muncii-${fileName(formatEmployeeName(employee))}.pdf`);
      onClose();
    } catch (cause) {
      setFailure(downloadFailure(cause));
    } finally {
      setBusy(false);
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: getGetEmployeeRiskSheetCopyQueryKey(clientId, employee.id),
        }),
        queryClient.invalidateQueries({ queryKey: getGetClientRiskSheetCopiesQueryKey(clientId) }),
      ]);
    }
  }

  return (
    <DialogContent showCloseButton={!busy} data-testid="employee-risk-sheet-copy-dialog">
      <form {...replayShow} onSubmit={(event) => void onSubmit(event)} aria-busy={busy} noValidate>
        <DialogHeader>
          <DialogTitle>Fișa pentru medicina muncii</DialogTitle>
          <DialogDescription>
            Fișa postului lucrătorului, cu datele lui, pentru examenul la medicul de medicina
            muncii.
          </DialogDescription>
        </DialogHeader>
        <div className="mt-5 grid gap-5">
          {failure && (
            <Notice variant="destructive" data-testid="employee-risk-sheet-copy-error">
              {failure}
            </Notice>
          )}
          {ionizing && (
            <Notice variant="info" data-testid="employee-risk-sheet-copy-ionizing">
              Postul lucrătorului are radiații ionizante: {ionizingNote}
            </Notice>
          )}
          <ExamChoice value={exam} disabled={busy} onPick={setExam} />
          {asksCnp && (
            <Field
              id="risk-sheet-copy-cnp"
              label="CNP"
              mark="required"
              help="medicina-muncii.cnp"
              hint="Se salvează și în datele lucrătorului."
              error={cnpError ? { type: 'validate', message: cnpError } : undefined}
            >
              <Input
                id="risk-sheet-copy-cnp"
                data-testid="risk-sheet-copy-cnp"
                inputMode="numeric"
                autoComplete="off"
                maxLength={20}
                value={cnp}
                disabled={busy}
                aria-invalid={Boolean(cnpError)}
                aria-describedby={
                  cnpError ? 'risk-sheet-copy-cnp-error' : 'risk-sheet-copy-cnp-hint'
                }
                onChange={(event) => setCnp(event.target.value)}
                {...replayMask}
              />
            </Field>
          )}
          {asksCommute && (
            <CommuteChoice
              commutes={commutes}
              minutes={minutes}
              error={commuteError}
              disabled={busy}
              onCommutes={setCommutes}
              onMinutes={setMinutes}
            />
          )}
          <RequestChoice
            exam={exam}
            checked={withRequest}
            disabled={busy}
            onChange={setWithRequest}
          />
          {requestBlocked && (
            <RequestBlocked clientId={clientId} reasons={requestReasons} readOnly={readOnly} />
          )}
        </div>
        <DialogFooter className="mt-6">
          <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
            Renunță
          </Button>
          <Button
            type="submit"
            data-testid="employee-risk-sheet-copy-download"
            disabled={busy || requestBlocked}
          >
            {busy && <LoaderCircle aria-hidden="true" className="animate-spin" />}
            Descarcă
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}

function CommuteChoice({
  commutes,
  minutes,
  error,
  disabled,
  onCommutes,
  onMinutes,
}: {
  commutes: boolean | null;
  minutes: string;
  error: string | null;
  disabled: boolean;
  onCommutes: (commutes: boolean) => void;
  onMinutes: (minutes: string) => void;
}) {
  return (
    <fieldset
      className="grid gap-2"
      data-testid="risk-sheet-copy-commute"
      aria-describedby={error ? 'risk-sheet-copy-commute-error' : 'risk-sheet-copy-commute-hint'}
    >
      <legend className="mb-2 text-sm leading-none">
        Navetă
        <HelpLink topic="medicina-muncii.naveta" label="Ajutor: Navetă" className="ml-1" />
      </legend>
      <div role="radiogroup" className="flex flex-wrap gap-x-5 gap-y-2">
        {[
          { value: true, label: 'Face navetă', testId: 'risk-sheet-copy-commute-yes' },
          { value: false, label: 'Nu face navetă', testId: 'risk-sheet-copy-commute-no' },
        ].map((option) => (
          <label key={option.testId} className="flex items-center gap-2 text-sm">
            <input
              type="radio"
              name="risk-sheet-copy-commute"
              data-testid={option.testId}
              className="size-4 accent-primary"
              checked={commutes === option.value}
              disabled={disabled}
              onChange={() => onCommutes(option.value)}
            />
            {option.label}
          </label>
        ))}
      </div>
      {commutes && (
        <div className="flex items-center gap-2">
          <Input
            id="risk-sheet-copy-commute-minutes"
            data-testid="risk-sheet-copy-commute-minutes"
            aria-label="Minute, într-un singur sens"
            type="number"
            inputMode="numeric"
            min={1}
            max={600}
            step={1}
            className="w-28"
            value={minutes}
            disabled={disabled}
            aria-invalid={Boolean(error)}
            onChange={(event) => onMinutes(event.target.value)}
          />
          <span className="text-sm text-muted-foreground">minute, într-un singur sens</span>
        </div>
      )}
      {error ? (
        <p
          id="risk-sheet-copy-commute-error"
          className="text-sm text-destructive"
          data-testid="risk-sheet-copy-commute-error"
        >
          {error}
        </p>
      ) : (
        <p id="risk-sheet-copy-commute-hint" className="text-sm text-muted-foreground">
          Se salvează și în datele lucrătorului.
        </p>
      )}
    </fieldset>
  );
}

export function ClientRiskSheetCopiesDialog({
  clientId,
  open,
  onClose,
}: {
  clientId: string;
  open: boolean;
  onClose: () => void;
}) {
  return (
    <FormDialog open={open} onClose={onClose}>
      {open && <ClientCopiesForm clientId={clientId} onClose={onClose} />}
    </FormDialog>
  );
}

function ClientCopiesForm({ clientId, onClose }: { clientId: string; onClose: () => void }) {
  const { request, key, ready } = useApi();
  const copies = useGetClientRiskSheetCopies(clientId, {
    request,
    query: {
      queryKey: key(getGetClientRiskSheetCopiesQueryKey(clientId)),
      enabled: ready,
      staleTime: 0,
    },
  });
  const [withRequest, setWithRequest] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useHoldOpen(busy);
  const data = copies.data;
  const requestBlocked = withRequest && (data?.requestReasons.length ?? 0) > 0;

  async function download() {
    setFailure(null);
    setBusy(true);
    try {
      const file = await getClientRiskSheetCopiesPdf(
        clientId,
        { exam: 'periodic', withRequest: String(withRequest) },
        request
      );
      saveFile(file, 'Fise-medicina-muncii.pdf');
      onClose();
    } catch (cause) {
      setFailure(downloadFailure(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <DialogContent
      showCloseButton={!busy}
      className="sm:max-w-xl"
      data-testid="client-risk-sheet-copies-dialog"
    >
      <DialogHeader>
        <DialogTitle>
          Fișele pentru controlul medical periodic
          <HelpLink
            topic="medicina-muncii.control-periodic"
            label="Ajutor: Fișele pentru controlul medical periodic"
            className="ml-1"
          />
        </DialogTitle>
        <DialogDescription>
          Câte o fișă pentru fiecare lucrător actual, din documentul 14 emis
          {data?.issueDate ? ` la ${formatDate(data.issueDate)}` : ''}.
        </DialogDescription>
      </DialogHeader>
      <div className="mt-5 grid gap-5">
        {failure && (
          <Notice variant="destructive" data-testid="client-risk-sheet-copies-error">
            {failure}
          </Notice>
        )}
        {copies.isPending ? (
          <Skeleton className="h-16 w-full" />
        ) : copies.isError || !data ? (
          <LoadFailed
            error={copies.error}
            busy={copies.isFetching}
            onRetry={() => void copies.refetch()}
          >
            Nu am putut afla ce fișe se pot descărca.
          </LoadFailed>
        ) : data.reasons.length > 0 ? (
          <div
            className="grid justify-items-start gap-3 text-sm"
            data-testid="client-risk-sheet-copies-blocked"
          >
            <p>{data.reasons.map((reason) => copyReasonText[reason]).join(' ')}</p>
            {data.reasons.includes('client_archived') ? null : data.reasons.some(
                (reason) => !isClientDataReason(reason)
              ) ? (
              <ToDocuments clientId={clientId} />
            ) : (
              <ToClientDetails
                clientId={clientId}
                reason={data.reasons.find(isClientDataReason)!}
              />
            )}
          </div>
        ) : data.readyCount === 0 && data.leftOut.length === 0 ? (
          <p className="text-sm text-muted-foreground" data-testid="client-risk-sheet-copies-empty">
            Clientul nu are lucrători actuali, așa că nu este nicio fișă de descărcat.
          </p>
        ) : (
          <>
            {data.ionizingRadiation && (
              <Notice variant="info" data-testid="client-risk-sheet-copies-ionizing">
                Unele posturi au radiații ionizante: la fișele lor, {ionizingNote}
              </Notice>
            )}
            {data.readyCount > 0 && (
              <RequestChoice
                exam="periodic"
                checked={withRequest}
                disabled={busy}
                many
                onChange={setWithRequest}
              />
            )}
            {requestBlocked && (
              <RequestBlocked clientId={clientId} reasons={data.requestReasons} readOnly={false} />
            )}
            {data.leftOut.length > 0 && (
              <section className="grid gap-2" data-testid="client-risk-sheet-copies-left-out">
                <h3 className="text-sm font-semibold">
                  Fără fișă acum:{' '}
                  {data.leftOut.length === 1 ? 'un lucrător' : `${data.leftOut.length} lucrători`}
                </h3>
                <ul className="grid">
                  {data.leftOut.map(({ employee, jobPosition, reasons }) => (
                    <li
                      key={employee.id}
                      className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-row-rule py-2 text-sm first:border-t-0"
                    >
                      <span className="min-w-0 flex-[1_1_14rem]">
                        <span className="font-medium" {...replayMask}>
                          {formatEmployeeName(employee)}
                        </span>
                        <span className="block text-[0.8125rem] text-section-tab-foreground">
                          {reasons
                            .map((reason) =>
                              reason === 'risk_sheet_post_not_issued'
                                ? `Postul ${jobPosition.name} nu are fișă în documentul 14`
                                : copyReasonText[reason]
                            )
                            .join('; ')}
                        </span>
                      </span>
                      {reasons.includes('employee_cnp_missing') ? (
                        <ToEmployeeEdit clientId={clientId} employeeId={employee.id}>
                          Adaugă CNP-ul
                        </ToEmployeeEdit>
                      ) : reasons.includes('employee_commute_missing') ? (
                        <ToEmployeeEdit clientId={clientId} employeeId={employee.id}>
                          Completează naveta
                        </ToEmployeeEdit>
                      ) : reasons.includes('employee_workplace_archived') ? (
                        <ToEmployeeEdit clientId={clientId} employeeId={employee.id}>
                          Schimbă punctul de lucru
                        </ToEmployeeEdit>
                      ) : reasons.includes('risk_sheet_post_not_issued') ? (
                        <ToPosition clientId={clientId} jobPositionId={jobPosition.id} />
                      ) : reasons.includes('risk_sheet_workplace_not_issued') ? (
                        <ToDocuments clientId={clientId} />
                      ) : null}
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </div>
      <DialogFooter className="mt-6">
        <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
          Renunță
        </Button>
        <Button
          type="button"
          data-testid="client-risk-sheet-copies-download"
          disabled={busy || !data || data.readyCount === 0 || requestBlocked}
          onClick={() => void download()}
        >
          {busy && <LoaderCircle aria-hidden="true" className="animate-spin" />}
          {data && data.readyCount > 0
            ? `Descarcă ${data.readyCount === 1 ? 'o fișă' : `${data.readyCount} fișe`}`
            : 'Descarcă'}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}
