import {
  type AnalyticsPurpose,
  analyticsPurposes,
  currentAnalyticsNoticeVersion,
} from '@ssm-usor/contracts';
import { AnswerPair } from '@ssm-usor/ui/components/answer-pair';
import { Button } from '@ssm-usor/ui/components/button';
import { Notice } from '@ssm-usor/ui/components/notice';
import { useMutation } from '@tanstack/react-query';
import { useId, useState } from 'react';

import { getGetMeQueryKey, type MeResponse, setMyAnalyticsChoice } from '@/api/generated/api';
import { useApi } from '@/api/use-api';
import { PublicFrame, PublicFrameAction } from '@/app/public-frame';
import { privacyPolicyUrl } from '@/features/settings/analytics-choices-section';

export type ConsentAnswers = Record<AnalyticsPurpose, boolean | undefined>;

const questions: Record<AnalyticsPurpose, { title: string; about: string }> = {
  analytics: {
    title: 'Analiza utilizării',
    about: 'Vedem ce pagini deschizi, ce butoane apeși și ce erori tehnice apar.',
  },
  replay: {
    title: 'Înregistrarea sesiunilor',
    about:
      'Putem revedea ce s-a întâmplat pe ecranul tău, ca să aflăm unde te-ai blocat. Numele persoanelor, datele personale și ce scrii în câmpuri sunt ascunse. Firmele client, posturile și instrucțiunile se văd.',
  },
};

export function AnalyticsConsentPage({
  stored,
  onEnter,
}: {
  stored: ConsentAnswers;
  onEnter: () => void;
}) {
  const { request, queryClient, key } = useApi();
  const [answers, setAnswers] = useState(stored);
  const save = useMutation({
    mutationFn: async ({ analytics, replay }: Record<AnalyticsPurpose, boolean>) => {
      const answer = (purpose: AnalyticsPurpose, granted: boolean) =>
        setMyAnalyticsChoice(
          purpose,
          { granted, noticeVersion: currentAnalyticsNoticeVersion },
          request
        );
      await answer('analytics', analytics);
      return answer('replay', replay);
    },
    // A read started before the save would land after it and ask again.
    onSuccess: async (analyticsChoices) => {
      const queryKey = key(getGetMeQueryKey());
      await queryClient.cancelQueries({ queryKey });
      queryClient.setQueryData<MeResponse>(queryKey, (me) => me && { ...me, analyticsChoices });
      onEnter();
    },
  });
  const { analytics, replay } = answers;
  const complete = analytics !== undefined && replay !== undefined;
  const submit = () => complete && save.mutate({ analytics, replay });

  return (
    <PublicFrame
      testId="analytics-consent"
      title="Ne ajuți să îmbunătățim aplicația?"
      description="Alegi ce poate vedea echipa SSM Ușor. Aplicația merge la fel, orice răspunzi."
    >
      <div className="grid gap-5 divide-y">
        {analyticsPurposes.map((purpose) => (
          <Question
            key={purpose}
            purpose={purpose}
            value={answers[purpose]}
            disabled={save.isPending}
            onChange={(granted) => setAnswers((current) => ({ ...current, [purpose]: granted }))}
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
              : 'Răspunde la ambele întrebări ca să continui.'}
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
