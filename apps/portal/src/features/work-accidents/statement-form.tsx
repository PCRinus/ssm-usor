import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import {
  romanianCounties,
  type StatementDeclaredField,
  statementFieldCanBeOmitted,
  type StatementWorkerField,
} from '@ssm-usor/contracts';
import { Button } from '@ssm-usor/ui/components/button';
import { Checkbox } from '@ssm-usor/ui/components/checkbox';
import { Input } from '@ssm-usor/ui/components/input';
import { Label } from '@ssm-usor/ui/components/label';
import { NativeSelect, NativeSelectOption } from '@ssm-usor/ui/components/native-select';
import { Notice } from '@ssm-usor/ui/components/notice';
import { Textarea } from '@ssm-usor/ui/components/textarea';
import { cn } from '@ssm-usor/ui/lib/utils';
import { CircleCheck, IdCard, LoaderCircle, PenLine } from 'lucide-react';
import { type ReactNode, useEffect, useId, useRef, useState } from 'react';

import { savePortalStatementDraft } from '@/api/generated/api';
import { isClientOutdatedError } from '@/api/http';
import { Fact, Facts } from '@/components/facts';
import { cardClass } from '@/components/page';
import { useApiRequest } from '@/lib/request';

import { StatementCorrectionDialog } from './statement-correction-dialog';
import { StatementIdPhoto, type StatementIdReadFields } from './statement-id-photo';
import {
  declarationProblemsOf,
  type DomicilePart,
  draftOf,
  eventDayOf,
  eventTimeOf,
  type IdDocumentType,
  isDeclaration,
  missingFieldsOf,
  type PortalStatement,
  problemsOf,
  romanianDayString,
  type StatementProblem,
  type StatementValues,
  valuesOf,
} from './statement-values';

const saveDelayMs = 1200;

type SaveState = 'idle' | 'saving' | 'saved' | 'failed';

const problemMessages: Record<
  'text' | 'idSeries' | 'idNumber' | 'cnp' | 'confirm',
  MessageDescriptor
> = {
  text: msg`Scrie ce s-a întâmplat.`,
  idSeries: msg`Scrie seria cărții de identitate.`,
  idNumber: msg`Scrie numărul actului de identitate.`,
  cnp: msg`CNP-ul are 13 cifre.`,
  confirm: msg`Bifează că datele tale sunt corecte sau spune ce nu e corect.`,
};

const declaredProblem = msg`Completează sau bifează „nu e cazul”.`;
const requiredProblem = msg`Completează această rubrică.`;

const workerFieldLabels: Record<StatementWorkerField, MessageDescriptor> = {
  cnp: msg`CNP`,
  birthDate: msg`Data nașterii`,
  birthPlace: msg`Locul nașterii`,
  homeAddress: msg`Domiciliul`,
  profession: msg`Profesia`,
};

const declaredWorkerFields = new Set<StatementWorkerField>(['birthPlace', 'profession']);

export function StatementForm({
  participantId,
  organizationName,
  statement,
  onStatement,
  onSign,
  starting,
  startError,
}: {
  participantId: string;
  organizationName: string;
  statement: PortalStatement;
  onStatement: (update: PortalStatement | ((current: PortalStatement) => PortalStatement)) => void;
  onSign: () => void;
  starting: boolean;
  startError: ReactNode;
}) {
  const { t, i18n } = useLingui();
  const apiRequest = useApiRequest();
  const [values, setValues] = useState(() => valuesOf(statement));
  const [confirmed, setConfirmed] = useState(false);
  const [problems, setProblems] = useState<StatementProblem[]>([]);
  const [save, setSave] = useState<SaveState>('idle');
  const [photoKept, setPhotoKept] = useState(statement.idPhotoUploaded);
  const [correcting, setCorrecting] = useState(false);
  const pending = useRef<StatementValues | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inFlight = useRef<Promise<boolean> | null>(null);
  const ids = useId();
  const blocked = statement.signing.blocked;
  const declaration = isDeclaration(statement);

  async function persist(): Promise<boolean> {
    if (inFlight.current) await inFlight.current;
    const next = pending.current;
    if (!next) return true;
    pending.current = null;
    setSave('saving');
    const run = savePortalStatementDraft(participantId, statement.id, draftOf(next), apiRequest)
      .then(({ statement: saved }) => {
        onStatement(saved);
        setSave('saved');
        return true;
      })
      .catch((cause: unknown) => {
        if (!isClientOutdatedError(cause)) setSave('failed');
        if (pending.current === null) pending.current = next;
        return false;
      });
    inFlight.current = run;
    const ok = await run;
    inFlight.current = null;
    return ok;
  }

  const persistLatest = useRef(persist);
  useEffect(() => {
    persistLatest.current = persist;
  });
  useEffect(
    () => () => {
      if (!timer.current) return;
      clearTimeout(timer.current);
      void persistLatest.current();
    },
    []
  );

  function change(
    update: Partial<StatementValues> | ((current: StatementValues) => Partial<StatementValues>)
  ) {
    setValues((current) => {
      const patch = typeof update === 'function' ? update(current) : update;
      const idType = patch.idType ?? current.idType;
      const next = {
        ...current,
        ...patch,
        missing: { ...current.missing, ...patch.missing },
        domicile: { ...current.domicile, ...patch.domicile },
        notApplicable: (patch.notApplicable ?? current.notApplicable).filter((field) =>
          statementFieldCanBeOmitted(field, idType)
        ),
      };
      pending.current = next;
      return next;
    });
    if (problems.length > 0) setProblems([]);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void persist(), saveDelayMs);
  }

  function read(fields: StatementIdReadFields) {
    const fill = (current: string, previous: string, result: string | null) =>
      current === previous ? (result ?? current) : current;
    change((current) => {
      if (current.idType !== fields.documentType) return {};
      return {
        idSeries: fill(
          current.idSeries,
          values.idSeries,
          fields.format === 'electronic' ? '' : fields.series
        ),
        idNumber: fill(current.idNumber, values.idNumber, fields.number),
        idIssuer: fill(current.idIssuer, values.idIssuer, fields.issuer),
        idIssuedOn: fill(current.idIssuedOn, values.idIssuedOn, fields.issuedOn),
      };
    });
    setPhotoKept(true);
    onStatement((current) => ({
      ...current,
      idPhotoUploaded: true,
      idReadsRemaining: fields.remainingReads,
    }));
  }

  async function sign() {
    const found = declaration
      ? declarationProblemsOf(values, confirmed)
      : problemsOf(values, confirmed, statement.declarant);
    setProblems(found);
    if (found.length > 0 || blocked) return;
    if (timer.current) clearTimeout(timer.current);
    if (!(await persist())) return;
    onSign();
  }

  const day = eventDayOf(statement.occurredAt, i18n.locale);
  const missing = missingFieldsOf(statement);
  const { declarant, event } = statement;
  const problemOf = (problem: StatementProblem) =>
    problems.includes(problem)
      ? i18n._(
          problem in problemMessages
            ? problemMessages[problem as keyof typeof problemMessages]
            : statementFieldCanBeOmitted(problem as StatementDeclaredField, values.idType)
              ? declaredProblem
              : requiredProblem
        )
      : null;
  const absent = (field: StatementDeclaredField) => values.notApplicable.includes(field);
  const toggleAbsent = (field: StatementDeclaredField, on: boolean) =>
    change({
      notApplicable: on
        ? [...values.notApplicable, field]
        : values.notApplicable.filter((each) => each !== field),
    });
  const declared = (field: StatementDeclaredField): DeclaredState => ({
    field,
    absent: absent(field),
    error: problemOf(field),
  });
  const domicileInput = (part: DomicilePart, testId: string, field?: StatementDeclaredField) => (
    <Input
      id={`${ids}-domicile-${part}`}
      data-testid={testId}
      className="h-11"
      maxLength={part === 'street' || part === 'locality' ? 200 : 20}
      autoComplete="off"
      disabled={field ? absent(field) : false}
      value={field && absent(field) ? '' : values.domicile[part]}
      aria-invalid={field ? problems.includes(field) : undefined}
      onChange={(e) => change({ domicile: { ...values.domicile, [part]: e.target.value } })}
    />
  );
  const shownMissing = declaration ? [] : missing.filter((field) => field !== 'birthPlace');

  return (
    <div className="grid gap-6" data-testid="statement-form">
      {blocked && <BlockedNotice blocked={blocked} organizationName={organizationName} />}
      <div className="grid items-start gap-5 lg:grid-cols-12 lg:gap-6">
        <div className="grid gap-5 lg:col-span-7 lg:gap-6">
          <section
            aria-labelledby={`${ids}-text`}
            className={cn(cardClass, 'grid gap-3 p-4 max-lg:order-last sm:p-5')}
          >
            <Label id={`${ids}-text`} htmlFor={`${ids}-text-field`} className="text-base">
              <Trans>Ce s-a întâmplat</Trans>
            </Label>
            <p className="text-sm text-muted-foreground" id={`${ids}-text-hint`}>
              {declaration ? (
                <Trans>
                  Scrie cu cuvintele tale când și unde te-ai accidentat, ce făceai și cum s-a
                  întâmplat.
                </Trans>
              ) : (
                <Trans>
                  Scrie cu cuvintele tale ce ai văzut sau ce ai făcut: unde erai, ce s-a întâmplat
                  și în ce ordine.
                </Trans>
              )}
            </p>
            <Textarea
              id={`${ids}-text-field`}
              data-testid="statement-text"
              className="min-h-56 text-base leading-relaxed sm:min-h-72"
              maxLength={20000}
              value={values.statementText}
              aria-describedby={`${ids}-text-hint`}
              aria-invalid={problems.includes('text')}
              onChange={(e) => change({ statementText: e.target.value })}
            />
            <FieldError message={problemOf('text')} />
          </section>

          {!declaration && (
            <section className={cn(cardClass, 'grid divide-y')}>
              <div className="grid gap-3 p-4 sm:p-5">
                <h2 className="text-base font-semibold">
                  <Trans>Părinții</Trans>
                </h2>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field
                    id={`${ids}-father`}
                    label={t`Tatăl, prenumele`}
                    declared={declared('parentOne')}
                    onAbsent={toggleAbsent}
                  >
                    <Input
                      id={`${ids}-father`}
                      data-testid="statement-parent-one"
                      className="h-11"
                      autoComplete="off"
                      disabled={absent('parentOne')}
                      value={absent('parentOne') ? '' : values.parentOne}
                      aria-invalid={problems.includes('parentOne')}
                      onChange={(e) => change({ parentOne: e.target.value })}
                    />
                  </Field>
                  <Field
                    id={`${ids}-mother`}
                    label={t`Mama, prenumele`}
                    declared={declared('parentTwo')}
                    onAbsent={toggleAbsent}
                  >
                    <Input
                      id={`${ids}-mother`}
                      data-testid="statement-parent-two"
                      className="h-11"
                      autoComplete="off"
                      disabled={absent('parentTwo')}
                      value={absent('parentTwo') ? '' : values.parentTwo}
                      aria-invalid={problems.includes('parentTwo')}
                      onChange={(e) => change({ parentTwo: e.target.value })}
                    />
                  </Field>
                </div>
              </div>
              <div className="grid gap-3 p-4 sm:p-5" data-testid="statement-birth">
                <h2 className="text-base font-semibold">
                  <Trans>Locul nașterii</Trans>
                </h2>
                <div className="grid gap-3 sm:grid-cols-2">
                  {declarant.birthPlace === null ? (
                    <Field
                      id={`${ids}-birthPlace`}
                      label={t`Localitatea`}
                      declared={declared('birthPlace')}
                      onAbsent={toggleAbsent}
                    >
                      <Input
                        id={`${ids}-birthPlace`}
                        data-testid="statement-missing-birthPlace"
                        className="h-11"
                        maxLength={200}
                        autoComplete="off"
                        disabled={absent('birthPlace')}
                        value={absent('birthPlace') ? '' : (values.missing.birthPlace ?? '')}
                        aria-invalid={problems.includes('birthPlace')}
                        onChange={(e) => change({ missing: { birthPlace: e.target.value } })}
                      />
                    </Field>
                  ) : (
                    <div className="grid content-start gap-1.5">
                      <p className="text-sm font-medium">
                        <Trans>Localitatea</Trans>
                      </p>
                      <p className="flex min-h-11 items-center" data-testid="statement-birth-place">
                        {declarant.birthPlace}
                      </p>
                    </div>
                  )}
                  <Field
                    id={`${ids}-birth-county`}
                    label={t`Județul`}
                    declared={declared('birthCounty')}
                    onAbsent={toggleAbsent}
                  >
                    <CountySelect
                      id={`${ids}-birth-county`}
                      testId="statement-birth-county"
                      disabled={absent('birthCounty')}
                      value={absent('birthCounty') ? '' : values.birthCounty}
                      invalid={problems.includes('birthCounty')}
                      onChange={(birthCounty) => change({ birthCounty })}
                    />
                  </Field>
                </div>
              </div>
              <div className="grid gap-3 p-4 sm:p-5" data-testid="statement-domicile">
                <h2 className="text-base font-semibold">
                  <Trans>Domiciliul</Trans>
                </h2>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field
                    id={`${ids}-domicile-county`}
                    label={t`Județul`}
                    declared={declared('domicileCounty')}
                    onAbsent={toggleAbsent}
                  >
                    <CountySelect
                      id={`${ids}-domicile-county`}
                      testId="statement-domicile-county"
                      disabled={absent('domicileCounty')}
                      value={absent('domicileCounty') ? '' : values.domicile.county}
                      invalid={problems.includes('domicileCounty')}
                      onChange={(county) => change({ domicile: { ...values.domicile, county } })}
                    />
                  </Field>
                  <Field
                    id={`${ids}-domicile-locality`}
                    label={t`Localitatea`}
                    declared={declared('domicileLocality')}
                    onAbsent={toggleAbsent}
                  >
                    {domicileInput('locality', 'statement-domicile-locality', 'domicileLocality')}
                  </Field>
                </div>
                <Field
                  id={`${ids}-domicile-street`}
                  label={t`Strada`}
                  declared={declared('domicileStreet')}
                  onAbsent={toggleAbsent}
                >
                  {domicileInput('street', 'statement-domicile-street', 'domicileStreet')}
                </Field>
                <div className="grid grid-cols-3 gap-3 sm:grid-cols-6">
                  <Field id={`${ids}-domicile-number`} label={t`Nr.`}>
                    {domicileInput('number', 'statement-domicile-number')}
                  </Field>
                  <Field id={`${ids}-domicile-block`} label={t`Bl.`}>
                    {domicileInput('block', 'statement-domicile-block')}
                  </Field>
                  <Field id={`${ids}-domicile-entrance`} label={t`Sc.`}>
                    {domicileInput('entrance', 'statement-domicile-entrance')}
                  </Field>
                  <Field id={`${ids}-domicile-floor`} label={t`Et.`}>
                    {domicileInput('floor', 'statement-domicile-floor')}
                  </Field>
                  <Field id={`${ids}-domicile-apartment`} label={t`Ap.`}>
                    {domicileInput('apartment', 'statement-domicile-apartment')}
                  </Field>
                  <Field id={`${ids}-domicile-sector`} label={t`Sector`}>
                    {domicileInput('sector', 'statement-domicile-sector')}
                  </Field>
                </div>
              </div>
              <IdBlock
                ids={ids}
                values={values}
                change={change}
                photoKept={photoKept}
                idSeriesError={problemOf('idSeries')}
                idNumberError={problemOf('idNumber')}
                declared={declared}
                onAbsent={toggleAbsent}
                slot={
                  <StatementIdPhoto
                    participantId={participantId}
                    statementId={statement.id}
                    remainingReads={statement.idReadsRemaining}
                    beforeRead={persist}
                    onRead={read}
                    onLimitReached={() =>
                      onStatement((current) => ({ ...current, idReadsRemaining: 0 }))
                    }
                  />
                }
              />
            </section>
          )}
        </div>

        <div className="grid gap-5 max-lg:order-first lg:col-span-5 lg:gap-6">
          <section
            aria-labelledby={`${ids}-event`}
            className={cn(cardClass, 'grid gap-3 p-4 sm:p-5')}
          >
            <h2 id={`${ids}-event`} className="text-base font-semibold">
              <Trans>Evenimentul</Trans>
            </h2>
            <Facts layout="rows" testId="statement-event">
              <Fact label={t`Data și ora`}>
                {day}, {eventTimeOf(statement.occurredAt, i18n.locale)}
              </Fact>
              <Fact label={t`Locul`}>{event.place ?? '—'}</Fact>
              {event.involved.length > 0 && (
                <Fact label={t`Implicat`}>{event.involved.join(', ')}</Fact>
              )}
            </Facts>
          </section>

          <section
            aria-labelledby={`${ids}-you`}
            data-testid="statement-declarant"
            className={cn(cardClass, 'grid gap-3 p-4 sm:p-5')}
          >
            <h2 id={`${ids}-you`} className="text-base font-semibold">
              <Trans>Datele tale</Trans>
            </h2>
            <Facts layout="rows">
              <Fact label={t`Nume`}>
                {declarant.firstName} {declarant.lastName}
              </Fact>
              {declarant.cnp !== null && (
                <Fact label={t`CNP`}>
                  <span className="tracking-wide tabular-nums">{declarant.cnp}</span>
                </Fact>
              )}
              {declarant.birthDate !== null && (
                <Fact label={t`Data nașterii`}>
                  {romanianDayString(declarant.birthDate, i18n.locale)}
                  {declarant.birthPlace !== null && `, ${declarant.birthPlace}`}
                </Fact>
              )}
              {declarant.profession !== null && (
                <Fact label={t`Profesia`}>{declarant.profession}</Fact>
              )}
              <Fact label={t`Angajator`}>
                {declarant.employedSince
                  ? t`${declarant.employer}, din ${romanianDayString(declarant.employedSince, i18n.locale)}`
                  : declarant.employer}
              </Fact>
              <Fact label={t`Funcția`}>{declarant.jobTitle}</Fact>
              {declarant.workplace !== null && (
                <Fact label={t`Locul de muncă`}>{declarant.workplace}</Fact>
              )}
            </Facts>

            {shownMissing.length > 0 && (
              <div className="grid gap-3 border-t pt-4" data-testid="statement-missing-fields">
                <p className="text-sm text-muted-foreground">
                  <Trans>
                    Angajatorul nu are aceste date. Completează-le; rămân doar pe declarație.
                  </Trans>
                </p>
                {shownMissing.map((field) => (
                  <Field
                    key={field}
                    id={`${ids}-${field}`}
                    label={i18n._(workerFieldLabels[field])}
                    declared={
                      declaredWorkerFields.has(field)
                        ? declared(field as StatementDeclaredField)
                        : undefined
                    }
                    onAbsent={toggleAbsent}
                  >
                    <Input
                      id={`${ids}-${field}`}
                      data-testid={`statement-missing-${field}`}
                      className="h-11"
                      type={field === 'birthDate' ? 'date' : 'text'}
                      inputMode={field === 'cnp' ? 'numeric' : undefined}
                      maxLength={field === 'cnp' ? 13 : 500}
                      autoComplete="off"
                      disabled={field === 'profession' && absent('profession')}
                      value={
                        field === 'profession' && absent('profession')
                          ? ''
                          : (values.missing[field] ?? '')
                      }
                      aria-invalid={
                        (field === 'cnp' || field === 'profession') && problems.includes(field)
                      }
                      onChange={(e) => change({ missing: { [field]: e.target.value } })}
                    />
                    {field === 'cnp' && <FieldError message={problemOf('cnp')} />}
                  </Field>
                ))}
              </div>
            )}

            <div className="grid gap-2 border-t pt-4 sm:flex sm:items-center sm:justify-between">
              <Label className="flex min-h-11 items-center gap-3 text-[0.9375rem] font-medium">
                <Checkbox
                  data-testid="statement-confirm"
                  checked={confirmed}
                  aria-invalid={problems.includes('confirm')}
                  onCheckedChange={(checked) => {
                    setConfirmed(checked === true);
                    setProblems([]);
                  }}
                />
                <Trans>Datele sunt corecte</Trans>
              </Label>
              <button
                type="button"
                data-testid="statement-correction"
                className="min-h-11 w-fit text-sm font-medium underline underline-offset-4"
                onClick={() => setCorrecting(true)}
              >
                <Trans>Ceva nu e corect?</Trans>
              </button>
            </div>
            <FieldError message={problemOf('confirm')} />
            {statement.correctionReportedAt && (
              <p
                data-testid="statement-correction-reported"
                className="flex items-start gap-2 text-sm text-foreground/80"
              >
                <CircleCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary" />
                <Trans>Am anunțat specialistul. Când corectează datele, le vezi aici.</Trans>
              </p>
            )}
          </section>
        </div>
      </div>

      <div className="grid gap-3">
        {problems.length > 0 && (
          <p role="alert" data-testid="statement-problems" className="text-sm text-destructive">
            <Trans>Mai e ceva de completat înainte de semnare.</Trans>
          </p>
        )}
        {startError}
        {!blocked && (
          <div className="grid gap-2 sm:flex sm:items-center sm:gap-4">
            <Button
              type="button"
              data-testid="statement-sign"
              className="h-12 w-full text-base sm:w-fit sm:px-8"
              disabled={starting}
              onClick={() => void sign()}
            >
              {starting ? (
                <LoaderCircle aria-hidden="true" className="animate-spin" />
              ) : (
                <PenLine aria-hidden="true" />
              )}
              {statement.signing.channel === 'sms' ? t`Semnează cu cod SMS` : t`Semnează cu cod`}
            </Button>
            {statement.signing.addressHint && (
              <p className="text-sm text-muted-foreground" data-testid="statement-code-hint">
                {statement.signing.channel === 'sms'
                  ? t`Codul vine prin SMS la ${statement.signing.addressHint}.`
                  : t`Codul vine pe e-mail la ${statement.signing.addressHint}.`}
              </p>
            )}
          </div>
        )}
        <SaveStatus state={save} />
      </div>

      <StatementCorrectionDialog
        participantId={participantId}
        statementId={statement.id}
        organizationName={organizationName}
        open={correcting}
        onOpenChange={setCorrecting}
        onReported={onStatement}
      />
    </div>
  );
}

function IdBlock({
  ids,
  values,
  change,
  photoKept,
  idSeriesError,
  idNumberError,
  declared,
  onAbsent,
  slot,
}: {
  ids: string;
  values: StatementValues;
  change: (patch: Partial<StatementValues>) => void;
  photoKept: boolean;
  idSeriesError: string | null;
  idNumberError: string | null;
  declared: (field: StatementDeclaredField) => DeclaredState;
  onAbsent: (field: StatementDeclaredField, on: boolean) => void;
  slot: ReactNode;
}) {
  const { t } = useLingui();
  const ci = values.idType === 'ci';
  const issuer = declared('idIssuer');
  const issuedOn = declared('idIssuedOn');
  return (
    <div className="grid gap-3 p-4 sm:p-5" data-testid="statement-id-block">
      <h2 className="text-base font-semibold">
        <Trans>Actul de identitate</Trans>
      </h2>
      <div className="grid gap-3 rounded-lg border bg-muted/60 p-3 sm:p-4">
        <Field id={`${ids}-id-type`} label={t`Tipul actului`}>
          <NativeSelect
            id={`${ids}-id-type`}
            data-testid="statement-id-type"
            value={values.idType}
            onChange={(e) => change({ idType: e.target.value as IdDocumentType })}
          >
            <NativeSelectOption value="ci">{t`Carte de identitate (buletin)`}</NativeSelectOption>
            <NativeSelectOption value="passport">{t`Pașaport`}</NativeSelectOption>
            <NativeSelectOption value="residence_permit">{t`Permis de ședere`}</NativeSelectOption>
          </NativeSelect>
        </Field>
        {ci && slot}
        <div className={cn('grid gap-3', ci ? 'grid-cols-[5.5rem_1fr]' : 'grid-cols-1')}>
          {ci && (
            <Field id={`${ids}-id-series`} label={t`Seria`}>
              <Input
                id={`${ids}-id-series`}
                data-testid="statement-id-series"
                className="h-11 uppercase"
                maxLength={20}
                autoComplete="off"
                value={values.idSeries}
                aria-required="true"
                aria-invalid={idSeriesError !== null}
                onChange={(e) => change({ idSeries: e.target.value.toUpperCase() })}
              />
              <FieldError message={idSeriesError} />
            </Field>
          )}
          <Field id={`${ids}-id-number`} label={t`Numărul`}>
            <Input
              id={`${ids}-id-number`}
              data-testid="statement-id-number"
              className="h-11 tabular-nums"
              maxLength={30}
              autoComplete="off"
              value={values.idNumber}
              aria-invalid={idNumberError !== null}
              onChange={(e) => change({ idNumber: e.target.value })}
            />
            <FieldError message={idNumberError} />
          </Field>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field
            id={`${ids}-id-issuer`}
            label={t`Eliberat de`}
            declared={issuer}
            onAbsent={ci ? undefined : onAbsent}
          >
            <Input
              id={`${ids}-id-issuer`}
              data-testid="statement-id-issuer"
              className="h-11"
              maxLength={200}
              autoComplete="off"
              disabled={issuer.absent}
              aria-required={ci}
              value={issuer.absent ? '' : values.idIssuer}
              aria-invalid={issuer.error !== null}
              onChange={(e) => change({ idIssuer: e.target.value })}
            />
          </Field>
          <Field
            id={`${ids}-id-issued-on`}
            label={t`Eliberat la`}
            declared={issuedOn}
            onAbsent={ci ? undefined : onAbsent}
          >
            <Input
              id={`${ids}-id-issued-on`}
              data-testid="statement-id-issued-on"
              className="h-11"
              type="date"
              disabled={issuedOn.absent}
              aria-required={ci}
              value={issuedOn.absent ? '' : values.idIssuedOn}
              aria-invalid={issuedOn.error !== null}
              onChange={(e) => change({ idIssuedOn: e.target.value })}
            />
          </Field>
        </div>
        {photoKept && (
          <p
            data-testid="statement-id-photo-kept"
            className="flex items-center gap-2 text-sm text-foreground/80"
          >
            <IdCard aria-hidden="true" className="size-4 text-primary" />
            <Trans>Poza actului e păstrată cu declarația.</Trans>
          </p>
        )}
      </div>
    </div>
  );
}

function BlockedNotice({
  blocked,
  organizationName,
}: {
  blocked: NonNullable<PortalStatement['signing']['blocked']>;
  organizationName: string;
}) {
  return (
    <Notice
      variant="info"
      data-testid="statement-blocked"
      data-reason={blocked}
      title={<Trans>Declarația ta se dă pe hârtie</Trans>}
    >
      {blocked === 'agreement_withdrawn' ? (
        <Trans>
          Ai retras acordul de semnare electronică. Specialistul îți dă declarația pe hârtie.
        </Trans>
      ) : blocked === 'sms_on_trial' ? (
        <Trans>
          Codul de semnare ți-ar veni prin SMS, dar {organizationName} nu trimite încă SMS-uri.
          Specialistul îți dă declarația pe hârtie, s-o completezi și s-o semnezi de mână.
        </Trans>
      ) : (
        <Trans>
          Nu avem un e-mail sau un telefon la care să-ți trimitem codul de semnare. Specialistul îți
          dă declarația pe hârtie, s-o completezi și s-o semnezi de mână.
        </Trans>
      )}
    </Notice>
  );
}

function SaveStatus({ state }: { state: SaveState }) {
  if (state === 'idle') return null;
  return (
    <p
      role="status"
      data-testid="statement-save-status"
      data-state={state}
      className={cn('text-sm', state === 'failed' ? 'text-destructive' : 'text-muted-foreground')}
    >
      {state === 'saving' ? (
        <Trans>Se salvează…</Trans>
      ) : state === 'saved' ? (
        <Trans>Salvat. Poți reveni oricând să continui.</Trans>
      ) : (
        <Trans>Nu am putut salva. Încercăm din nou la următoarea modificare.</Trans>
      )}
    </p>
  );
}

type DeclaredState = {
  field: StatementDeclaredField;
  absent: boolean;
  error: string | null;
};

function Field({
  id,
  label,
  declared,
  onAbsent,
  children,
}: {
  id: string;
  label: string;
  declared?: DeclaredState;
  onAbsent?: (field: StatementDeclaredField, on: boolean) => void;
  children: ReactNode;
}) {
  return (
    <div className="grid content-start gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {declared && onAbsent && (
        <Label className="flex min-h-9 w-fit items-center gap-2 text-sm font-normal text-muted-foreground">
          <Checkbox
            data-testid={`statement-absent-${declared.field}`}
            checked={declared.absent}
            onCheckedChange={(checked) => onAbsent(declared.field, checked === true)}
          />
          <Trans>nu e cazul</Trans>
        </Label>
      )}
      {declared && <FieldError message={declared.error} />}
    </div>
  );
}

function CountySelect({
  id,
  testId,
  value,
  disabled,
  invalid,
  onChange,
}: {
  id: string;
  testId: string;
  value: string;
  disabled: boolean;
  invalid: boolean;
  onChange: (county: string) => void;
}) {
  const { t } = useLingui();
  const listed = value === '' || romanianCounties.some((county) => county.name === value);
  return (
    <NativeSelect
      id={id}
      data-testid={testId}
      value={value}
      disabled={disabled}
      aria-invalid={invalid}
      onChange={(e) => onChange(e.target.value)}
    >
      <NativeSelectOption value="">{t`Alege județul`}</NativeSelectOption>
      {!listed && <NativeSelectOption value={value}>{value}</NativeSelectOption>}
      {romanianCounties.map((county) => (
        <NativeSelectOption key={county.code} value={county.name}>
          {county.name}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  );
}

function FieldError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="text-sm text-destructive">
      {message}
    </p>
  );
}
