import {
  capitalized,
  countOf,
  formatEmployeeName,
  itmReportSignerSlotLabels,
  signatureErrorReasons,
  trainingDomainLabels,
} from '@ssm-usor/contracts';
import { Badge } from '@ssm-usor/ui/components/badge';
import { Button } from '@ssm-usor/ui/components/button';
import {
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@ssm-usor/ui/components/dialog';
import { Notice } from '@ssm-usor/ui/components/notice';
import { CircleAlert, CircleCheck } from 'lucide-react';
import { type ReactNode, useEffect, useRef, useState } from 'react';

import {
  type SigningSessionResponse,
  type SignSessionResponse,
  useCreateMySigningSession,
  useSignMySigningSession,
} from '@/api/generated/api';
import { apiErrorBody, apiErrorReason } from '@/api/http';
import { useApi } from '@/api/use-api';
import { useHoldOpen } from '@/components/close-guard';
import { FormDialog } from '@/components/form-dialog';
import { Masked } from '@/components/replay';
import { wordingRefusalHere } from '@/features/impersonation/refusal';
import { semesterName } from '@/features/itm-report/labels';

import { AgreementWarning } from './agreement-warning';
import {
  type AnySigningRequest,
  isReportRequest,
  reportItemFailures,
  type ReportSigningRequest,
  requestDocument,
  signAsLabel,
  signingFailure,
  signingItemFailures,
  type SigningRequest,
  signingSessionFailure,
  trainingCount,
} from './signature-format';
import { invalidateItmReportSigning, invalidateSignatures } from './signature-queries';
import { SigningCodeStep } from './signing-code-step';

type SignatureRequest = AnySigningRequest;

// A signer who holds both slots signs the same report twice: one report, two requests.
const reportCount = (requests: readonly SignatureRequest[]) =>
  new Set(
    requests.filter(isReportRequest).map(({ semester }) => `${semester.year}-${semester.half}`)
  ).size;

function signingCount(requests: readonly SignatureRequest[]) {
  const trainings = requests.filter((request) => !isReportRequest(request)).length;
  const reports = reportCount(requests);
  const report =
    reports === 0
      ? null
      : reports === 1
        ? 'raportul pentru ITM'
        : `${countOf(reports, 'raport', 'rapoarte')} pentru ITM`;
  if (!report) return trainingCount(trainings);
  return trainings > 0 ? `${trainingCount(trainings)} și ${report}` : report;
}

const onlyTrainings = (requests: readonly SignatureRequest[]) => !requests.some(isReportRequest);

// The refusal names the request that no longer waits by its place in the list sent.
function namedRequests(cause: unknown, requests: readonly SignatureRequest[]) {
  return (apiErrorBody(cause)?.issues ?? []).flatMap(({ path }) => {
    const index = /^requestIds\.(\d+)$/.exec(path)?.[1];
    const request = index === undefined ? undefined : requests[Number(index)];
    return request ? [request.id] : [];
  });
}

type Step =
  | { kind: 'review' }
  | { kind: 'code'; session: SigningSessionResponse; sent: number }
  | { kind: 'result'; result: SignSessionResponse };

export function SigningDialog({
  requests,
  open,
  onClose,
  onGone,
}: {
  requests: SignatureRequest[];
  open: boolean;
  onClose: () => void;
  // The requests that no longer wait for this signer: signed now, or signed, voided or changed
  // since they were chosen.
  onGone?: (requestIds: string[]) => void;
}) {
  return (
    <FormDialog open={open} onClose={onClose}>
      {open && <SigningFlow requests={requests} onClose={onClose} onGone={onGone} />}
    </FormDialog>
  );
}

function SigningFlow({
  requests: chosen,
  onClose,
  onGone,
}: {
  requests: SignatureRequest[];
  onClose: () => void;
  onGone?: (requestIds: string[]) => void;
}) {
  const { request: apiRequest, queryClient } = useApi();
  const create = useCreateMySigningSession({ request: wordingRefusalHere(apiRequest) });
  const sign = useSignMySigningSession({ request: wordingRefusalHere(apiRequest) });
  // What the code signs stays as it was opened, whatever the list refetches meanwhile.
  const [requests] = useState(chosen);
  const [step, setStep] = useState<Step>({ kind: 'review' });
  const [sendError, setSendError] = useState<string | null>(null);
  const touched = useRef(false);
  const busy = create.isPending || sign.isPending;
  useHoldOpen(busy);

  // On unmount, so that the close button and Escape refresh the lists as well.
  useEffect(
    () => () => {
      if (!touched.current) return;
      const clients = requests.flatMap((request) =>
        isReportRequest(request) ? [] : [request.client.id]
      );
      for (const clientId of new Set(clients)) {
        void invalidateSignatures(queryClient, clientId);
      }
      if (requests.some(isReportRequest)) void invalidateItmReportSigning(queryClient);
    },
    [requests, queryClient]
  );

  async function sendCode() {
    setSendError(null);
    try {
      const session = await create.mutateAsync({
        data: { requestIds: requests.map((request) => request.id) },
      });
      setStep({ kind: 'code', session, sent: step.kind === 'code' ? step.sent + 1 : 0 });
    } catch (cause) {
      if (apiErrorReason(cause) === signatureErrorReasons.signingItemNotFound) {
        touched.current = true;
        onGone?.(namedRequests(cause, requests));
      }
      setSendError(signingSessionFailure(cause));
    }
  }

  async function signCode(sessionId: string, code: string) {
    setSendError(null);
    touched.current = true;
    const result = await sign.mutateAsync({ sessionId, data: { code } });
    setStep({ kind: 'result', result });
    onGone?.([
      ...result.signed.map((item) => item.requestId),
      ...result.failed
        .filter((item) => item.reason === 'request_not_pending')
        .map((item) => item.requestId),
    ]);
  }

  const count = signingCount(requests);

  return (
    <DialogContent
      data-testid="signing-dialog"
      data-step={step.kind}
      className="sm:max-w-lg"
      showCloseButton={!busy}
    >
      {step.kind === 'review' && (
        <>
          <DialogHeader>
            <DialogTitle>Semnezi {count}</DialogTitle>
            <DialogDescription>
              {onlyTrainings(requests)
                ? 'Verifică lista. Îți trimitem un cod pe email, iar cu el le semnezi pe toate odată. Dacă nu recunoști o instruire, închide și debifeaz-o.'
                : 'Verifică lista. Îți trimitem un cod pe email, iar cu el semnezi tot ce e în ea odată. Dacă nu recunoști ceva, închide și debifează rândul.'}
            </DialogDescription>
          </DialogHeader>
          <DialogBody>
            <RequestList requests={requests} />
          </DialogBody>
          {sendError && (
            <Notice variant="destructive" data-testid="signing-send-error">
              {sendError}
            </Notice>
          )}
          <DialogFooter>
            <Button type="button" variant="ghost" disabled={busy} onClick={onClose}>
              Renunță
            </Button>
            <Button
              type="button"
              data-testid="signing-send"
              disabled={busy}
              onClick={() => void sendCode()}
            >
              {create.isPending ? 'Se trimite…' : 'Trimite codul'}
            </Button>
          </DialogFooter>
        </>
      )}

      {step.kind === 'code' && (
        <SigningCodeStep
          key={step.sent}
          session={step.session}
          summary={`Cu el semnezi ${count}.`}
          busy={busy}
          sending={create.isPending}
          signing={sign.isPending}
          error={sendError}
          failureOf={(cause) =>
            signingFailure(cause, 'Nu am putut semna. Verifică conexiunea și încearcă din nou.')
          }
          onResend={() => void sendCode()}
          onSign={(code) => signCode(step.session.sessionId, code)}
          onClose={onClose}
        >
          <details data-testid="signing-code-items" className="group text-sm">
            <summary className="cursor-pointer text-muted-foreground hover:text-foreground">
              Ce semnează codul
            </summary>
            <div className="mt-2">
              <RequestList requests={requests} />
            </div>
          </details>
        </SigningCodeStep>
      )}

      {step.kind === 'result' && (
        <SigningResult requests={requests} result={step.result} onClose={onClose} />
      )}
    </DialogContent>
  );
}

function signedWhere(signed: readonly SignatureRequest[]) {
  if (onlyTrainings(signed)) return 'Semnăturile sunt pe fișele lucrătorilor.';
  const where = reportCount(signed) > 1 ? 'pe rapoarte' : 'pe raport';
  if (!signed.every(isReportRequest)) return `Semnăturile sunt pe fișele lucrătorilor și ${where}.`;
  return signed.length === 1 ? 'Semnătura e pe raport.' : `Semnăturile sunt ${where}.`;
}

function SigningResult({
  requests,
  result,
  onClose,
}: {
  requests: SignatureRequest[];
  result: SignSessionResponse;
  onClose: () => void;
}) {
  const byId = new Map(requests.map((request) => [request.id, request]));
  const signed = result.signed.flatMap(({ requestId }) => byId.get(requestId) ?? []);
  const failed = result.failed.flatMap(({ requestId, reason }) => {
    const request = byId.get(requestId);
    return request ? [{ request, reason }] : [];
  });
  const title =
    failed.length === 0
      ? 'Semnat'
      : signed.length === 0
        ? 'Nu s-a semnat nimic'
        : 'Semnat în parte';
  return (
    <>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription data-testid="signing-result-summary">
          {failed.length === 0
            ? `Ai semnat ${signingCount(signed)}. ${signedWhere(signed)}`
            : signed.length === 0
              ? onlyTrainings(requests)
                ? 'Nicio instruire nu a fost semnată. Vezi mai jos de ce.'
                : 'Nu s-a semnat nimic. Vezi mai jos de ce.'
              : onlyTrainings(requests)
                ? `Ai semnat ${signed.length} din ${trainingCount(requests.length)}. Celelalte rămân în listă.`
                : `Ai semnat ${signed.length} din ${requests.length}. Celelalte rămân în listă.`}
        </DialogDescription>
      </DialogHeader>
      <DialogBody className="grid gap-5">
        {failed.length > 0 && (
          <section className="grid gap-2" aria-labelledby="signing-failed-heading">
            <h3 id="signing-failed-heading" className="text-sm font-semibold">
              Nesemnate
            </h3>
            <ul className="divide-y rounded-md border">
              {failed.map(({ request, reason }) => (
                <RequestItem
                  key={request.id}
                  request={request}
                  testId="signing-failed"
                  icon={<CircleAlert aria-hidden="true" className="size-4 text-destructive" />}
                >
                  <p className="mt-1 text-sm text-destructive" data-testid="signing-failed-reason">
                    {(isReportRequest(request) ? reportItemFailures : signingItemFailures)[reason]}
                  </p>
                </RequestItem>
              ))}
            </ul>
          </section>
        )}
        {signed.length > 0 && (
          <section className="grid gap-2" aria-labelledby="signing-signed-heading">
            <h3 id="signing-signed-heading" className="text-sm font-semibold">
              Semnate
            </h3>
            <ul className="divide-y rounded-md border">
              {signed.map((request) => (
                <RequestItem
                  key={request.id}
                  request={request}
                  testId="signing-signed"
                  icon={
                    <CircleCheck aria-hidden="true" className="size-4 text-success-foreground" />
                  }
                />
              ))}
            </ul>
          </section>
        )}
      </DialogBody>
      <DialogFooter>
        <Button type="button" data-testid="signing-close" onClick={onClose}>
          Închide
        </Button>
      </DialogFooter>
    </>
  );
}

function RequestList({ requests }: { requests: SignatureRequest[] }) {
  return (
    <ul className="divide-y rounded-md border">
      {requests.map((request) => (
        <RequestItem key={request.id} request={request} testId="signing-item" />
      ))}
    </ul>
  );
}

function RequestItem({
  request,
  testId,
  icon,
  children,
}: {
  request: SignatureRequest;
  testId: string;
  icon?: ReactNode;
  children?: ReactNode;
}) {
  if (isReportRequest(request)) {
    return (
      <ReportItem request={request} testId={testId} icon={icon}>
        {children}
      </ReportItem>
    );
  }
  return (
    <TrainingItem request={request} testId={testId} icon={icon}>
      {children}
    </TrainingItem>
  );
}

function ReportItem({
  request,
  testId,
  icon,
  children,
}: {
  request: ReportSigningRequest;
  testId: string;
  icon?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <li data-testid={testId} data-kind={request.kind} className="flex gap-3 px-4 py-3">
      {icon && <span className="mt-1 shrink-0">{icon}</span>}
      <div className="min-w-0">
        <p className="font-medium">Raportul semestrial pentru ITM</p>
        <p className="mt-0.5 text-sm text-muted-foreground">
          {capitalized(semesterName(request.semester))} · semnezi ca{' '}
          {itmReportSignerSlotLabels[request.slot].toLocaleLowerCase('ro')}
        </p>
        {children}
      </div>
    </li>
  );
}

function TrainingItem({
  request,
  testId,
  icon,
  children,
}: {
  request: SigningRequest;
  testId: string;
  icon?: ReactNode;
  children?: ReactNode;
}) {
  const document = requestDocument(request);
  return (
    <li data-testid={testId} data-kind={request.kind} className="flex gap-3 px-4 py-3">
      {icon && <span className="mt-1 shrink-0">{icon}</span>}
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <Masked className="font-medium">{formatEmployeeName(request.employee)}</Masked>
          <Badge variant="secondary">{trainingDomainLabels[document.domain]}</Badge>
          <AgreementWarning agreement={request.agreement} />
        </p>
        <p className="mt-0.5 text-sm text-muted-foreground">
          {document.summary} · {signAsLabel(request.slot)}
        </p>
        <p className="text-xs text-muted-foreground">{request.client.name}</p>
        {children}
      </div>
    </li>
  );
}
