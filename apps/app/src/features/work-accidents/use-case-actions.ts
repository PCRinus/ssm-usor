import {
  clientConflictReasons,
  type WorkAccidentCase,
  workAccidentErrorReasons,
  workAccidentStatementErrorReasons,
  type WorkAccidentStepKey,
} from '@ssm-usor/contracts';

import {
  closeWorkAccident,
  type CloseWorkAccidentRequest,
  createWorkAccidentSending,
  type CreateWorkAccidentSendingRequest,
  getGetWorkAccidentQueryKey,
  getListWorkAccidentDocumentsQueryKey,
  reopenWorkAccident,
  replaceWorkAccidentCommission,
  type ReplaceWorkAccidentCommissionRequest,
  updateWorkAccident,
  type UpdateWorkAccidentRequest,
  updateWorkAccidentSending,
  type UpdateWorkAccidentSendingRequest,
  updateWorkAccidentStep,
  type UpdateWorkAccidentStepRequest,
  type WorkAccidentCaseResponse,
  type WorkAccidentTriggers,
} from '@/api/generated/api';
import { apiErrorReason } from '@/api/http';
import { useApi } from '@/api/use-api';
import { commonFailure } from '@/lib/api-errors';

import { refreshWorkAccidents } from './work-accident-queries';

export function caseFailure(cause: unknown, fallback: string) {
  const common = commonFailure(cause);
  if (common) return common;
  switch (apiErrorReason(cause)) {
    case workAccidentErrorReasons.changed:
      return 'Dosarul s-a schimbat între timp. Am adus varianta nouă; încearcă din nou.';
    case workAccidentErrorReasons.closed:
      return 'Dosarul este încheiat și nu se mai modifică.';
    case workAccidentErrorReasons.communicated:
      return 'Comunicarea a fost deja făcută; dosarul nu se mai poate șterge.';
    case workAccidentErrorReasons.evidenceLocked:
      return 'Fișierul a fost deja trimis și nu se mai poate șterge. Poți încărca o versiune nouă.';
    case workAccidentErrorReasons.evidenceUnavailable:
      return 'Unul dintre fișierele alese nu mai este disponibil.';
    case workAccidentErrorReasons.invalidStep:
      return 'Pasul nu se mai aplică acestui dosar.';
    case workAccidentErrorReasons.minorStatementsInUse:
      return 'Dosarul are declarații care nu sunt anulate. Anulează-le mai întâi, apoi debifează „S-au luat declarațiile”.';
    case workAccidentStatementErrorReasons.caseHasSigned:
      return 'Dosarul are declarații semnate și nu se poate șterge. Se șterge doar odată cu clientul arhivat.';
    case workAccidentErrorReasons.endingUnavailable:
      return 'Încheierea aleasă nu se mai aplică acestui dosar.';
    case workAccidentErrorReasons.victimInUse:
      return 'Persoana are deja trimiteri, declarații sau acte în dosar și nu se mai poate scoate.';
    case clientConflictReasons.clientArchived:
      return 'Clientul este arhivat; dosarele lui nu se mai modifică.';
    default:
      return fallback;
  }
}

// A form keeps the version it opened on, so saving it again after a conflict would fail again.
export function caseFormFailure(cause: unknown, fallback: string) {
  return apiErrorReason(cause) === workAccidentErrorReasons.changed
    ? 'Altcineva a schimbat dosarul între timp. Închide fereastra și deschide-o din nou ca să vezi datele noi.'
    : caseFailure(cause, fallback);
}

export function useCaseActions(accident: Pick<WorkAccidentCase, 'clientId' | 'id' | 'updatedAt'>) {
  const { request, queryClient, key } = useApi();
  const { clientId, id: caseId } = accident;
  const caseKey = key(getGetWorkAccidentQueryKey(clientId, caseId));

  async function settle(response: WorkAccidentCaseResponse | null) {
    if (response) queryClient.setQueryData(caseKey, response);
    void queryClient.invalidateQueries({
      queryKey: getListWorkAccidentDocumentsQueryKey(clientId, caseId),
    });
    await refreshWorkAccidents(queryClient, clientId, response ? undefined : caseId);
  }

  async function run<T>(action: () => Promise<T>, onDone: (result: T) => Promise<void>) {
    try {
      await onDone(await action());
    } catch (cause) {
      if (apiErrorReason(cause) === workAccidentErrorReasons.changed) {
        await refreshWorkAccidents(queryClient, clientId, caseId);
      }
      throw cause;
    }
  }

  return {
    close: (data: CloseWorkAccidentRequest) =>
      run(() => closeWorkAccident(clientId, caseId, data, request), settle),
    reopen: (expectedUpdatedAt: string) =>
      run(() => reopenWorkAccident(clientId, caseId, { expectedUpdatedAt }, request), settle),
    update: (data: UpdateWorkAccidentRequest) =>
      run(() => updateWorkAccident(clientId, caseId, data, request), settle),
    triggers: (data: Partial<WorkAccidentTriggers>) =>
      run(
        () =>
          updateWorkAccident(
            clientId,
            caseId,
            {
              ...data,
              expectedUpdatedAt:
                queryClient.getQueryData<WorkAccidentCaseResponse>(caseKey)?.case.updatedAt ??
                accident.updatedAt,
            },
            request
          ),
        settle
      ),
    step: (step: WorkAccidentStepKey, data: UpdateWorkAccidentStepRequest) =>
      run(() => updateWorkAccidentStep(clientId, caseId, step, data, request), settle),
    commission: (data: ReplaceWorkAccidentCommissionRequest) =>
      run(() => replaceWorkAccidentCommission(clientId, caseId, data, request), settle),
    send: (data: CreateWorkAccidentSendingRequest) =>
      run(
        () => createWorkAccidentSending(clientId, caseId, data, request),
        () => settle(null)
      ),
    answer: (sendingId: string, data: UpdateWorkAccidentSendingRequest) =>
      run(
        () => updateWorkAccidentSending(clientId, caseId, sendingId, data, request),
        () => settle(null)
      ),
    refresh: () => refreshWorkAccidents(queryClient, clientId, caseId),
  };
}
