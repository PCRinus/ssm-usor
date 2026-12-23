import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import { testErrorReasons } from '@ssm-usor/contracts';
import { Button } from '@ssm-usor/ui/components/button';
import { Notice } from '@ssm-usor/ui/components/notice';
import { cn } from '@ssm-usor/ui/lib/utils';
import { Check, LoaderCircle } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';

import { finishPortalTestAttempt, type TestAttemptOutcome } from '@/api/generated/api';
import { apiErrorReason, isClientOutdatedError } from '@/api/http';
import { useReloadContext } from '@/features/reload/reload-store';
import { useApiRequest } from '@/lib/request';

import {
  type Attempt,
  type AttemptSaveController,
  type AttemptSaveSession,
  sameChoice,
} from './attempt';

const SUBMIT_DOUBLE_TAP_GUARD_MS = 400;

function failureOf(cause: unknown, finishing: boolean): MessageDescriptor {
  if (apiErrorReason(cause) === testErrorReasons.attemptFinished) {
    return msg`Testul acesta a fost deja trimis. Întoarce-te la Instruiri pentru rezultat.`;
  }
  return finishing
    ? msg`Nu am putut trimite testul. Verifică conexiunea la internet și încearcă din nou; răspunsurile sunt păstrate.`
    : msg`Nu am putut salva răspunsul. Verifică conexiunea la internet și încearcă din nou.`;
}

export function TestSitting({
  participantId,
  title,
  attempt: startedAttempt,
  initialIndex,
  initialError = null,
  saveController,
  onAbandonedSettle,
  onLeave,
  onFinished,
}: {
  participantId: string;
  title: string;
  attempt: Attempt;
  initialIndex: number;
  initialError?: unknown | null;
  saveController: AttemptSaveController;
  onAbandonedSettle?: () => void;
  onLeave: () => void;
  onFinished: (outcome: TestAttemptOutcome) => void;
}) {
  const { t, i18n } = useLingui();
  const apiRequest = useApiRequest();
  const [answers, setAnswers] = useState(() =>
    startedAttempt.questions.map((question) => question.chosen)
  );
  const [index, setIndex] = useState(initialIndex);
  const [submitting, setSubmitting] = useState(false);
  const [sending, setSending] = useState(false);
  const [submitGuarded, setSubmitGuarded] = useState(false);
  const [failure, setFailure] = useState<MessageDescriptor | null>(() =>
    initialError && !isClientOutdatedError(initialError) ? failureOf(initialError, false) : null
  );
  const [earliestPending, setEarliestPending] = useState<number | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const questionId = useId();
  const savedAnswersRef = useRef<(number[] | undefined)[]>(
    startedAttempt.questions.map((question) => [...question.chosen])
  );
  const sessionRef = useRef<AttemptSaveSession | null>(null);
  const submitGuardTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const total = startedAttempt.questions.length;
  const question = startedAttempt.questions[index]!;
  const chosen = answers[index] ?? [];
  const last = index === total - 1;
  const position = index + 1;
  const reloadQuestion = earliestPending !== null ? earliestPending + 1 : position;
  const setReloadContext = useReloadContext({ kind: 'test', question: reloadQuestion, sending });

  const callbacksRef = useRef({
    apiRequest,
    setReloadContext,
    onAbandonedSettle,
  });
  useEffect(() => {
    callbacksRef.current = { apiRequest, setReloadContext, onAbandonedSettle };
  });

  const clearSubmitGuard = () => {
    if (submitGuardTimerRef.current !== null) {
      clearTimeout(submitGuardTimerRef.current);
      submitGuardTimerRef.current = null;
    }
    setSubmitGuarded(false);
  };

  useEffect(() => {
    const session = saveController.openSession({
      participantId,
      attemptId: startedAttempt.id,
      savedAnswers: savedAnswersRef.current,
      getApiRequest: () => callbacksRef.current.apiRequest,
      onPendingChange: setEarliestPending,
      onBeforeRequest: (questionIndex) =>
        callbacksRef.current.setReloadContext({ kind: 'test', question: questionIndex + 1 }),
      onSaveError: (questionIndex, cause) => {
        if (!isClientOutdatedError(cause)) {
          setFailure(failureOf(cause, false));
          setIndex(questionIndex);
        }
      },
      onAbandonedSettle: () => callbacksRef.current.onAbandonedSettle?.(),
    });
    sessionRef.current = session;
    return () => {
      session.abandon();
      if (sessionRef.current === session) sessionRef.current = null;
      if (submitGuardTimerRef.current !== null) {
        clearTimeout(submitGuardTimerRef.current);
        submitGuardTimerRef.current = null;
      }
    };
  }, [participantId, saveController, startedAttempt.id]);

  useEffect(() => {
    headingRef.current?.focus();
  }, [index]);

  const toggle = (option: number) => {
    if (submitting) return;
    clearSubmitGuard();
    const next = chosen.includes(option)
      ? chosen.filter((each) => each !== option)
      : [...chosen, option].sort((a, b) => a - b);
    setAnswers(answers.map((each, at) => (at === index ? next : each)));
    setFailure(null);
  };

  async function next(clickDetail: number) {
    const session = sessionRef.current;
    if (!session || !session.isActive() || submitting || chosen.length === 0) return;
    if (last && (submitGuarded || clickDetail > 1)) return;
    setFailure(null);
    session.clearError();

    if (!last) {
      session.enqueue(index, chosen);
      session.start();
      const nextIndex = index + 1;
      if (nextIndex === total - 1 && (answers[nextIndex]?.length ?? 0) > 0) {
        clearSubmitGuard();
        setSubmitGuarded(true);
        submitGuardTimerRef.current = setTimeout(() => {
          submitGuardTimerRef.current = null;
          setSubmitGuarded(false);
        }, SUBMIT_DOUBLE_TAP_GUARD_MS);
      }
      setIndex(nextIndex);
      return;
    }

    const firstMissing = answers.findIndex((selected) => selected.length === 0);
    if (firstMissing !== -1) {
      clearSubmitGuard();
      setIndex(firstMissing);
      return;
    }

    setSubmitting(true);
    for (let at = 0; at < total; at += 1) {
      session.enqueue(at, answers[at]!);
    }

    try {
      await session.drain();
      if (!session.isActive() || session.lastError()) return;

      const unsavedIndex = answers.findIndex((selected, at) => {
        const saved = savedAnswersRef.current[at];
        return selected.length === 0 || saved === undefined || !sameChoice(selected, saved);
      });
      if (unsavedIndex !== -1) {
        setIndex(unsavedIndex);
        return;
      }

      setSending(true);
      setReloadContext({ kind: 'test', question: position, sending: true });
      const outcome = await finishPortalTestAttempt(participantId, startedAttempt.id, apiRequest);
      onFinished(outcome);
    } catch (cause) {
      if (session.isActive() && !isClientOutdatedError(cause)) {
        setFailure(failureOf(cause, true));
      }
    } finally {
      if (session.isActive()) {
        setSending(false);
        setSubmitting(false);
      }
    }
  }

  return (
    <div className="grid gap-6" data-testid="test-sitting" data-index={index}>
      <div className="grid gap-3">
        <h1 data-replay-copy className="text-sm font-medium text-muted-foreground">
          {title}
        </h1>
        <div className="grid gap-2">
          <p
            data-replay-copy
            data-testid="test-counter"
            className="text-[0.9375rem] font-semibold tabular-nums"
            aria-live="polite"
          >
            {t`${position} din ${total}`}
          </p>
          <ol className="flex gap-1" aria-hidden="true">
            {startedAttempt.questions.map((each, at) => (
              <li
                key={each.questionId}
                className={cn(
                  'h-1.5 flex-1 rounded-full bg-muted',
                  (answers[at]?.length ?? 0) > 0 && 'bg-primary',
                  at === index && 'bg-brand-lime'
                )}
              />
            ))}
          </ol>
        </div>
      </div>

      <div role="group" aria-labelledby={questionId} className="grid gap-4">
        <div className="grid gap-1.5">
          <h2
            id={questionId}
            ref={headingRef}
            tabIndex={-1}
            data-replay-copy
            data-testid="test-question"
            className="text-[1.1875rem] leading-snug font-semibold tracking-tight break-words outline-none sm:text-xl"
          >
            {question.text}
          </h2>
          <p data-replay-copy className="text-sm text-muted-foreground">
            <Trans>Pot fi corecte unul sau mai multe răspunsuri.</Trans>
          </p>
        </div>
        <ul className="grid gap-2.5">
          {question.options.map((option, at) => {
            const checked = chosen.includes(at);
            return (
              <li key={`${question.questionId}-${at}`}>
                <label
                  data-testid="test-option"
                  className={cn(
                    'relative flex min-h-14 cursor-pointer items-start gap-3.5 rounded-xl border bg-card px-4 py-3.5 transition-colors has-[:disabled]:cursor-default has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/50 sm:px-5',
                    'has-[:checked]:border-primary has-[:checked]:bg-(--panel) hover:not-has-[:checked]:bg-muted/50'
                  )}
                >
                  {/* A click on even the border must hit the blocked input, or replay identifies the option. */}
                  <input
                    type="checkbox"
                    data-no-replay
                    className="ph-no-capture peer absolute -inset-px z-10 size-[calc(100%+2px)] cursor-pointer opacity-0 disabled:cursor-default"
                    checked={checked}
                    disabled={submitting}
                    onChange={() => toggle(at)}
                  />
                  <span
                    aria-hidden="true"
                    className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-md border border-input bg-card peer-checked:border-primary peer-checked:bg-primary peer-checked:text-primary-foreground peer-checked:[&>svg]:visible"
                  >
                    <Check className="invisible size-4" />
                  </span>
                  <span
                    data-replay-copy
                    className="min-w-0 flex-1 text-[0.9375rem] leading-relaxed break-words"
                  >
                    {option.text}
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
      </div>

      {failure && (
        <Notice variant="destructive" data-testid="test-sitting-error">
          <span data-replay-copy>{i18n._(failure)}</span>
        </Notice>
      )}

      <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-3 sm:flex sm:justify-between">
        <Button
          data-replay-copy
          variant="outline"
          data-testid="test-back"
          className="h-12 px-5 text-base"
          disabled={submitting}
          onClick={() => {
            clearSubmitGuard();
            if (index === 0) onLeave();
            else setIndex(index - 1);
          }}
        >
          <Trans>Înapoi</Trans>
        </Button>
        <Button
          data-replay-copy
          data-testid={last ? 'test-submit' : 'test-next'}
          className="h-12 text-base sm:px-8"
          disabled={submitting || chosen.length === 0 || (last && submitGuarded)}
          onClick={(event) => void next(event.detail)}
        >
          {submitting && <LoaderCircle aria-hidden="true" className="animate-spin" />}
          {last ? t`Trimite testul` : t`Continuă`}
        </Button>
      </div>
    </div>
  );
}
