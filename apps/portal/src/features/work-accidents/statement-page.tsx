import { Trans, useLingui } from '@lingui/react/macro';
import { Button } from '@ssm-usor/ui/components/button';
import { Notice } from '@ssm-usor/ui/components/notice';
import { cn } from '@ssm-usor/ui/lib/utils';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useEffect, useState } from 'react';

import {
  createPortalSigningSession,
  getListPortalStatementsQueryKey,
  type SigningSessionResponse,
  useGetPortalStatement,
} from '@/api/generated/api';
import { isClientOutdatedError } from '@/api/http';
import { FocusPage, StepHeading, SuccessBadge } from '@/components/focus-page';
import { cardClass, PageFailed, PageLoading } from '@/components/page';
import {
  type Participation,
  useParticipation,
} from '@/features/participation/participation-context';
import { AgreementSection } from '@/features/signing/agreement-section';
import { SigningCodeStep } from '@/features/signing/signing-code-step';
import { type SessionFailure, sessionFailureOf } from '@/features/signing/signing-failures';
import { statementFailureMessages } from '@/features/signing/signing-messages';
import { SmsRefusalNotice } from '@/features/signing/sms-refusal-notice';
import { romanianDayOf, useFormatDate } from '@/lib/format';
import { useApiRequest } from '@/lib/request';

import { StatementDataStep } from './statement-data-step';
import { SaveStatus } from './statement-fields';
import { StatementHomeStep } from './statement-home-step';
import { StatementIdentityStep } from './statement-identity-step';
import {
  DeclarationPrivacyNoticeText,
  StatementPrivacyNoticeText,
} from './statement-privacy-notice';
import { StatementReadStep } from './statement-read-step';
import { StatementStoryStep } from './statement-story-step';
import {
  eventDayOf,
  isDeclaration,
  isEmptyDraft,
  type PortalStatement,
  problemsOf,
  type StatementProblem,
  type StatementStep,
  stepOf,
  stepsOf,
} from './statement-values';
import { useStatementDraft } from './use-statement-draft';

type Screen =
  | { kind: 'notice' }
  | { kind: 'form'; step: StatementStep }
  | { kind: 'code'; session: SigningSessionResponse; sentAt: number; resent: boolean }
  | { kind: 'done' }
  | { kind: 'closed' };

const codeScreen = (session: SigningSessionResponse, resent: boolean): Screen => ({
  kind: 'code',
  session,
  sentAt: Date.now(),
  resent,
});

const noticeSeenKey = (statementId: string) => `ssm-usor.portal.statement-notice.${statementId}`;

// The notice informs and asks for nothing, so the browser remembers it was read: a new device or
// a private window shows it once more, and nothing has to be stored about the worker.
function hasSeenNotice(statementId: string) {
  try {
    return localStorage.getItem(noticeSeenKey(statementId)) === '1';
  } catch {
    return false;
  }
}

function rememberNoticeSeen(statementId: string) {
  try {
    localStorage.setItem(noticeSeenKey(statementId), '1');
  } catch {
    return;
  }
}

// What the first step shows of the record. The home address is asked for box by box instead.
const shownDataOf = ({ declarant }: PortalStatement) =>
  JSON.stringify({ ...declarant, homeAddress: null });

export function StatementPage({ statementId }: { statementId: string }) {
  const { t } = useLingui();
  const participation = useParticipation();
  const apiRequest = useApiRequest();
  const query = useGetPortalStatement(participation.participantId, statementId, {
    request: apiRequest,
    // The steps keep the statement they open with, so they must not open with one from before the
    // addendum was signed or the specialist corrected the data.
    query: { gcTime: 0 },
  });

  if (query.data) {
    return <StatementSteps participation={participation} initial={query.data.statement} />;
  }
  return (
    <FocusPage testId="statement-page" title={t`Declarația`} screen="loading">
      {query.isPending ? <PageLoading /> : <PageFailed onRetry={() => void query.refetch()} />}
    </FocusPage>
  );
}

function StatementSteps({
  participation,
  initial,
}: {
  participation: Participation;
  initial: PortalStatement;
}) {
  const { t, i18n } = useLingui();
  const apiRequest = useApiRequest();
  const queryClient = useQueryClient();
  const { participantId, organizationName } = participation;
  const [statement, setStatement] = useState(initial);
  const [screen, setScreen] = useState<Screen>(() =>
    initial.state !== 'requested'
      ? { kind: 'done' }
      : isEmptyDraft(initial) && !hasSeenNotice(initial.id)
        ? { kind: 'notice' }
        : { kind: 'form', step: 'data' }
  );
  const [confirmedData, setConfirmedData] = useState<string | null>(null);
  const confirmed = confirmedData === shownDataOf(statement);
  const [problems, setProblems] = useState<StatementProblem[]>([]);
  // Whoever has read the declaration once goes back to reading it from the step they correct.
  const [hasRead, setHasRead] = useState(false);
  const [starting, setStarting] = useState(false);
  const [startFailure, setStartFailure] = useState<SessionFailure | null>(null);
  const draft = useStatementDraft(participantId, statement, setStatement, () => {
    refreshList();
    setScreen({ kind: 'closed' });
  });

  function refreshList() {
    void queryClient.invalidateQueries({
      queryKey: getListPortalStatementsQueryKey(participantId),
    });
  }

  const steps = stepsOf(statement);
  const blocked = statement.signing.blocked;
  const agreementBlock = blocked === 'agreement_required' || blocked === 'agreement_pending';
  const step = screen.kind === 'form' && !agreementBlock ? screen.step : null;

  // A field with a problem takes the focus from the heading of a step that opens with one.
  useEffect(() => {
    if (problems.length > 0)
      document.querySelector<HTMLElement>('main [aria-invalid="true"]')?.focus();
  }, [problems]);

  function open(next: StatementStep) {
    if (next === 'read') setHasRead(true);
    setProblems([]);
    setStartFailure(null);
    setScreen({ kind: 'form', step: next });
  }

  function leaveStep(from: StatementStep) {
    // Signing needs the confirmation, writing the rest does not.
    const found = problemsOf(statement, draft.values, true).filter(
      (problem) => stepOf[problem] === from
    );
    if (found.length > 0) {
      void draft.persist();
      setProblems(found);
      return;
    }
    void draft.saveMarked((field) => stepOf[field] === from);
    open(hasRead ? 'read' : steps[steps.indexOf(from) + 1]!);
  }

  async function requestSession() {
    const saved = await draft.saveMarked(() => true, true);
    if (!saved) {
      setScreen((current) => (current.kind === 'code' ? { kind: 'form', step: 'read' } : current));
      return null;
    }
    // The specialist may have changed the record since the worker confirmed it.
    if (shownDataOf(saved) !== confirmedData) {
      setScreen({ kind: 'form', step: 'data' });
      setProblems(['confirm']);
      return null;
    }
    return createPortalSigningSession(
      participantId,
      { requestIds: [], statementIds: [statement.id] },
      apiRequest
    );
  }

  async function sign() {
    const found = problemsOf(statement, draft.values, confirmed);
    const first = steps.find((each) => found.some((problem) => stepOf[problem] === each));
    if (first) {
      setScreen({ kind: 'form', step: first });
      setProblems(found);
      return;
    }
    setStarting(true);
    setStartFailure(null);
    try {
      const session = await requestSession();
      if (session) setScreen(codeScreen(session, false));
    } catch (cause) {
      if (!isClientOutdatedError(cause)) setStartFailure(sessionFailureOf(cause));
    } finally {
      setStarting(false);
    }
  }

  function signed() {
    refreshList();
    setStatement((current) => ({
      ...current,
      state: 'signed',
      signedAt: new Date().toISOString(),
    }));
    setScreen({ kind: 'done' });
  }

  const stepProps = {
    statement,
    values: draft.values,
    change: (update: Parameters<typeof draft.change>[0]) => {
      if (problems.length > 0) setProblems([]);
      draft.change(update);
    },
    problems,
  };

  return (
    <FocusPage
      testId="statement-page"
      title={t`Declarația`}
      progress={step ? { at: steps.indexOf(step) + 1, of: steps.length } : undefined}
      screen={step ?? screen.kind}
    >
      {screen.kind === 'notice' && (
        <NoticeScreen
          statement={statement}
          organizationName={organizationName}
          onContinue={() => {
            rememberNoticeSeen(statement.id);
            open('data');
          }}
        />
      )}
      {screen.kind === 'form' && agreementBlock && (
        <AgreementScreen participation={participation} pending={blocked === 'agreement_pending'} />
      )}
      {step && (
        <div className="grid gap-5" data-testid="statement-form" data-step={step}>
          {blocked && (step === 'data' || step === 'read') && (
            <BlockedNotice blocked={blocked} organizationName={organizationName} />
          )}
          {step === 'data' && (
            <StatementDataStep
              {...stepProps}
              participantId={participantId}
              organizationName={organizationName}
              onConfirm={() => {
                setConfirmedData(shownDataOf(statement));
                leaveStep('data');
              }}
              onContinue={() => leaveStep('data')}
              onReported={(reported) => {
                setConfirmedData(null);
                setStatement(reported);
              }}
            />
          )}
          {step === 'identity' && (
            <StatementIdentityStep
              {...stepProps}
              participantId={participantId}
              beforeRead={async () => (await draft.persist()) !== null}
              onRead={(fields) => {
                setProblems([]);
                draft.fillFromPhoto(fields);
              }}
              onLimitReached={() =>
                setStatement((current) => ({ ...current, idReadsRemaining: 0 }))
              }
              onContinue={() => leaveStep('identity')}
            />
          )}
          {step === 'home' && (
            <StatementHomeStep {...stepProps} onContinue={() => leaveStep('home')} />
          )}
          {step === 'story' && (
            <StatementStoryStep {...stepProps} onContinue={() => leaveStep('story')} />
          )}
          {step === 'read' && (
            <StatementReadStep
              statement={statement}
              values={draft.values}
              starting={starting}
              startError={
                startFailure?.sms ? (
                  <SmsRefusalNotice
                    refusal={startFailure.sms}
                    organizationName={organizationName}
                    testId="statement-sms-refused"
                  />
                ) : (
                  startFailure && (
                    <Notice variant="destructive" data-testid="statement-start-error">
                      <span data-replay-copy>{i18n._(startFailure.message)}</span>
                    </Notice>
                  )
                )
              }
              onSign={() => void sign()}
              onChangeStep={open}
            />
          )}
          <SaveStatus state={draft.saveState} />
        </div>
      )}
      {screen.kind === 'code' && (
        <div data-testid="statement-code-step">
          <SigningCodeStep
            key={screen.session.sessionId}
            participation={participation}
            session={screen.session}
            sentAt={screen.sentAt}
            resent={screen.resent}
            signLabel={t`Semnează declarația`}
            backLabel={<Trans>Înapoi la declarație</Trans>}
            requestSession={requestSession}
            onResent={(session) => setScreen(codeScreen(session, true))}
            onBack={() => open('read')}
            onSigned={(result) => {
              const answer = result.statements.find((each) => each.statementId === statement.id);
              if (answer?.signed) {
                signed();
                return null;
              }
              return answer?.reason
                ? i18n._(statementFailureMessages[answer.reason])
                : t`Declarația nu a putut fi semnată. Încearcă din nou; dacă se repetă, spune-i specialistului.`;
            }}
          />
        </div>
      )}
      {screen.kind === 'done' && <DoneScreen statement={statement} />}
      {screen.kind === 'closed' && (
        <section data-testid="statement-closed" className="grid gap-5">
          <StepHeading
            title={<Trans>Declarația nu mai așteaptă semnătura ta</Trans>}
            description={
              <Trans>
                Nu o mai poți completa sau semna. Dacă nu știi de ce, întreabă specialistul.
              </Trans>
            }
          />
          <HomeButton />
        </section>
      )}
    </FocusPage>
  );
}

function NoticeScreen({
  statement,
  organizationName,
  onContinue,
}: {
  statement: PortalStatement;
  organizationName: string;
  onContinue: () => void;
}) {
  const { i18n } = useLingui();
  const NoticeText = isDeclaration(statement)
    ? DeclarationPrivacyNoticeText
    : StatementPrivacyNoticeText;
  return (
    <>
      <StepHeading title={<Trans>Înainte să scrii declarația</Trans>} />
      <div className={cn(cardClass, 'p-4 sm:p-6')}>
        <NoticeText
          clientName={statement.clientName}
          organizationName={organizationName}
          eventDay={eventDayOf(statement.occurredAt, i18n.locale)}
        />
      </div>
      <Button
        type="button"
        data-replay-copy
        data-testid="statement-notice-continue"
        className="h-12 w-full text-base"
        onClick={onContinue}
      >
        <Trans>Am înțeles, scriu declarația</Trans>
      </Button>
    </>
  );
}

function AgreementScreen({
  participation,
  pending,
}: {
  participation: Participation;
  pending: boolean;
}) {
  return (
    <div className="grid gap-5" data-testid="statement-agreement">
      <StepHeading
        title={<Trans>Mai întâi, actul adițional</Trans>}
        description={
          pending ? (
            <Trans>
              Angajatorul trebuie să contrasemneze actul adițional înainte să poți semna declarația.
            </Trans>
          ) : (
            <Trans>
              Ca să semnezi declarația, ai nevoie de actul adițional care acoperă și declarațiile.
              Semnează-l mai întâi.
            </Trans>
          )
        }
      />
      <AgreementSection participation={participation} />
      {pending && <HomeButton />}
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
          Nu avem un email sau un telefon la care să-ți trimitem codul de semnare. Specialistul îți
          dă declarația pe hârtie, s-o completezi și s-o semnezi de mână.
        </Trans>
      )}
    </Notice>
  );
}

function DoneScreen({ statement }: { statement: PortalStatement }) {
  const formatDate = useFormatDate();
  const signedDay = statement.signedAt ? formatDate(romanianDayOf(statement.signedAt)) : null;
  return (
    <section data-testid="statement-done" data-state={statement.state} className="grid gap-5">
      <SuccessBadge />
      <StepHeading
        replayCopy={false}
        title={<Trans>Ai semnat declarația</Trans>}
        description={
          statement.state === 'in_dossier' ? (
            <Trans>A intrat în dosarul cercetării.</Trans>
          ) : signedDay && isDeclaration(statement) ? (
            <Trans>
              Ai semnat pe {signedDay}. Angajatorul o primește acum; nu mai ai nimic de făcut.
            </Trans>
          ) : signedDay && statement.form === 'minor' ? (
            <Trans>
              Ai semnat pe {signedDay}. Specialistul care a cerut-o o primește acum; nu mai ai nimic
              de făcut.
            </Trans>
          ) : signedDay ? (
            <Trans>
              Ai semnat pe {signedDay}. Comisia de cercetare o primește acum; nu mai ai nimic de
              făcut.
            </Trans>
          ) : (
            <Trans>Nu mai ai nimic de făcut.</Trans>
          )
        }
      />
      <HomeButton />
    </section>
  );
}

function HomeButton() {
  return (
    <Button asChild className="h-12 w-full text-base">
      <Link data-replay-copy to="/" data-testid="statement-home">
        <Trans>Înapoi la Acasă</Trans>
      </Link>
    </Button>
  );
}
