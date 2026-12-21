import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import { testErrorReasons } from '@ssm-usor/contracts';
import { Button } from '@ssm-usor/ui/components/button';
import { Notice } from '@ssm-usor/ui/components/notice';
import { cn } from '@ssm-usor/ui/lib/utils';
import { Check, LoaderCircle } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';

import {
  answerPortalTestAttempt,
  finishPortalTestAttempt,
  type TestAttemptOutcome,
} from '@/api/generated/api';
import { apiErrorReason, isClientOutdatedError } from '@/api/http';
import { useReloadContext } from '@/features/reload/reload-store';
import { useApiRequest } from '@/lib/request';

import type { Attempt } from './attempt';

const sameChoice = (a: number[], b: number[]) =>
  a.length === b.length && a.every((option) => b.includes(option));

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
  onLeave,
  onFinished,
}: {
  participantId: string;
  title: string;
  attempt: Attempt;
  initialIndex: number;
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
  const [failure, setFailure] = useState<MessageDescriptor | null>(null);
  const [earliestPending, setEarliestPending] = useState<number | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const questionId = useId();
  const savedAnswersRef = useRef<number[][]>(
    startedAttempt.questions.map((question) => question.chosen)
  );
  const queuedAnswersRef = useRef<number[][]>(
    startedAttempt.questions.map((question) => question.chosen)
  );
  const pendingQueueRef = useRef<{ questionIndex: number; chosen: number[] }[]>([]);
  const processingRef = useRef<Promise<void> | null>(null);
  const saveErrorRef = useRef<{ questionIndex: number; cause: unknown } | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    headingRef.current?.focus();
  }, [index]);

  const total = startedAttempt.questions.length;
  const question = startedAttempt.questions[index]!;
  const chosen = answers[index] ?? [];
  const last = index === total - 1;
  const position = index + 1;
  const reloadQuestion = earliestPending !== null ? earliestPending + 1 : position;
  const setReloadContext = useReloadContext({ kind: 'test', question: reloadQuestion });

  const syncEarliestPending = () => {
    if (!mountedRef.current) return;
    const queue = pendingQueueRef.current;
    setEarliestPending(
      queue.length > 0 ? Math.min(...queue.map((item) => item.questionIndex)) : null
    );
  };

  const enqueueSave = (questionIndex: number, nextChosen: number[]) => {
    if (sameChoice(nextChosen, queuedAnswersRef.current[questionIndex] ?? [])) return;
    queuedAnswersRef.current[questionIndex] = nextChosen;
    const queued = pendingQueueRef.current;
    // Index 0 may already be in flight, so coalesce only into unstarted entries after it.
    const existing = queued.findIndex(
      (item, pos) => pos > 0 && item.questionIndex === questionIndex
    );
    if (existing !== -1) {
      queued[existing] = { questionIndex, chosen: nextChosen };
    } else {
      queued.push({ questionIndex, chosen: nextChosen });
    }
    syncEarliestPending();
  };

  const processQueue = (): Promise<void> => {
    if (processingRef.current) return processingRef.current;
    const run = (async () => {
      while (pendingQueueRef.current.length > 0) {
        const item = pendingQueueRef.current[0]!;
        setReloadContext({ kind: 'test', question: item.questionIndex + 1 });
        try {
          const { attempt } = await answerPortalTestAttempt(
            participantId,
            startedAttempt.id,
            String(item.questionIndex),
            { chosen: item.chosen },
            apiRequest
          );
          savedAnswersRef.current[item.questionIndex] =
            attempt.questions[item.questionIndex]?.chosen ?? item.chosen;
          pendingQueueRef.current.shift();
          syncEarliestPending();
        } catch (cause) {
          const remaining = pendingQueueRef.current.splice(0);
          for (const unsaved of remaining) {
            queuedAnswersRef.current[unsaved.questionIndex] =
              savedAnswersRef.current[unsaved.questionIndex] ?? [];
          }
          syncEarliestPending();
          saveErrorRef.current = { questionIndex: item.questionIndex, cause };
          if (mountedRef.current && !isClientOutdatedError(cause)) {
            setFailure(failureOf(cause, false));
            setIndex(item.questionIndex);
          }
          break;
        }
      }
      processingRef.current = null;
    })();
    processingRef.current = run;
    return run;
  };

  const toggle = (option: number) => {
    if (submitting) return;
    const next = chosen.includes(option)
      ? chosen.filter((each) => each !== option)
      : [...chosen, option].sort((a, b) => a - b);
    setAnswers(answers.map((each, at) => (at === index ? next : each)));
    setFailure(null);
  };

  async function next() {
    if (submitting || chosen.length === 0) return;
    setFailure(null);
    saveErrorRef.current = null;

    if (!last) {
      enqueueSave(index, chosen);
      if (pendingQueueRef.current.length > 0) void processQueue();
      setIndex(index + 1);
      return;
    }

    setSubmitting(true);
    for (let at = 0; at < total; at += 1) {
      const selected = answers[at] ?? [];
      if (selected.length > 0) enqueueSave(at, selected);
    }

    try {
      while (pendingQueueRef.current.length > 0 || processingRef.current) {
        await processQueue();
      }
      if (saveErrorRef.current) return;
      setReloadContext({ kind: 'test', question: position, sending: true });
      onFinished(await finishPortalTestAttempt(participantId, startedAttempt.id, apiRequest));
    } catch (cause) {
      if (mountedRef.current && !isClientOutdatedError(cause)) {
        setFailure(failureOf(cause, true));
      }
    } finally {
      if (mountedRef.current) setSubmitting(false);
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
                    'has-[:checked]:border-primary has-[:checked]:bg-accent/60 hover:not-has-[:checked]:bg-muted/50'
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
          onClick={() => (index === 0 ? onLeave() : setIndex(index - 1))}
        >
          <Trans>Înapoi</Trans>
        </Button>
        <Button
          data-replay-copy
          data-testid={last ? 'test-submit' : 'test-next'}
          className="h-12 text-base sm:px-8"
          disabled={submitting || chosen.length === 0}
          onClick={() => void next()}
        >
          {submitting && <LoaderCircle aria-hidden="true" className="animate-spin" />}
          {last ? t`Trimite testul` : t`Continuă`}
        </Button>
      </div>
    </div>
  );
}
