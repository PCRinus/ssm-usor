import { answerPortalTestAttempt, type TestAttemptResponseAttempt } from '@/api/generated/api';
import type { ApiRequestOptions } from '@/api/http';

export type Attempt = TestAttemptResponseAttempt;

export const sameChoice = (a: number[], b: number[]) =>
  a.length === b.length && a.every((option) => b.includes(option));

export function resumeIndexOf(attempt: Attempt) {
  const unanswered = attempt.questions.findIndex((question) => question.chosen.length === 0);
  return unanswered === -1 ? attempt.questions.length - 1 : unanswered;
}

export interface AttemptSaveSession {
  enqueue: (questionIndex: number, chosen: number[]) => void;
  start: () => void;
  drain: () => Promise<void>;
  lastError: () => { questionIndex: number; cause: unknown } | null;
  clearError: () => void;
  isActive: () => boolean;
  abandon: () => void;
}

export class AttemptSaveController {
  private processingPromise: Promise<void> | null = null;
  private activeSessionId = 0;
  private abandonedError: { attemptId: string; questionIndex: number; cause: unknown } | null =
    null;

  async waitForIdle(): Promise<void> {
    while (this.processingPromise) {
      await this.processingPromise.catch(() => {});
    }
  }

  consumeAbandonedError(attemptId: string): { questionIndex: number; cause: unknown } | null {
    const error = this.abandonedError;
    this.abandonedError = null;
    if (!error || error.attemptId !== attemptId) return null;
    return { questionIndex: error.questionIndex, cause: error.cause };
  }

  openSession(params: {
    participantId: string;
    attemptId: string;
    savedAnswers: (number[] | undefined)[];
    getApiRequest: () => ApiRequestOptions;
    onPendingChange: (earliestQuestionIndex: number | null) => void;
    onBeforeRequest: (questionIndex: number) => void;
    onSaveError: (questionIndex: number, cause: unknown) => void;
    onAbandonedSettle?: () => void;
  }): AttemptSaveSession {
    const sessionId = ++this.activeSessionId;
    const queuedAnswers: (number[] | undefined)[] = params.savedAnswers.map((chosen) =>
      chosen ? [...chosen] : undefined
    );
    const pendingQueue: { questionIndex: number; chosen: number[] }[] = [];
    let processing: Promise<void> | null = null;
    let saveError: { questionIndex: number; cause: unknown } | null = null;
    let abandoned = false;
    let abandonedDidWork = false;

    const isActive = () => !abandoned && this.activeSessionId === sessionId;

    const syncEarliestPending = () => {
      if (!isActive()) return;
      params.onPendingChange(
        pendingQueue.length > 0 ? Math.min(...pendingQueue.map((item) => item.questionIndex)) : null
      );
    };

    const enqueue = (questionIndex: number, nextChosen: number[]) => {
      if (!isActive()) return;
      const queued = queuedAnswers[questionIndex];
      if (queued !== undefined && sameChoice(nextChosen, queued)) return;
      queuedAnswers[questionIndex] = [...nextChosen];
      // Index 0 may already be in flight, so coalesce only into unstarted entries after it.
      const existing = pendingQueue.findIndex(
        (item, pos) => pos > 0 && item.questionIndex === questionIndex
      );
      if (existing !== -1) {
        pendingQueue[existing] = { questionIndex, chosen: [...nextChosen] };
      } else {
        pendingQueue.push({ questionIndex, chosen: [...nextChosen] });
      }
      syncEarliestPending();
    };

    const process = (): Promise<void> => {
      if (processing) return processing;
      const previous = this.processingPromise;
      const run = (async () => {
        try {
          if (previous) {
            await previous.catch(() => {});
          }
          while (pendingQueue.length > 0) {
            if (this.activeSessionId !== sessionId) {
              pendingQueue.length = 0;
              return;
            }
            const item = pendingQueue[0]!;
            if (isActive()) {
              params.onBeforeRequest(item.questionIndex);
            } else {
              abandonedDidWork = true;
            }
            let failed = false;
            await answerPortalTestAttempt(
              params.participantId,
              params.attemptId,
              String(item.questionIndex),
              { chosen: item.chosen },
              params.getApiRequest()
            ).then(
              ({ attempt }) => {
                params.savedAnswers[item.questionIndex] =
                  attempt.questions[item.questionIndex]?.chosen ?? item.chosen;
                pendingQueue.shift();
                if (isActive()) {
                  syncEarliestPending();
                } else {
                  abandonedDidWork = true;
                }
              },
              (cause) => {
                params.savedAnswers[item.questionIndex] = undefined;
                if (isActive()) {
                  failed = true;
                  const remaining = pendingQueue.splice(0);
                  for (const unsaved of remaining) {
                    const saved = params.savedAnswers[unsaved.questionIndex];
                    queuedAnswers[unsaved.questionIndex] = saved ? [...saved] : undefined;
                  }
                  syncEarliestPending();
                  saveError = { questionIndex: item.questionIndex, cause };
                  params.onSaveError(item.questionIndex, cause);
                } else {
                  pendingQueue.shift();
                  queuedAnswers[item.questionIndex] = undefined;
                  abandonedDidWork = true;
                  this.abandonedError ??= {
                    attemptId: params.attemptId,
                    questionIndex: item.questionIndex,
                    cause,
                  };
                }
              }
            );
            if (failed) break;
          }
          if (abandonedDidWork) {
            params.onAbandonedSettle?.();
          }
        } finally {
          processing = null;
        }
      })();
      const trackedRun = run.finally(() => {
        if (this.processingPromise === trackedRun) {
          this.processingPromise = null;
        }
      });
      processing = trackedRun;
      this.processingPromise = trackedRun;
      return trackedRun;
    };

    const drain = async () => {
      while (isActive() && (pendingQueue.length > 0 || processing)) {
        await process();
      }
    };

    const abandon = () => {
      abandoned = true;
      if (pendingQueue.length > 0 && !processing) {
        void process();
      }
    };

    return {
      enqueue,
      start: () => {
        if (isActive() && pendingQueue.length > 0) void process();
      },
      drain,
      lastError: () => saveError,
      clearError: () => {
        saveError = null;
      },
      isActive,
      abandon,
    };
  }
}

const attemptSaveControllers = new Map<string, AttemptSaveController>();

export function attemptSaveControllerFor(key: string): AttemptSaveController {
  let controller = attemptSaveControllers.get(key);
  if (!controller) {
    controller = new AttemptSaveController();
    attemptSaveControllers.set(key, controller);
  }
  return controller;
}

export function resetAttemptSaveControllers() {
  attemptSaveControllers.clear();
}
