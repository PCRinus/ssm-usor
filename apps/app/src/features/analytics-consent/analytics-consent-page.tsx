import { type AnalyticsPurpose, currentAnalyticsNoticeVersion } from '@ssm-usor/contracts';
import { AnswerPair } from '@ssm-usor/ui/components/answer-pair';
import { Button } from '@ssm-usor/ui/components/button';
import { Notice } from '@ssm-usor/ui/components/notice';
import { useMutation } from '@tanstack/react-query';
import { useId, useState } from 'react';

import { getGetMeQueryKey, type MeResponse, setMyAnalyticsChoice } from '@/api/generated/api';
import { useApi } from '@/api/use-api';
import { PublicFrame, PublicFrameAction } from '@/app/public-frame';
import { privacyPolicyUrl } from '@/features/settings/analytics-choices-section';

// A request that hangs would keep the person out as surely as an error would.
const saveTimeout = 15_000;

const questions: Record<AnalyticsPurpose, { title: string; about: string }> = {
  analytics: {
    title: 'Analiza utilizării',
    about: 'Vedem ce pagini deschizi, ce butoane apeși și ce erori tehnice apar.',
  },
  replay: {
    title: 'Înregistrarea sesiunilor',
    about:
      'Putem revedea ce s-a întâmplat pe ecranul tău, ca să aflăm unde te-ai blocat. Numele persoanelor și datele lor personale sunt ascunse. Datele de lucru se văd, de exemplu firmele client, posturile și instrucțiunile, cu tot textul pe care îl scrii în ele, inclusiv un nume trecut acolo.',
  },
};

export function AnalyticsConsentPage({
  purposes,
  onEnter,
}: {
  purposes: AnalyticsPurpose[];
  onEnter: () => void;
}) {
  const { request, queryClient, key } = useApi();
  const [answers, setAnswers] = useState<Partial<Record<AnalyticsPurpose, boolean>>>({});
  const [saved, setSaved] = useState<AnalyticsPurpose[]>([]);
  const save = useMutation({
    // Offline, a mutation waits for the network by default, and would keep the person out.
    networkMode: 'always',
    // Both at once: a second request sent after an account switch would carry the other account.
    mutationFn: async (given: [AnalyticsPurpose, boolean][]) => {
      const results = await Promise.allSettled(
        given.map(async ([purpose, granted]) => {
          const signal = AbortSignal.timeout(saveTimeout);
          const choices = await Promise.race([
            setMyAnalyticsChoice(
              purpose,
              { granted, noticeVersion: currentAnalyticsNoticeVersion },
              { ...request, signal }
            ),
            // The request reads the session first, which may wait for longer than the signal.
            new Promise<never>((_, reject) =>
              signal.addEventListener('abort', () => reject(signal.reason))
            ),
          ]);
          return { purpose, choices };
        })
      );
      const answered = results.flatMap((result) =>
        result.status === 'fulfilled' ? [result.value] : []
      );
      if (answered[0]) {
        // The replies, not the cache, which may hold a grant withdrawn since. Either reply may
        // predate the other request's save, so each is believed about its own purpose.
        const analyticsChoices = { ...answered[0].choices };
        for (const { purpose, choices } of answered) analyticsChoices[purpose] = choices[purpose];
        const queryKey = key(getGetMeQueryKey());
        // A read started before the save would land after it and bring the unanswered choices back.
        await queryClient.cancelQueries({ queryKey });
        queryClient.setQueryData<MeResponse>(queryKey, (me) => me && { ...me, analyticsChoices });
        setSaved((current) => [...current, ...answered.map(({ purpose }) => purpose)]);
      }
      const failure = results.find((result) => result.status === 'rejected');
      if (failure) throw failure.reason;
    },
    onSuccess: onEnter,
  });
  const complete = purposes.every((purpose) => answers[purpose] !== undefined);
  const submit = () =>
    save.mutate(
      purposes.flatMap((purpose): [AnalyticsPurpose, boolean][] => {
        const granted = answers[purpose];
        return granted === undefined || saved.includes(purpose) ? [] : [[purpose, granted]];
      })
    );

  return (
    <PublicFrame
      testId="analytics-consent"
      title="Ne ajuți să îmbunătățim aplicația?"
      description="Alegi ce poate vedea echipa SSM Ușor. Aplicația merge la fel, orice răspunzi."
    >
      <div className="grid gap-5 divide-y">
        {purposes.map((purpose) => (
          <Question
            key={purpose}
            purpose={purpose}
            value={answers[purpose]}
            // Entering after a failure saves nothing, so an answer that is already saved must not
            // be changed here, and one that is not has to be sent again.
            disabled={save.isPending || saved.includes(purpose)}
            onChange={(granted) => {
              if (save.isError) save.reset();
              setAnswers((current) => ({ ...current, [purpose]: granted }));
            }}
          />
        ))}
      </div>
      <p className="text-[0.8125rem] leading-5 text-muted-foreground">
        Ce vedem este legat de contul tău și nu ajunge la organizația ta sau la clienți. Te poți
        răzgândi oricând în Setări.{' '}
        <a
          href={privacyPolicyUrl}
          target="_blank"
          rel="noreferrer"
          className="text-foreground underline underline-offset-4"
        >
          Politica de confidențialitate
        </a>
      </p>
      {save.isError && (
        <Notice
          variant="destructive"
          data-testid="analytics-consent-error"
          action={
            <Button variant="outline" onClick={submit}>
              Încearcă din nou
            </Button>
          }
        >
          Nu am putut salva răspunsurile. Verifică conexiunea la internet și încearcă din nou.
        </Notice>
      )}
      <div className="grid gap-2.5">
        <PublicFrameAction
          data-testid="analytics-consent-enter"
          disabled={!complete || save.isPending}
          onClick={save.isError ? onEnter : submit}
        >
          {save.isPending ? 'Se salvează…' : 'Intră în aplicație'}
        </PublicFrameAction>
        {(!complete || save.isError) && (
          <p className="text-center text-[0.8125rem] leading-5 text-muted-foreground">
            {save.isError
              ? 'Poți intra și acum. Te întrebăm din nou data viitoare.'
              : purposes.length > 1
                ? 'Răspunde la ambele întrebări ca să continui.'
                : 'Răspunde la întrebare ca să continui.'}
          </p>
        )}
      </div>
    </PublicFrame>
  );
}

function Question({
  purpose,
  value,
  disabled,
  onChange,
}: {
  purpose: AnalyticsPurpose;
  value: boolean | undefined;
  disabled: boolean;
  onChange: (granted: boolean) => void;
}) {
  const id = useId();
  const { title, about } = questions[purpose];
  return (
    <div className="grid gap-3 not-last:pb-5">
      <div className="grid gap-1">
        <h2 id={`${id}-title`} className="text-[0.9375rem] font-semibold">
          {title}
        </h2>
        <p id={`${id}-about`} className="text-sm leading-relaxed text-muted-foreground">
          {about}
        </p>
      </div>
      <AnswerPair
        testId={`analytics-consent-${purpose}`}
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-about`}
        no="Nu permit"
        yes="Permit"
        value={value}
        disabled={disabled}
        onChange={onChange}
      />
    </div>
  );
}
