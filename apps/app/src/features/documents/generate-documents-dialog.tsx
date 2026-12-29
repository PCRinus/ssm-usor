import { zodResolver } from '@hookform/resolvers/zod';
import {
  countOf,
  type DocumentSet,
  documentSetTypeKeys,
  isDatedDocumentType,
} from '@ssm-usor/contracts';
import { Button } from '@ssm-usor/ui/components/button';
import { Input } from '@ssm-usor/ui/components/input';
import { NativeSelect, NativeSelectOption } from '@ssm-usor/ui/components/native-select';
import { Notice } from '@ssm-usor/ui/components/notice';
import { Skeleton } from '@ssm-usor/ui/components/skeleton';
import { toast } from '@ssm-usor/ui/lib/toast';
import { Link } from '@tanstack/react-router';
import { Controller, useForm } from 'react-hook-form';

import {
  type ClientDocumentListResponse,
  getListClientDocumentsQueryKey,
  useGenerateClientDocuments,
} from '@/api/generated/api';
import { apiErrorBody, ApiHttpError } from '@/api/http';
import { useApi } from '@/api/use-api';
import { replayShow } from '@/app/observability/replay-masking';
import { DatePicker } from '@/components/date-picker';
import {
  FormDialogCancel,
  FormDialogContent,
  ResponsiveFormDialog,
} from '@/components/form-dialog';
import { Field } from '@/components/form-field';
import { LoadFailed } from '@/components/load-failed';
import { useRevealErrors } from '@/components/use-reveal-errors';
import { MissingDataList } from '@/features/missing-data/missing-data-list';
import { countRows, missingCountLabel } from '@/features/missing-data/missing-rows';
import { useStartWayBack } from '@/features/missing-data/way-back';
import { commonFailure } from '@/lib/api-errors';
import { todayIso } from '@/lib/dates';

import {
  appliesAt,
  fireSafetyHeadcountRule,
  fromFiftyWorkersGap,
  periodHint,
  workersRepresentativesRule,
} from './document-labels';
import { documentSetCopy, setParams } from './document-sets';
import {
  currentHalfYear,
  generateDocumentsFormSchema,
  type GenerateDocumentsFormValues,
  toGenerateDocumentsRequest,
} from './generate-documents-schema';
import { MissingRowAction } from './missing-row-action';
import { usePackReadiness } from './use-pack-readiness';
import { WaitingDocument } from './waiting-document';

export function GenerateDocumentsDialog({
  set,
  clientId,
  userId,
  open,
  lastGeneration,
  firstDecisionNumber,
  generatedTypeKeys,
  lackingTypeKeys,
  notApplicable,
  onClose,
}: {
  set: DocumentSet;
  clientId: string;
  userId: string;
  open: boolean;
  lastGeneration: ClientDocumentListResponse['lastGeneration'];
  firstDecisionNumber: ClientDocumentListResponse['firstDecisionNumber'];
  generatedTypeKeys: readonly string[];
  /** The set's documents that apply to the client and that it does not have. */
  lackingTypeKeys: readonly string[];
  notApplicable: readonly string[];
  onClose: () => void;
}) {
  return (
    <ResponsiveFormDialog open={open} onClose={onClose}>
      {open && (
        <GenerateDocumentsForm
          set={set}
          clientId={clientId}
          userId={userId}
          lastGeneration={lastGeneration}
          firstDecisionNumber={firstDecisionNumber}
          generatedTypeKeys={generatedTypeKeys}
          lackingTypeKeys={lackingTypeKeys}
          notApplicable={notApplicable}
          onClose={onClose}
        />
      )}
    </ResponsiveFormDialog>
  );
}

function GenerateDocumentsForm({
  set,
  clientId,
  userId,
  lastGeneration,
  firstDecisionNumber,
  generatedTypeKeys,
  lackingTypeKeys,
  notApplicable,
  onClose,
}: {
  set: DocumentSet;
  clientId: string;
  userId: string;
  lastGeneration: ClientDocumentListResponse['lastGeneration'];
  firstDecisionNumber: ClientDocumentListResponse['firstDecisionNumber'];
  generatedTypeKeys: readonly string[];
  lackingTypeKeys: readonly string[];
  notApplicable: readonly string[];
  onClose: () => void;
}) {
  const { request, queryClient } = useApi();
  const {
    readiness,
    isOwner,
    blocking: missing,
    waiting,
  } = usePackReadiness(clientId, set, generatedTypeKeys);
  const occupationalSafety = set === 'occupational_safety';
  const { templatesUnavailable } = documentSetCopy[set];
  const generate = useGenerateClientDocuments({ request });
  const startWayBack = useStartWayBack();
  const form = useForm<GenerateDocumentsFormValues>({
    resolver: zodResolver(generateDocumentsFormSchema(set)),
    defaultValues: {
      issueDate: lastGeneration?.issueDate ?? todayIso(),
      firstDecisionNumber: '1',
      ...currentHalfYear(),
    },
  });
  const formRef = useRevealErrors(form);
  const { errors, isSubmitting: busy } = form.formState;
  // The cached answer predates what was filled in since, so it waits for the one asked above.
  const checking = readiness.isPending || (readiness.isFetching && !readiness.isFetchedAfterMount);
  const fiftyWorkersGap =
    !checking && !readiness.isError && occupationalSafety && readiness.data
      ? fromFiftyWorkersGap(readiness.data.currentEmployeeCount)
      : null;
  const ready = !checking && readiness.isSuccess && readiness.data.ready === true;
  const evaluatorHint = readiness.data?.hints.includes('provider.riskEvaluator') === true;
  const ionizingHint =
    readiness.data?.hints.includes('risk_factor_sheets.ionizing_radiation') === true;
  const datedTypeKeys = readiness.data
    ? documentSetTypeKeys[set]
        .filter(isDatedDocumentType)
        .filter((typeKey) => appliesAt(typeKey, readiness.data.currentEmployeeCount))
    : [];
  const asksPeriod = datedTypeKeys.length > 0;
  const asksFirstNumber = firstDecisionNumber === null;
  // Generating would make nothing: every document the client lacks waits for data of its own.
  const onlyWaiting =
    !asksPeriod &&
    lackingTypeKeys.length > 0 &&
    lackingTypeKeys.every((typeKey) => waiting.some((each) => each.typeKey === typeKey));
  const nothingToGenerate = !asksPeriod && lackingTypeKeys.length === 0;
  const canGenerate = ready && !onlyWaiting && !nothingToGenerate;

  const onSubmit = form.handleSubmit(async (values) => {
    if (!canGenerate) return;
    try {
      const result = await generate.mutateAsync({
        clientId,
        data: toGenerateDocumentsRequest(values, { asksFirstNumber, asksPeriod }),
        params: setParams(set),
      });
      await queryClient.invalidateQueries({ queryKey: getListClientDocumentsQueryKey(clientId) });
      toast.success(
        result.created.length === 1
          ? 'A fost generat un document.'
          : `Au fost generate ${countOf(result.created.length, 'document', 'documente')}.`
      );
      onClose();
    } catch (cause) {
      const body = apiErrorBody(cause);
      if (body?.reason === 'missing_document_data') {
        // Someone changed the data since the form opened: show what is missing now.
        await readiness.refetch();
        return;
      }
      form.setError('root.server', {
        message:
          commonFailure(cause) ??
          (cause instanceof ApiHttpError && cause.status === 409
            ? 'Clientul este arhivat, așa că nu i se mai generează documente.'
            : cause instanceof ApiHttpError && cause.status === 503 && templatesUnavailable
              ? templatesUnavailable
              : 'Nu am putut genera documentele. Verifică conexiunea și încearcă din nou.'),
      });
    }
  });

  return (
    <FormDialogContent
      data-testid="generate-documents-dialog"
      className="sm:max-w-2xl"
      title="Generează documentația"
      form={{ ref: formRef, onSubmit: (event) => void onSubmit(event) }}
      saving={busy}
      dirty={form.formState.isDirty}
      error={
        errors.root?.server && (
          <Notice variant="destructive" data-testid="generate-error">
            {errors.root.server.message}
          </Notice>
        )
      }
      footer={
        <>
          {canGenerate || (form.formState.isDirty && !nothingToGenerate) ? (
            <FormDialogCancel disabled={busy} />
          ) : (
            <Button type="button" variant="ghost" disabled={busy} onClick={onClose}>
              Închide
            </Button>
          )}
          {canGenerate && (
            <Button type="submit" data-testid="generate-submit" disabled={busy}>
              {busy ? 'Se generează…' : 'Generează'}
            </Button>
          )}
        </>
      }
    >
      <div className="grid gap-5">
        {checking ? (
          <Skeleton className="h-28 w-full" />
        ) : readiness.isError ? (
          <LoadFailed
            error={readiness.error}
            busy={readiness.isFetching}
            onRetry={() => void readiness.refetch()}
          >
            Nu am putut verifica datele clientului.
          </LoadFailed>
        ) : (
          <Notice variant="info" data-testid="generate-headcount">
            {occupationalSafety
              ? workersRepresentativesRule(
                  readiness.data.currentEmployeeCount,
                  generatedTypeKeys.includes('decision_workers_representative')
                )
              : fireSafetyHeadcountRule(
                  readiness.data.currentEmployeeCount,
                  generatedTypeKeys,
                  notApplicable
                )}
          </Notice>
        )}
        {fiftyWorkersGap && (
          <Notice variant="warning" data-testid="generate-from-fifty-workers">
            {fiftyWorkersGap}
          </Notice>
        )}
        {canGenerate && evaluatorHint && (
          <Notice
            variant="info"
            data-testid="generate-evaluator-hint"
            action={
              isOwner && (
                <Button asChild variant="outline" size="sm">
                  <Link
                    to="/organizatie/abilitari"
                    search={{ focus: 'risk-evaluator' }}
                    onClick={() => startWayBack({ userId, clientId, to: 'documents' })}
                  >
                    Completează evaluatorul
                  </Link>
                </Button>
              )
            }
          >
            Niciun evaluator de riscuri în Abilitări: decizia privind echipa de evaluare și
            evaluarea riscurilor te numesc pe tine coordonator, cu titlul din profilul tău.
            {isOwner ? '' : ' Un admin al organizației poate completa evaluatorul.'}
          </Notice>
        )}
        {canGenerate && ionizingHint && (
          <Notice variant="info" data-testid="generate-ionizing-hint">
            Un post lucrează cu radiații ionizante: partea specială a fișei lui din documentul 14
            rămâne necompletată. O completezi de mână, din evidența dozimetrică individuală a
            lucrătorului, înainte de semnare.
          </Notice>
        )}
        {nothingToGenerate && ready && (
          <Notice variant="info">Toate documentele din acest set sunt deja generate.</Notice>
        )}
        {checking ||
        !readiness.isSuccess ||
        ((onlyWaiting || nothingToGenerate) && ready) ? null : !ready ? (
          <div data-testid="generate-missing" className="grid gap-4">
            <p className="text-sm">
              <strong data-testid="generate-missing-count" className="font-semibold">
                {missingCountLabel(countRows(missing))}
              </strong>{' '}
              <span className="text-muted-foreground">
                înainte de generare: documentele nu lasă niciun câmp gol.
              </span>
            </p>
            <MissingDataList
              groups={missing}
              testId="generate-missing"
              onFollow={(row) => {
                startWayBack({
                  userId,
                  clientId,
                  to: occupationalSafety ? 'documents' : 'fire-safety-documents',
                  currentKey: row.key,
                });
                onClose();
              }}
              renderAction={(action) => <MissingRowAction clientId={clientId} action={action} />}
            />
          </div>
        ) : (
          <div className="grid gap-5 sm:grid-cols-2">
            <Field
              id="generate-issue-date"
              label="Data documentelor"
              className={asksFirstNumber ? undefined : 'sm:col-span-2'}
              mark="required"
              hint="De obicei data de început a contractului de prestări servicii cu acest client, nu a contractelor de muncă."
              error={errors.issueDate}
            >
              <Controller
                control={form.control}
                name="issueDate"
                render={({ field }) => (
                  <DatePicker
                    id="generate-issue-date"
                    testId="generate-issue-date"
                    value={field.value}
                    onChange={field.onChange}
                    onBlur={field.onBlur}
                    disabled={busy}
                    required
                    invalid={Boolean(errors.issueDate)}
                    describedBy={
                      errors.issueDate ? 'generate-issue-date-error' : 'generate-issue-date-hint'
                    }
                  />
                )}
              />
            </Field>
            {asksFirstNumber && (
              <Field
                id="generate-first-number"
                label={occupationalSafety ? 'Numărul primei decizii' : 'Numărul primei decizii SU'}
                mark="required"
                hint={
                  occupationalSafety
                    ? 'Deciziile primesc numere consecutive.'
                    : 'Celelalte decizii primesc numere după locul lor în biblioraft.'
                }
                error={errors.firstDecisionNumber}
              >
                <Input
                  required
                  id="generate-first-number"
                  data-testid="generate-first-number"
                  {...replayShow}
                  inputMode="numeric"
                  autoComplete="off"
                  disabled={busy}
                  aria-invalid={Boolean(errors.firstDecisionNumber)}
                  aria-describedby={
                    errors.firstDecisionNumber
                      ? 'generate-first-number-error'
                      : 'generate-first-number-hint'
                  }
                  {...form.register('firstDecisionNumber')}
                />
              </Field>
            )}
            {asksPeriod && (
              <>
                <Field
                  id="generate-period-half"
                  label="Semestrul de referință"
                  mark="required"
                  hint={periodHint(datedTypeKeys)}
                >
                  <NativeSelect
                    required
                    id="generate-period-half"
                    data-testid="generate-period-half"
                    {...replayShow}
                    disabled={busy}
                    aria-describedby="generate-period-half-hint"
                    {...form.register('periodHalf')}
                  >
                    <NativeSelectOption value="1">
                      Semestrul I (ianuarie – iunie)
                    </NativeSelectOption>
                    <NativeSelectOption value="2">
                      Semestrul II (iulie – decembrie)
                    </NativeSelectOption>
                  </NativeSelect>
                </Field>
                <Field id="generate-period" label="Anul" mark="required" error={errors.periodYear}>
                  <Input
                    required
                    id="generate-period"
                    data-testid="generate-period"
                    {...replayShow}
                    inputMode="numeric"
                    autoComplete="off"
                    disabled={busy}
                    aria-invalid={Boolean(errors.periodYear)}
                    aria-describedby={errors.periodYear ? 'generate-period-error' : undefined}
                    {...form.register('periodYear')}
                  />
                </Field>
              </>
            )}
          </div>
        )}
        {!checking &&
          waiting.map((each) => (
            <WaitingDocument
              key={each.typeKey}
              document={each}
              clientId={clientId}
              userId={userId}
              set={set}
              onClose={onClose}
              onlyWaiting={onlyWaiting}
            />
          ))}
      </div>
    </FormDialogContent>
  );
}
