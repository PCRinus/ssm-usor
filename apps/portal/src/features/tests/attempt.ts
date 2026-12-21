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
  private inFlight: Promise<void> | null = null;
  private activeSessionId = 0;

  async waitForInFlight(): Promise<void> {
    while (this.inFlight) {
      await this.inFlight.catch(() => {});
    }
  }

  openSession(params: {
    participantId: string;
    attemptId: string;
    savedAnswers: number[][];
    getApiRequest: () => ApiRequestOptions;
    onPendingChange: (earliestQuestionIndex: number | null) => void;
    onBeforeRequest: (questionIndex: number) => void;
    onSaveError: (questionIndex: number, cause: unknown) => void;
    onAbandonedSettle?: () => void;
  }): AttemptSaveSession {
    const sessionId = ++this.activeSessionId;
    const queuedAnswers = params.savedAnswers.map((chosen) => [...chosen]);
    const pendingQueue: { questionIndex: number; chosen: number[] }[] = [];
    let processing: Promise<void> | null = null;
    let saveError: { questionIndex: number; cause: unknown } | null = null;
    let abandoned = false;

    const isActive = () => !abandoned && this.activeSessionId === sessionId;

    const syncEarliestPending = () => {
      if (!isActive()) return;
      params.onPendingChange(
        pendingQueue.length > 0 ? Math.min(...pendingQueue.map((item) => item.questionIndex)) : null
      );
    };

    const enqueue = (questionIndex: number, nextChosen: number[]) => {
      if (!isActive()) return;
      if (sameChoice(nextChosen, queuedAnswers[questionIndex] ?? [])) return;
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
      const run = (async () => {
        try {
          while (this.inFlight) {
            await this.inFlight.catch(() => {});
          }
          while (pendingQueue.length > 0) {
            if (!isActive()) {
              pendingQueue.length = 0;
              return;
            }
            const item = pendingQueue[0]!;
            params.onBeforeRequest(item.questionIndex);
            const tracked = answerPortalTestAttempt(
              params.participantId,
              params.attemptId,
              String(item.questionIndex),
              { chosen: item.chosen },
              params.getApiRequest()
            ).then(
              ({ attempt }) => {
                params.savedAnswers[item.questionIndex] =
                  attempt.questions[item.questionIndex]?.chosen ?? item.chosen;
                if (!isActive()) {
                  pendingQueue.length = 0;
                  params.onAbandonedSettle?.();
                  return;
                }
                pendingQueue.shift();
                syncEarliestPending();
              },
              (cause) => {
                const remaining = pendingQueue.splice(0);
                for (const unsaved of remaining) {
                  queuedAnswers[unsaved.questionIndex] = [
                    ...(params.savedAnswers[unsaved.questionIndex] ?? []),
                  ];
                }
                if (!isActive()) {
                  params.onAbandonedSettle?.();
                  return;
                }
                syncEarliestPending();
                saveError = { questionIndex: item.questionIndex, cause };
                params.onSaveError(item.questionIndex, cause);
              }
            );
            this.inFlight = tracked;
            try {
              await tracked;
            } finally {
              if (this.inFlight === tracked) {
                this.inFlight = null;
              }
            }
            if (saveError || !isActive()) break;
          }
        } finally {
          processing = null;
        }
      })();
      processing = run;
      return run;
    };

    const drain = async () => {
      while (isActive() && (pendingQueue.length > 0 || processing)) {
        await process();
      }
    };

    const abandon = () => {
      abandoned = true;
      if (pendingQueue.length > 1) {
        pendingQueue.splice(1);
      } else if (!processing) {
        pendingQueue.length = 0;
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
