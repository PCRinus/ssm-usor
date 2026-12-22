import { plural } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import { useSecondsLeft } from '@ssm-usor/spa-runtime/countdown';
import { Button } from '@ssm-usor/ui/components/button';
import { Checkbox } from '@ssm-usor/ui/components/checkbox';
import { Label } from '@ssm-usor/ui/components/label';
import { Notice } from '@ssm-usor/ui/components/notice';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { LoaderCircle } from 'lucide-react';
import { type FormEvent, useId, useState } from 'react';

import {
  createPortalSigningSession,
  type SigningSessionResponse,
  type SignSessionResponse,
} from '@/api/generated/api';
import { apiErrorReason, isClientOutdatedError } from '@/api/http';
import { FocusPage, StepHeading, SuccessBadge } from '@/components/focus-page';
import { PageFailed, PageLoading } from '@/components/page';
import { Rows, Section } from '@/components/rows';
import { todoKeyOf, useTodos } from '@/features/home/todo';
import { TodoLink } from '@/features/home/todo-panel';
import {
  type Participation,
  useParticipation,
} from '@/features/participation/participation-context';
import { useReloadContext } from '@/features/reload/reload-store';
import { useApiRequest } from '@/lib/request';

import { documentCountOf } from './request-document';
import { SigningCodeStep } from './signing-code-step';
import {
  type Outcome,
  outcomesOf,
  type SessionFailure,
  sessionFailureOf,
} from './signing-failures';
import { SigningItemText } from './signing-item-text';
import { SigningItemView } from './signing-item-view';
import {
  agreementKey,
  agreementsSettledFor,
  defaultChoice,
  invalidateSigningQueries,
  type SigningItem,
  signingLimit,
  unsettledAgreement,
  useSigningItems,
} from './signing-items';
import { itemFailureMessages } from './signing-messages';
import { SmsRefusalNotice } from './sms-refusal-notice';

type Step =
  | { kind: 'choose'; choice: ReadonlySet<string> | null }
  | {
      kind: 'code';
      session: SigningSessionResponse;
      items: SigningItem[];
      sentAt: number;
      resent: boolean;
    }
  | { kind: 'result'; items: SigningItem[]; result: SignSessionResponse; refreshed: boolean };

function sessionBody(items: SigningItem[]) {
  const requestIds = items.flatMap((item) => (item.kind === 'request' ? [item.request.id] : []));
  const agreementEmployeeIds = items.flatMap((item) =>
    item.kind === 'agreement' ? [item.employeeId] : []
  );
  return agreementEmployeeIds.length > 0 ? { requestIds, agreementEmployeeIds } : { requestIds };
}

const stepNumbers: Record<Step['kind'], number> = { choose: 1, code: 2, result: 3 };

const onlyEmployerAgreements = (items: SigningItem[]) =>
  items.every((item) => item.kind === 'agreement' && item.party === 'employer');

const keysOf = (items: SigningItem[]) => new Set(items.map((item) => item.key));

const signedAnything = (result: SignSessionResponse) =>
  result.signed.length > 0 || result.agreements.some((agreement) => agreement.signed);

export function SigningPage({
  agreementOnly,
  recordOnly,
  employerAgreementsOnly,
}: {
  agreementOnly?: string;
  recordOnly?: string;
  employerAgreementsOnly?: boolean;
}) {
  const { t } = useLingui();
  const participation = useParticipation();
  const queryClient = useQueryClient();
  const [step, setStep] = useState<Step>({ kind: 'choose', choice: null });
  const [signedBefore, setSignedBefore] = useState(false);
  useReloadContext(step.kind === 'result' ? { kind: 'other' } : { kind: 'signing', signedBefore });

  const list = useSigningItems(participation);
  const nothing =
    step.kind === 'choose' && !list.isPending && !list.isError && list.items.length === 0;

  return (
    <FocusPage
      testId="signing-page"
      title={t`Semnezi`}
      progress={nothing ? undefined : { at: stepNumbers[step.kind], of: 3 }}
      screen={step.kind}
    >
      {step.kind === 'choose' && (
        <ChooseStep
          participation={participation}
          list={list}
          agreementOnly={agreementOnly}
          recordOnly={recordOnly}
          employerAgreementsOnly={employerAgreementsOnly}
          initialChoice={step.choice}
          onSent={(session, items) =>
            setStep({ kind: 'code', session, items, sentAt: Date.now(), resent: false })
          }
        />
      )}
      {step.kind === 'code' && (
        <CodeStep
          key={step.session.sessionId}
          participation={participation}
          session={step.session}
          items={step.items}
          sentAt={step.sentAt}
          resent={step.resent}
          onResent={(session) => setStep({ ...step, session, sentAt: Date.now(), resent: true })}
          onBack={() => setStep({ kind: 'choose', choice: keysOf(step.items) })}
          onSigned={(result) => {
            if (signedAnything(result)) setSignedBefore(true);
            setStep({ kind: 'result', items: step.items, result, refreshed: false });
            // Here, not on the result: a person who left while it signed never sees that step.
            void invalidateSigningQueries(queryClient).then(() =>
              setStep((current) =>
                current.kind === 'result' ? { ...current, refreshed: true } : current
              )
            );
          }}
        />
      )}
      {step.kind === 'result' && (
        <ResultStep
          participation={participation}
          items={step.items}
          result={step.result}
          refreshed={step.refreshed}
          onAgain={(unsigned) => setStep({ kind: 'choose', choice: keysOf(unsigned) })}
          onMore={(left) => setStep({ kind: 'choose', choice: defaultChoice(left) })}
        />
      )}
    </FocusPage>
  );
}

function startingChoice(
  items: SigningItem[],
  agreementOnly: string | undefined,
  recordOnly: string | undefined,
  employerAgreementsOnly: boolean | undefined
) {
  if (agreementOnly !== undefined)
    return defaultChoice(items, new Set([agreementKey(agreementOnly)]));
  if (recordOnly !== undefined) {
    return defaultChoice(
      items.filter(
        (item) =>
          item.kind === 'request' &&
          item.request.slot === 'trainee' &&
          item.request.record?.id === recordOnly
      )
    );
  }
  if (employerAgreementsOnly) {
    return defaultChoice(
      items.filter((item) => item.kind === 'agreement' && item.party === 'employer')
    );
  }
  return defaultChoice(items);
}

function ChooseStep({
  participation,
  list,
  agreementOnly,
  recordOnly,
  employerAgreementsOnly,
  initialChoice,
  onSent,
}: {
  participation: Participation;
  list: ReturnType<typeof useSigningItems>;
  agreementOnly?: string;
  recordOnly?: string;
  employerAgreementsOnly?: boolean;
  // What the signer chose before, kept when they come back; items no longer listed fall out.
  initialChoice: ReadonlySet<string> | null;
  onSent: (session: SigningSessionResponse, items: SigningItem[]) => void;
}) {
  const { t, i18n } = useLingui();
  const apiRequest = useApiRequest();
  const queryClient = useQueryClient();
  const { items, ownAgreement, isPending, isError, refetch } = list;
  const [choice, setChoice] = useState<ReadonlySet<string> | null>(initialChoice);
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<SessionFailure | null>(null);
  const [retryUntil, setRetryUntil] = useState<number | null>(null);
  const secondsLeft = useSecondsLeft(retryUntil);

  if (isPending) return <PageLoading />;
  if (isError) return <PageFailed onRetry={refetch} />;
  if (items.length === 0) {
    return (
      <div data-testid="signing-nothing" className="grid gap-5">
        <StepHeading title={<Trans>Nimic nu mai așteaptă semnătura ta</Trans>} />
        <Button asChild className="h-12 text-base">
          <Link data-replay-copy to="/">
            <Trans>Înapoi la Acasă</Trans>
          </Link>
        </Button>
      </div>
    );
  }

  const chosen = choice ?? startingChoice(items, agreementOnly, recordOnly, employerAgreementsOnly);
  const selected = items.filter((item) => chosen.has(item.key));
  const employerOnly = onlyEmployerAgreements(items);
  const overLimit = selected.length > signingLimit;
  const toggle = (key: string) => {
    const next = new Set(chosen);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    setChoice(next);
  };
  const agreementsSigned = agreementsSettledFor(
    participation.employeeId,
    ownAgreement,
    selected.flatMap((item) => (item.kind === 'agreement' ? [item.employeeId] : []))
  );
  const ownAgreementItem = items.find(
    (item) => item.kind === 'agreement' && item.party === 'employee'
  );
  const ownRecordsWithoutAgreement =
    ownAgreementItem !== undefined &&
    !chosen.has(ownAgreementItem.key) &&
    selected.some(
      (item) =>
        item.kind === 'request' &&
        item.request.record !== null &&
        item.request.employee.id === participation.employeeId &&
        unsettledAgreement(item.request)
    );

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending || selected.length === 0 || overLimit) return;
    setSending(true);
    setFailure(null);
    try {
      const session = await createPortalSigningSession(
        participation.participantId,
        sessionBody(selected),
        apiRequest
      );
      onSent(session, selected);
    } catch (cause) {
      if (isClientOutdatedError(cause)) return;
      const next = sessionFailureOf(cause);
      setFailure(next);
      if (next.retryAfterSeconds > 0) setRetryUntil(Date.now() + next.retryAfterSeconds * 1000);
      if (apiErrorReason(cause) === 'signing_item_not_found') {
        setChoice(new Set(chosen));
        void invalidateSigningQueries(queryClient);
      }
    } finally {
      setSending(false);
    }
  }

  return (
    <form className="grid gap-5" noValidate onSubmit={(event) => void send(event)}>
      {employerOnly ? (
        <StepHeading
          title={<Trans>Actele adiționale</Trans>}
          description={
            <Trans>
              Prin ele, lucrătorii acceptă să semneze în portal. Tu semnezi ca angajator.
            </Trans>
          }
        />
      ) : (
        <StepHeading
          title={<Trans>Ce semnezi</Trans>}
          description={<Trans>Semnezi doar ce ai bifat.</Trans>}
        />
      )}
      <Rows testId="signing-items">
        {items.map((item) => (
          <ChooseRow
            key={item.key}
            item={item}
            participation={participation}
            checked={chosen.has(item.key)}
            onToggle={() => toggle(item.key)}
            employerOnly={employerOnly}
            agreementsSigned={agreementsSigned}
          />
        ))}
      </Rows>
      <p
        className="text-[0.9375rem] text-muted-foreground"
        data-testid="signing-selected-count"
        aria-live="polite"
      >
        {selected.length === 0
          ? t`Nu ai bifat nimic.`
          : t`Ai bifat ${selected.length} din ${items.length}.`}
      </p>
      {ownRecordsWithoutAgreement && (
        <Notice variant="warning" data-testid="signing-agreement-warning">
          <Trans>
            Poți semna instruirile și fără actul adițional, dar specialistul le va vedea cu
            mențiunea „act adițional nesemnat” până îl semnezi.
          </Trans>
        </Notice>
      )}
      {overLimit && (
        <Notice variant="warning" id="signing-limit" data-testid="signing-limit">
          {t`Cu un cod semnezi cel mult ${signingLimit} de documente. Debifează ${selected.length - signingLimit}; pe celelalte le semnezi apoi cu alt cod.`}
        </Notice>
      )}
      {failure?.sms ? (
        <SmsRefusalNotice
          refusal={failure.sms}
          organizationName={participation.organizationName}
          testId="signing-sms-refused"
        />
      ) : (
        failure && (
          <Notice variant="destructive" data-testid="signing-send-error">
            <span data-replay-copy>
              {i18n._(failure.message)}
              {secondsLeft > 0 && ' '}
              {secondsLeft > 0 && t`Poți cere altul în ${secondsLeft} s.`}
            </span>
          </Notice>
        )
      )}
      <Button
        type="submit"
        data-replay-copy
        data-testid="signing-send"
        className="h-12 text-base"
        disabled={
          sending || selected.length === 0 || overLimit || secondsLeft > 0 || Boolean(failure?.sms)
        }
        aria-describedby={overLimit ? 'signing-limit' : undefined}
      >
        {sending && <LoaderCircle aria-hidden="true" className="animate-spin" />}
        {sending ? t`Se trimite…` : t`Trimite codul`}
      </Button>
    </form>
  );
}

function ChooseRow({
  item,
  participation,
  checked,
  onToggle,
  employerOnly,
  agreementsSigned,
}: {
  item: SigningItem;
  participation: Participation;
  checked: boolean;
  onToggle: () => void;
  employerOnly: boolean;
  agreementsSigned: ReadonlySet<string>;
}) {
  const id = useId();
  return (
    <li
      data-testid="signing-item"
      data-kind={item.kind}
      className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center"
    >
      <Label
        htmlFor={id}
        className="col-span-2 grid cursor-pointer grid-cols-subgrid items-center gap-3 self-stretch py-2.5 pl-4 text-base font-normal"
      >
        <Checkbox
          id={id}
          data-testid="signing-item-check"
          checked={checked}
          onCheckedChange={onToggle}
          className="size-6.5 rounded-[0.4375rem] [&_svg]:size-4.5"
        />
        <SigningItemText
          item={item}
          ownEmployeeId={participation.employeeId}
          employerOnly={employerOnly}
          agreementsSigned={agreementsSigned}
        />
      </Label>
      <SigningItemView item={item} participation={participation} />
    </li>
  );
}

function CodeStep({
  participation,
  session,
  items,
  sentAt,
  resent,
  onResent,
  onBack,
  onSigned,
}: {
  participation: Participation;
  session: SigningSessionResponse;
  items: SigningItem[];
  sentAt: number;
  resent: boolean;
  onResent: (session: SigningSessionResponse) => void;
  onBack: () => void;
  onSigned: (result: SignSessionResponse) => void;
}) {
  const { t } = useLingui();
  const apiRequest = useApiRequest();
  return (
    <SigningCodeStep
      participation={participation}
      session={session}
      sentAt={sentAt}
      resent={resent}
      signLabel={t({
        message: plural(documentCountOf(items), {
          one: 'Semnează documentul',
          few: 'Semnează # documente',
          other: 'Semnează # de documente',
        }),
      })}
      signingNote={<Trans>Fiecare document se semnează pe rând; poate dura câteva secunde.</Trans>}
      backLabel={<Trans>Schimbă ce semnezi</Trans>}
      requestSession={() =>
        createPortalSigningSession(participation.participantId, sessionBody(items), apiRequest)
      }
      onResent={onResent}
      onBack={onBack}
      onSigned={(result) => {
        onSigned(result);
        return null;
      }}
    >
      <details data-testid="signing-code-items">
        <summary
          data-replay-copy
          className="flex min-h-11 cursor-pointer items-center text-[0.9375rem] font-medium underline underline-offset-4"
        >
          <Trans>Ce semnează codul</Trans>
        </summary>
        <ItemRows items={items} participation={participation} />
      </details>
    </SigningCodeStep>
  );
}

function ItemRows({
  items,
  participation,
  signed,
}: {
  items: SigningItem[];
  participation: Participation;
  signed?: boolean;
}) {
  const employerOnly = onlyEmployerAgreements(items);
  return (
    <Rows>
      {items.map((item) => (
        <li key={item.key} className="px-4 py-3">
          <SigningItemText
            item={item}
            ownEmployeeId={participation.employeeId}
            employerOnly={employerOnly}
            warnings={false}
            signed={signed}
          />
        </li>
      ))}
    </Rows>
  );
}

function ResultStep({
  participation,
  items,
  result,
  refreshed,
  onAgain,
  onMore,
}: {
  participation: Participation;
  items: SigningItem[];
  result: SignSessionResponse;
  // Until the lists come back without what was just signed, they would ask for it again.
  refreshed: boolean;
  onAgain: (unsigned: SigningItem[]) => void;
  onMore: (left: SigningItem[]) => void;
}) {
  const outcomes = outcomesOf(items, result);
  const failed = outcomes.filter((outcome) => !outcome.signed);
  const signed = outcomes.filter((outcome) => outcome.signed).map(({ item }) => item);

  return (
    <div className="grid gap-5" data-testid="signing-result">
      {failed.length === 0 ? (
        <Signed
          participation={participation}
          items={signed}
          refreshed={refreshed}
          onMore={onMore}
        />
      ) : (
        <PartlySigned
          participation={participation}
          failed={failed}
          signed={signed}
          onAgain={() => onAgain(failed.map(({ item }) => item))}
        />
      )}
    </div>
  );
}

const isOwn = (item: SigningItem, ownEmployeeId: string | null) =>
  item.kind === 'agreement'
    ? item.party === 'employee'
    : item.request.employee.id === ownEmployeeId;

function Signed({
  participation,
  items,
  refreshed,
  onMore,
}: {
  participation: Participation;
  items: SigningItem[];
  refreshed: boolean;
  onMore: (left: SigningItem[]) => void;
}) {
  const { t } = useLingui();
  const { todos, isPending, isError } = useTodos(participation);
  const documents = (
    <Link
      to="/documente"
      data-testid="signing-documents"
      className="font-medium underline underline-offset-4"
    >
      <Trans>Documente</Trans>
    </Link>
  );
  const count = documentCountOf(items);
  const only = count === 1 ? items[0]! : null;
  return (
    <>
      <div className="grid gap-4" data-testid="signing-result-summary" data-outcome="signed">
        <SuccessBadge />
        <StepHeading
          title={
            !only
              ? t({
                  message: plural(count, {
                    one: 'Ai semnat # document',
                    few: 'Ai semnat # documente',
                    other: 'Ai semnat # de documente',
                  }),
                })
              : only.kind === 'agreement'
                ? t`Ai semnat actul adițional`
                : only.request.testSheet
                  ? t`Ai semnat fișa de test`
                  : t`Ai semnat instruirea`
          }
          description={
            items.every((item) => isOwn(item, participation.employeeId)) &&
            (!only ? (
              <Trans>Le găsești oricând la {documents}.</Trans>
            ) : only.kind === 'agreement' ? (
              <Trans>Îl găsești oricând la {documents}.</Trans>
            ) : (
              <Trans>O găsești oricând la {documents}.</Trans>
            ))
          }
        />
      </div>
      {refreshed && !isPending && !isError && todos.length > 0 && (
        <Section title={t`Mai ai de făcut`} testId="signing-todo">
          <Rows>
            {todos.map((todo) => (
              <li key={todoKeyOf(todo)}>
                <TodoLink todo={todo} replace onSign={onMore} />
              </li>
            ))}
          </Rows>
        </Section>
      )}
      <Button asChild className="h-12 text-base">
        <Link data-replay-copy to="/" data-testid="signing-home">
          <Trans>Înapoi la Acasă</Trans>
        </Link>
      </Button>
    </>
  );
}

function PartlySigned({
  participation,
  failed,
  signed,
  onAgain,
}: {
  participation: Participation;
  failed: Outcome[];
  signed: SigningItem[];
  onAgain: () => void;
}) {
  const { t, i18n } = useLingui();
  const total = failed.length + signed.length;
  return (
    <>
      <div
        role="alert"
        data-testid="signing-result-summary"
        data-outcome={signed.length === 0 ? 'failed' : 'partial'}
      >
        {signed.length === 0 ? (
          <StepHeading
            title={<Trans>Nu s-a semnat nimic</Trans>}
            description={<Trans>Vezi mai jos de ce.</Trans>}
          />
        ) : (
          <StepHeading
            title={<Trans>Nu s-a semnat tot</Trans>}
            description={
              <Trans>
                S-au semnat {signed.length} din {total}. Ce ai semnat rămâne semnat.
              </Trans>
            }
          />
        )}
      </div>
      <Section title={t`Nesemnate`} testId="signing-failed">
        <Rows>
          {failed.map(({ item, reason }) => (
            <li key={item.key} data-testid="signing-outcome" className="grid gap-1.5 px-4 py-3">
              <SigningItemText
                item={item}
                ownEmployeeId={participation.employeeId}
                warnings={false}
              />
              <span data-testid="signing-outcome-reason" className="text-sm text-destructive">
                {i18n._(reason ?? itemFailureMessages.signing_failed)}
              </span>
            </li>
          ))}
        </Rows>
      </Section>
      {signed.length > 0 && (
        <Section title={t`Semnate`} testId="signing-signed">
          <ItemRows items={signed} participation={participation} signed />
        </Section>
      )}
      <div className="grid gap-1.5">
        <Button
          type="button"
          data-replay-copy
          data-testid="signing-again"
          className="h-12 text-base"
          onClick={onAgain}
        >
          <Trans>Încearcă din nou</Trans>
        </Button>
        <Button asChild variant="link" className="h-12 text-base">
          <Link data-replay-copy to="/" data-testid="signing-home">
            <Trans>Înapoi la Acasă</Trans>
          </Link>
        </Button>
      </div>
    </>
  );
}
