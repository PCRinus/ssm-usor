import { msg } from '@lingui/core/macro';
import { useLingui } from '@lingui/react/macro';
import {
  isKnowledgeTestOf,
  type KnowledgeTest,
  knowledgeTestSchema,
  testErrorReasons,
  type TrainingDomain,
  trainingDomainSchema,
} from '@ssm-usor/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { Navigate } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';

import {
  getGetPortalTestsQueryKey,
  getListPortalClientEmployeesQueryKey,
  startPortalTestAttempt,
  type TestAttemptOutcome,
  useGetPortalTests,
  useGetPortalTestStudyCard,
} from '@/api/generated/api';
import { apiErrorReason } from '@/api/http';
import { FocusPage, StepHeading } from '@/components/focus-page';
import { PageFailed, PageLoading } from '@/components/page';
import { useParticipation } from '@/features/participation/participation-context';
import { invalidateSigningQueries } from '@/features/signing/signing-items';
import { testTitleMessage } from '@/lib/labels';
import { useApiRequest } from '@/lib/request';

import { type Attempt, attemptSaveControllerFor, resumeIndexOf } from './attempt';
import { StudyCard } from './study-card';
import { FailedResult, PassedResult } from './test-result';
import { TestSitting } from './test-sitting';

type Screen =
  | { kind: 'card' }
  | { kind: 'sitting'; attempt: Attempt; index: number; initialError: unknown | null }
  | { kind: 'result'; outcome: TestAttemptOutcome };

function testOf(domain: string, test: string) {
  const parsedDomain = trainingDomainSchema.safeParse(domain);
  const parsedTest = knowledgeTestSchema.safeParse(test);
  if (!parsedDomain.success || !parsedTest.success) return null;
  if (!isKnowledgeTestOf(parsedDomain.data, parsedTest.data)) return null;
  return { domain: parsedDomain.data, test: parsedTest.data };
}

export function TestPage(params: { domain: string; test: string }) {
  const participation = useParticipation();
  if (participation.employeeId === null) return <Navigate to="/" replace />;
  const knowledgeTest = testOf(params.domain, params.test);
  if (!knowledgeTest) return <Navigate to="/instruiri" replace />;
  return (
    <KnowledgeTestFlow
      key={`${knowledgeTest.domain}-${knowledgeTest.test}`}
      participantId={participation.participantId}
      domain={knowledgeTest.domain}
      test={knowledgeTest.test}
    />
  );
}

function KnowledgeTestFlow({
  participantId,
  domain,
  test: knowledgeTest,
}: {
  participantId: string;
  domain: TrainingDomain;
  test: KnowledgeTest;
}) {
  const { t, i18n } = useLingui();
  const apiRequest = useApiRequest();
  const queryClient = useQueryClient();
  const tests = useGetPortalTests(participantId, { request: apiRequest });
  const card = useGetPortalTestStudyCard(participantId, domain, knowledgeTest, {
    request: apiRequest,
  });
  const [screen, setScreen] = useState<Screen>({ kind: 'card' });
  const [starting, setStarting] = useState(false);
  const [startFailure, setStartFailure] = useState<string | null>(null);
  const saveController = attemptSaveControllerFor(`${participantId}:${domain}:${knowledgeTest}`);
  const mountedRef = useRef(true);
  const title = i18n._(testTitleMessage(domain, knowledgeTest));

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const invalidateTests = () =>
    void queryClient.invalidateQueries({ queryKey: getGetPortalTestsQueryKey(participantId) });

  async function start() {
    if (starting) return;
    setStarting(true);
    setStartFailure(null);
    try {
      await saveController.waitForIdle();
      if (!mountedRef.current) return;
      const { attempt } = await startPortalTestAttempt(
        participantId,
        domain,
        knowledgeTest,
        apiRequest
      );
      if (!mountedRef.current) return;
      const abandonedError = saveController.consumeAbandonedError(attempt.id);
      setScreen({
        kind: 'sitting',
        attempt,
        index: abandonedError?.questionIndex ?? resumeIndexOf(attempt),
        initialError: abandonedError?.cause ?? null,
      });
      invalidateTests();
    } catch (cause) {
      if (!mountedRef.current) return;
      const notAwaiting = apiErrorReason(cause) === testErrorReasons.notAwaiting;
      setStartFailure(
        i18n._(
          notAwaiting
            ? msg`Nu mai ai de susținut testul.`
            : msg`Nu am putut porni testul. Verifică conexiunea la internet și încearcă din nou.`
        )
      );
      if (notAwaiting) invalidateTests();
    } finally {
      if (mountedRef.current) setStarting(false);
    }
  }

  function finished(outcome: TestAttemptOutcome) {
    invalidateTests();
    if (outcome.passed) {
      void invalidateSigningQueries(queryClient);
      // An administrator who is also a worker sees their own test in the list of workers.
      void queryClient.invalidateQueries({
        queryKey: getListPortalClientEmployeesQueryKey(participantId),
      });
    }
    if (mountedRef.current) setScreen({ kind: 'result', outcome });
  }

  function goToQuestion(index: number) {
    setScreen((current) => (current.kind === 'sitting' ? { ...current, index } : current));
  }

  const domainTests = tests.data?.[domain];
  const progress =
    screen.kind === 'sitting'
      ? { at: screen.index + 1, of: screen.attempt.questions.length }
      : undefined;

  return (
    <FocusPage
      testId="test-page"
      title={title}
      progress={progress && { ...progress, label: t`${progress.at} din ${progress.of}` }}
      screen={screen.kind}
    >
      {screen.kind === 'sitting' && (
        <TestSitting
          key={screen.attempt.id}
          participantId={participantId}
          attempt={screen.attempt}
          index={screen.index}
          onQuestion={goToQuestion}
          initialError={screen.initialError}
          saveController={saveController}
          onAbandonedSettle={() => invalidateTests()}
          onLeave={() => {
            setScreen({ kind: 'card' });
            invalidateTests();
          }}
          onFinished={finished}
        />
      )}
      {screen.kind === 'result' &&
        (screen.outcome.passed ? (
          <PassedResult
            participantId={participantId}
            outcome={screen.outcome}
            result={domainTests?.results.find((result) => result.attemptId === screen.outcome.id)}
            refreshing={tests.isFetching}
          />
        ) : (
          <FailedResult
            outcome={screen.outcome}
            retaking={starting}
            retakeFailure={startFailure}
            onRetake={() => void start()}
            onStudy={() => setScreen({ kind: 'card' })}
          />
        ))}
      {screen.kind === 'card' && (
        <>
          <StepHeading title={t`Ce trebuie să știi`} />
          {card.isPending || tests.isPending ? (
            <PageLoading />
          ) : card.isError || tests.isError || !card.data || !domainTests ? (
            <PageFailed
              onRetry={() => {
                void card.refetch();
                void tests.refetch();
              }}
            />
          ) : (
            <StudyCard
              participantId={participantId}
              domain={domain}
              card={card.data}
              awaiting={domainTests.status.awaitingTest === knowledgeTest}
              inProgress={domainTests.inProgress?.test === knowledgeTest}
              starting={starting}
              startFailure={startFailure}
              onStart={() => void start()}
            />
          )}
        </>
      )}
    </FocusPage>
  );
}
