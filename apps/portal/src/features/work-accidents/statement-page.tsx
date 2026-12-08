import { Trans, useLingui } from '@lingui/react/macro';
import { Button } from '@ssm-usor/ui/components/button';
import { Notice } from '@ssm-usor/ui/components/notice';
import { cn } from '@ssm-usor/ui/lib/utils';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { CircleCheck } from 'lucide-react';
import { useState } from 'react';

import {
  createPortalSigningSession,
  getGetPortalStatementQueryKey,
  getListPortalStatementsQueryKey,
  type SigningSessionResponse,
  useGetPortalStatement,
} from '@/api/generated/api';
import { isClientOutdatedError } from '@/api/http';
import { cardClass, Page, PageFailed, PageHeader, PageLoading } from '@/components/page';
import {
  type Participation,
  useParticipation,
} from '@/features/participation/participation-context';
import { AgreementSection } from '@/features/signing/agreement-section';
import { SigningCodeStep, SigningSteps } from '@/features/signing/signing-code-step';
import { type SessionFailure, sessionFailureOf } from '@/features/signing/signing-failures';
import { statementFailureMessages } from '@/features/signing/signing-messages';
import { SmsRefusalNotice } from '@/features/signing/sms-refusal-notice';
import { useApiRequest } from '@/lib/request';

import { StatementForm } from './statement-form';
import {
  DeclarationPrivacyNoticeText,
  StatementPrivacyNoticeText,
} from './statement-privacy-notice';
import { eventDayOf, isDeclaration, isEmptyDraft, type PortalStatement } from './statement-values';

type Step =
  | { kind: 'notice' }
  | { kind: 'form' }
  | { kind: 'code'; session: SigningSessionResponse; sentAt: number; resent: boolean }
  | { kind: 'done' };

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

export function StatementPage({ statementId }: { statementId: string }) {
  const participation = useParticipation();
  const apiRequest = useApiRequest();
  const query = useGetPortalStatement(participation.participantId, statementId, {
    request: apiRequest,
  });

  if (query.isPending) {
    return (
      <Page testId="statement-page">
        <PageLoading />
      </Page>
    );
  }
  if (query.isError) {
    return (
      <Page testId="statement-page">
        <PageFailed onRetry={() => void query.refetch()} />
      </Page>
    );
  }
  return <StatementSteps participation={participation} initial={query.data.statement} />;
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
  const [statement, setStatement] = useState(initial);
  const [step, setStep] = useState<Step>(() =>
    initial.state !== 'requested'
      ? { kind: 'done' }
      : isEmptyDraft(initial) && !hasSeenNotice(initial.id)
        ? { kind: 'notice' }
        : { kind: 'form' }
  );
  const [starting, setStarting] = useState(false);
  const [startFailure, setStartFailure] = useState<SessionFailure | null>(null);
  const day = eventDayOf(statement.occurredAt, i18n.locale);
  const { participantId } = participation;
  const agreementBlock =
    statement.signing.blocked === 'agreement_required' ||
    statement.signing.blocked === 'agreement_pending';

  function keep(update: PortalStatement | ((current: PortalStatement) => PortalStatement)) {
    const apply = (current: PortalStatement) =>
      typeof update === 'function' ? update(current) : update;
    setStatement(apply);
    queryClient.setQueryData<{ statement: PortalStatement }>(
      getGetPortalStatementQueryKey(participantId, statement.id),
      (data) => data && { statement: apply(data.statement) }
    );
  }

  async function startSigning() {
    setStarting(true);
    setStartFailure(null);
    try {
      const session = await createPortalSigningSession(
        participantId,
        { requestIds: [], statementIds: [statement.id] },
        apiRequest
      );
      setStep({ kind: 'code', session, sentAt: Date.now(), resent: false });
    } catch (cause) {
      if (!isClientOutdatedError(cause)) setStartFailure(sessionFailureOf(cause));
    } finally {
      setStarting(false);
    }
  }

  async function signed() {
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: getGetPortalStatementQueryKey(participantId, statement.id),
      }),
      queryClient.invalidateQueries({ queryKey: getListPortalStatementsQueryKey(participantId) }),
    ]);
    setStatement((current) => ({
      ...current,
      state: 'signed',
      signedAt: new Date().toISOString(),
    }));
    setStep({ kind: 'done' });
  }

  return (
    <Page testId="statement-page">
      {(step.kind === 'code' || step.kind === 'done') && (
        <SigningSteps
          labels={[t`Declarația`, t`Codul`, t`Gata`]}
          current={step.kind === 'code' ? 1 : 2}
          className="max-w-xl"
        />
      )}
      <PageHeader
        eyebrow={statement.clientName}
        title={
          step.kind === 'code'
            ? t`Scrie codul`
            : step.kind === 'notice'
              ? t`Înainte să scrii declarația`
              : t`Declarația despre evenimentul din ${day}`
        }
      />
      {step.kind === 'notice' && (
        <section className={cn(cardClass, 'grid max-w-3xl gap-6 p-5 sm:p-7')}>
          {isDeclaration(statement) ? (
            <DeclarationPrivacyNoticeText
              clientName={statement.clientName}
              organizationName={participation.organizationName}
              eventDay={day}
            />
          ) : (
            <StatementPrivacyNoticeText
              clientName={statement.clientName}
              organizationName={participation.organizationName}
              eventDay={day}
            />
          )}
          <Button
            type="button"
            data-testid="statement-notice-continue"
            className="h-12 w-full text-base sm:w-fit sm:px-8"
            onClick={() => {
              rememberNoticeSeen(statement.id);
              setStep({ kind: 'form' });
            }}
          >
            <Trans>Am înțeles, scriu declarația</Trans>
          </Button>
        </section>
      )}
      {step.kind === 'form' && agreementBlock && (
        <div className="grid max-w-xl gap-4" data-testid="statement-agreement">
          <Notice variant="info">
            {statement.signing.blocked === 'agreement_pending' ? (
              <Trans>
                Angajatorul trebuie să contrasemneze actul adițional înainte să poți semna
                declarația.
              </Trans>
            ) : (
              <Trans>
                Ca să semnezi declarația, ai nevoie de actul adițional care acoperă și declarațiile.
                Semnează-l mai întâi.
              </Trans>
            )}
          </Notice>
          <AgreementSection participation={participation} />
          {statement.signing.blocked === 'agreement_pending' && (
            <Button asChild variant="outline" className="h-12 w-full sm:w-fit sm:px-6">
              <Link to="/" data-testid="statement-home">
                <Trans>Înapoi la pagina principală</Trans>
              </Link>
            </Button>
          )}
        </div>
      )}
      {step.kind === 'form' && !agreementBlock && (
        <StatementForm
          participantId={participantId}
          organizationName={participation.organizationName}
          statement={statement}
          onStatement={keep}
          onSign={() => void startSigning()}
          starting={starting}
          startError={
            startFailure?.sms ? (
              <SmsRefusalNotice
                refusal={startFailure.sms}
                organizationName={participation.organizationName}
                testId="statement-sms-refused"
              />
            ) : (
              startFailure && (
                <Notice variant="destructive" data-testid="statement-start-error">
                  {i18n._(startFailure.message)}
                </Notice>
              )
            )
          }
        />
      )}
      {step.kind === 'code' && (
        <div className="max-w-xl" data-testid="statement-code-step">
          <SigningCodeStep
            key={step.session.sessionId}
            participation={participation}
            session={step.session}
            body={{ requestIds: [], statementIds: [statement.id] }}
            sentAt={step.sentAt}
            resent={step.resent}
            summary={
              <p className="text-foreground/80">
                <Trans>Codul e valabil 10 minute și semnează declarația.</Trans>
              </p>
            }
            backLabel={<Trans>Înapoi la declarație</Trans>}
            onResent={(session) =>
              setStep({ kind: 'code', session, sentAt: Date.now(), resent: true })
            }
            onBack={() => setStep({ kind: 'form' })}
            onSigned={(result) => {
              const answer = result.statements.find((each) => each.statementId === statement.id);
              if (answer?.signed) {
                void signed();
                return null;
              }
              return answer?.reason
                ? i18n._(statementFailureMessages[answer.reason])
                : t`Declarația nu a putut fi semnată. Încearcă din nou; dacă se repetă, spune-i specialistului.`;
            }}
          />
        </div>
      )}
      {step.kind === 'done' && <DoneStep statement={statement} />}
    </Page>
  );
}

function DoneStep({ statement }: { statement: PortalStatement }) {
  const { i18n } = useLingui();
  const signedDay = statement.signedAt ? eventDayOf(statement.signedAt, i18n.locale) : null;
  return (
    <section
      data-testid="statement-done"
      data-state={statement.state}
      className={cn(cardClass, 'grid max-w-xl gap-4 p-5 sm:p-6')}
    >
      <p className="flex items-start gap-3 text-[0.9375rem] leading-relaxed">
        <CircleCheck aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary" />
        <span>
          {statement.state === 'in_dossier' ? (
            <Trans>Declarația ta e semnată și a intrat în dosarul cercetării.</Trans>
          ) : signedDay && isDeclaration(statement) ? (
            <Trans>
              Ai semnat declarația pe {signedDay}. Angajatorul o primește acum; nu mai ai nimic de
              făcut.
            </Trans>
          ) : signedDay ? (
            <Trans>
              Ai semnat declarația pe {signedDay}. Comisia de cercetare o primește acum; nu mai ai
              nimic de făcut.
            </Trans>
          ) : (
            <Trans>Ai semnat declarația. Nu mai ai nimic de făcut.</Trans>
          )}
        </span>
      </p>
      <Button asChild variant="outline" className="h-12 w-full sm:w-fit sm:px-6">
        <Link to="/" data-testid="statement-home">
          <Trans>Înapoi la pagina principală</Trans>
        </Link>
      </Button>
    </section>
  );
}
