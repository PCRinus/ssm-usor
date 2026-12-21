import { type QueryKey, useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';

// A request that hangs would keep the person out as surely as an error would.
const saveTimeout = 15_000;

type Choices<Purpose extends string> = Record<Purpose, unknown>;

// The answers of the screen that asks for consent on the way in, in the app and in the portal
// (ADR 056). `queryKey` names the account read that carries the choices.
export function useAnalyticsAnswers<Purpose extends string, Saved extends Choices<Purpose>>({
  purposes,
  queryKey,
  save,
  onSaved,
}: {
  purposes: readonly Purpose[];
  queryKey: QueryKey;
  save: (purpose: Purpose, granted: boolean, signal: AbortSignal) => Promise<Saved>;
  onSaved: () => void;
}) {
  const queryClient = useQueryClient();
  const [answers, setAnswers] = useState<Partial<Record<Purpose, boolean>>>({});
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const mutation = useMutation({
    // Offline, a mutation waits for the network by default, and would keep the person out.
    networkMode: 'always',
    // Both at once: a second request sent after an account switch would carry the other account.
    mutationFn: async (given: [Purpose, boolean][]) => {
      const signal = AbortSignal.timeout(saveTimeout);
      // A request reads the session first, which may wait for longer than the signal.
      const late = new Promise<never>((_, reject) =>
        signal.addEventListener('abort', () => reject(signal.reason))
      );
      let answered = false;
      const results = await Promise.allSettled(
        given.map(async ([purpose, granted]) => {
          const choices = await Promise.race([save(purpose, granted, signal), late]);
          // Only a sign-out or an account switch takes the screen away while it saves, and the
          // account read in the cache is then someone else's.
          if (!mounted.current) return;
          // Written as it arrives: held back for the other reply, it could undo a withdrawal read
          // meanwhile. The first replaces the cache, which may hold a grant withdrawn since. The
          // second may predate the first request's save, so it is believed about its own purpose.
          const first = !answered;
          answered = true;
          // A read started before the save would land after it and bring the unanswered choices back.
          await queryClient.cancelQueries({ queryKey });
          queryClient.setQueryData<{ analyticsChoices: Saved | null }>(
            queryKey,
            (me) =>
              me && {
                ...me,
                analyticsChoices:
                  first || !me.analyticsChoices
                    ? choices
                    : { ...me.analyticsChoices, [purpose]: choices[purpose] },
              }
          );
        })
      );
      const failure = results.find((result) => result.status === 'rejected');
      if (failure) throw failure.reason;
    },
    onSuccess: onSaved,
  });

  return {
    answers,
    complete: purposes.every((purpose) => answers[purpose] !== undefined),
    saving: mutation.isPending,
    failed: mutation.isError,
    // Once sent, an answer may be stored even when its reply is lost. Entering then saves nothing,
    // so it must not be changed on the screen to something the server does not hold.
    locked: mutation.isPending || mutation.isError,
    answer(purpose: Purpose, granted: boolean) {
      setAnswers((current) => ({ ...current, [purpose]: granted }));
    },
    submit() {
      mutation.mutate(
        purposes.flatMap((purpose): [Purpose, boolean][] => {
          const granted = answers[purpose];
          return granted === undefined ? [] : [[purpose, granted]];
        })
      );
    },
  };
}
