import { zodResolver } from '@hookform/resolvers/zod';
import {
  countOf,
  decisionOrdinal,
  type DocumentSet,
  documentSetTypeKeys,
  isDatedDocumentType,
  numberedTitle,
} from '@ssm-usor/contracts';
import { Button } from '@ssm-usor/ui/components/button';
import {
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@ssm-usor/ui/components/dialog';
import { Input } from '@ssm-usor/ui/components/input';
import { NativeSelect, NativeSelectOption } from '@ssm-usor/ui/components/native-select';
import { Notice } from '@ssm-usor/ui/components/notice';
import { Skeleton } from '@ssm-usor/ui/components/skeleton';
import { toast } from '@ssm-usor/ui/lib/toast';
import { Link } from '@tanstack/react-router';
import { Controller, useForm } from 'react-hook-form';

import {
  type ClientDocumentListResponse,
  getGetDocumentReadinessQueryKey,
  getListClientDocumentsQueryKey,
  useGenerateClientDocuments,
  useGetDocumentReadiness,
} from '@/api/generated/api';
import { apiErrorBody, ApiHttpError } from '@/api/http';
import { useApi } from '@/api/use-api';
import { replayShow } from '@/app/observability/replay-masking';
import { useHoldOpen } from '@/components/close-guard';
import { DatePicker } from '@/components/date-picker';
import { FormDialog } from '@/components/form-dialog';
import { Field } from '@/components/form-field';
import { LoadFailed } from '@/components/load-failed';
import { useRevealErrors } from '@/components/use-reveal-errors';
import { useMe } from '@/features/account/use-me';
import { useDocumentMissingActions } from '@/features/missing-data/document-missing-action';
import { MissingDataList } from '@/features/missing-data/missing-data-list';
import {
  countRows,
  documentMissingGroups,
  missingCountLabel,
} from '@/features/missing-data/missing-rows';
import { useStartWayBack } from '@/features/missing-data/way-back';
import { commonFailure } from '@/lib/api-errors';
import { todayIso } from '@/lib/dates';

import {
  appliesAt,
  fireSafetyHeadcountRule,
  fromFiftyWorkersGap,
  notGeneratedTitles,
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

export function GenerateDocumentsDialog({
  set,
  clientId,
  userId,
  open,
  lastGeneration,
  existingFirst,
  generatedTypeKeys,
  lackingTypeKeys,
  notApplicable,
  onClose,
}: {
  set: DocumentSet;
  clientId: string;
  userId: string;
  open: boolean;
  existingFirst: number | null;
  lastGeneration: ClientDocumentListResponse['lastGeneration'];
  generatedTypeKeys: readonly string[];
  /** The set's documents that apply to the client and that it does not have. */
  lackingTypeKeys: readonly string[];
  notApplicable: readonly string[];
  onClose: () => void;
}) {
  return (
    <FormDialog open={open} onClose={onClose}>
      {open && (
        <GenerateDocumentsForm
          set={set}
          clientId={clientId}
          userId={userId}
          lastGeneration={lastGeneration}
          existingFirst={existingFirst}
          generatedTypeKeys={generatedTypeKeys}
          lackingTypeKeys={lackingTypeKeys}
          notApplicable={notApplicable}
          onClose={onClose}
        />
      )}
    </FormDialog>
  );
}

function GenerateDocumentsForm({
  set,
  clientId,
  userId,
  lastGeneration,
  existingFirst,
  generatedTypeKeys,
  lackingTypeKeys,
  notApplicable,
  onClose,
}: {
  set: DocumentSet;
  clientId: string;
  userId: string;
  existingFirst: number | null;
  lastGeneration: ClientDocumentListResponse['lastGeneration'];
  generatedTypeKeys: readonly string[];
  lackingTypeKeys: readonly string[];
  notApplicable: readonly string[];
  onClose: () => void;
}) {
  const { request, queryClient, key } = useApi();
  // Asked again every time the form opens: the data is filled in on other pages.
  const readiness = useGetDocumentReadiness(clientId, setParams(set), {
    request,
    query: {
      queryKey: key(getGetDocumentReadinessQueryKey(clientId, setParams(set))),
      staleTime: 0,
    },
  });
  const occupationalSafety = set === 'occupational_safety';
  const { templatesUnavailable } = documentSetCopy[set];
  const generate = useGenerateClientDocuments({ request });
  // Only an owner can fill in the organization's details; a specialist is told whom to ask.
  const isOwner = useMe().data?.membership?.role === 'owner';
  const startWayBack = useStartWayBack();
  const missing = readiness.data
    ? documentMissingGroups({
        missing: readiness.data.missing,
        readinessLoaded: readiness.isSuccess,
        clientId,
        clash: readiness.data.workersRepresentativeClash,
        currentEmployeeCount: readiness.data.currentEmployeeCount,
        undecidedJobPositions: readiness.data.undecidedJobPositions,
        incompleteRiskEvaluations: readiness.data.incompleteRiskEvaluations,
        incompleteFireSubstances: readiness.data.incompleteFireSubstances,
        workplacesWithoutExtinguisher: readiness.data.workplacesWithoutExtinguisher,
        canEditOrganization: isOwner,
        set,
      })
    : [];
  // A document that exists is not generated with the set, whatever it waits for.
  const waiting = (readiness.data?.waitingDocuments ?? [])
    .filter((each) => !generatedTypeKeys.includes(each.typeKey))
    .map((each) => ({
      typeKey: each.typeKey,
      title: numberedTitle(each.typeKey, notGeneratedTitles[each.typeKey]),
      groups: documentMissingGroups({
        missing: each.missing,
        clientId,
        clash: null,
        undecidedJobPositions: [],
        unansweredRiskSheets: readiness.data?.unansweredRiskSheets,
        canEditOrganization: isOwner,
        set,
      }),
    }));
  // The cached answer predates what was filled in since, so it waits for the one asked above.
  const checking = readiness.isPending || (readiness.isFetching && !readiness.isFetchedAfterMount);
  const fiftyWorkersGap =
    !checking && !readiness.isError && occupationalSafety && readiness.data
      ? fromFiftyWorkersGap(readiness.data.currentEmployeeCount)
      : null;
  const ready = !checking && readiness.isSuccess && readiness.data.ready;
  const evaluatorHint = readiness.data?.hints.includes('provider.riskEvaluator') === true;
  const ionizingHint =
    readiness.data?.hints.includes('risk_factor_sheets.ionizing_radiation') === true;
  const datedTypeKeys = readiness.data
    ? documentSetTypeKeys[set]
        .filter(isDatedDocumentType)
        .filter((typeKey) => appliesAt(typeKey, readiness.data.currentEmployeeCount))
    : [];
  const asksPeriod = datedTypeKeys.length > 0;
  const batchTypeKeys = [
    ...lackingTypeKeys.filter((key) => !waiting.some((each) => each.typeKey === key)),
    ...datedTypeKeys,
  ];
  const onlyWaiting = lackingTypeKeys.length > 0 && batchTypeKeys.length === 0;
  const batchHasDecision = batchTypeKeys.some((key) => decisionOrdinal(set, key) !== null);
  const lockedFirst = batchHasDecision && !occupationalSafety ? existingFirst : null;
  const asksNumber = batchHasDecision && lockedFirst === null;
  const canGenerate = ready && !onlyWaiting;
  const form = useForm<GenerateDocumentsFormValues>({
    resolver: zodResolver(generateDocumentsFormSchema(set, asksNumber)),
    defaultValues: {
      issueDate: lastGeneration?.issueDate ?? todayIso(),
      firstDecisionNumber: String(existingFirst ?? lastGeneration?.firstDecisionNumber ?? 1),
      ...currentHalfYear(),
    },
  });
  const formRef = useRevealErrors(form);
  const { errors } = form.formState;
  const { renderAction, pending } = useDocumentMissingActions(clientId, generate.isPending);
  const busy = generate.isPending || pending;
  useHoldOpen(busy);

  const onSubmit = form.handleSubmit(async (values) => {
    if (busy || !canGenerate) return;
    try {
      const result = await generate.mutateAsync({
        clientId,
        data: toGenerateDocumentsRequest(values, asksPeriod, asksNumber),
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
    <DialogContent
      showCloseButton={!busy}
      data-testid="generate-documents-dialog"
      className="sm:max-w-2xl"
      aria-describedby={undefined}
    >
      <form ref={formRef} onSubmit={(event) => void onSubmit(event)} aria-busy={busy} noValidate>
        <DialogHeader>
          <DialogTitle>Generează documentația</DialogTitle>
        </DialogHeader>
        <DialogBody className="mt-4 grid gap-5">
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
              {isOwner ? '' : ' Îl completează proprietarul organizației.'}
            </Notice>
          )}
          {canGenerate && ionizingHint && (
            <Notice variant="info" data-testid="generate-ionizing-hint">
              Un post lucrează cu radiații ionizante: partea specială a fișei lui din documentul 14
              rămâne necompletată. O completezi de mână, din evidența dozimetrică individuală a
              lucrătorului, înainte de semnare.
            </Notice>
          )}
          {checking || !readiness.isSuccess || (onlyWaiting && ready) ? null : !ready ? (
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
                onFollow={() => {
                  startWayBack({
                    userId,
                    clientId,
                    to: occupationalSafety ? 'documents' : 'fire-safety-documents',
                  });
                  onClose();
                }}
                renderAction={renderAction}
              />
            </div>
          ) : (
            <div className="grid gap-5 sm:grid-cols-2">
              <Field
                id="generate-issue-date"
                label="Data documentelor"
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
              {lockedFirst !== null && (
                <div className="grid content-start gap-2 text-sm">
                  <p>Numărul primei decizii SU</p>
                  <strong data-testid="generate-locked-number">{lockedFirst}</strong>
                  <p className="text-muted-foreground">
                    Se păstrează numerotarea deciziilor SU existente.
                  </p>
                </div>
              )}
              {asksNumber && (
                <Field
                  id="generate-first-number"
                  label={
                    occupationalSafety ? 'Numărul primei decizii' : 'Numărul primei decizii SU'
                  }
                  mark="required"
                  hint={
                    occupationalSafety
                      ? 'Deciziile primesc numere consecutive.'
                      : 'Celelalte decizii primesc numere după locul lor în biblioraft.'
                  }
                  error={errors.firstDecisionNumber}
                >
                  <Input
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
                  <Field
                    id="generate-period"
                    label="Anul"
                    mark="required"
                    error={errors.periodYear}
                  >
                    <Input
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
              <div key={each.typeKey} data-testid="generate-waiting" className="grid gap-3">
                <p className="text-sm">
                  <strong className="font-semibold">{each.title}</strong>{' '}
                  <span className="text-muted-foreground">
                    se generează după ce completezi ce lipsește mai jos.
                    {onlyWaiting ? '' : ' Celelalte documente nu o așteaptă.'}
                  </span>
                </p>
                <MissingDataList
                  groups={each.groups}
                  renderAction={renderAction}
                  testId="generate-waiting"
                  onFollow={() => {
                    startWayBack({
                      userId,
                      clientId,
                      to: occupationalSafety ? 'documents' : 'fire-safety-documents',
                    });
                    onClose();
                  }}
                />
              </div>
            ))}
          {errors.root?.server && (
            <Notice variant="destructive" data-testid="generate-error">
              {errors.root.server.message}
            </Notice>
          )}
        </DialogBody>
        <DialogFooter className="mt-6">
          <Button type="button" variant="ghost" disabled={busy} onClick={onClose}>
            {canGenerate ? 'Renunță' : 'Închide'}
          </Button>
          {canGenerate && (
            <Button type="submit" data-testid="generate-submit" disabled={busy}>
              {generate.isPending ? 'Se generează…' : 'Generează'}
            </Button>
          )}
        </DialogFooter>
      </form>
    </DialogContent>
  );
}
