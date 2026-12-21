import { type AnalyticsPurpose, currentAnalyticsNoticeVersion } from '@ssm-usor/contracts';
import { useAnalyticsAnswers } from '@ssm-usor/spa-runtime/analytics-answers';
import { Button } from '@ssm-usor/ui/components/button';
import { ConsentQuestion } from '@ssm-usor/ui/components/consent-question';
import { Notice } from '@ssm-usor/ui/components/notice';

import { getGetMeQueryKey, setMyAnalyticsChoice } from '@/api/generated/api';
import { useApi } from '@/api/use-api';
import { PublicFrame, PublicFrameAction } from '@/app/public-frame';
import { privacyPolicyUrl } from '@/features/settings/analytics-choices-section';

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
  const { request, key } = useApi();
  const consent = useAnalyticsAnswers({
    purposes,
    queryKey: key(getGetMeQueryKey()),
    save: (purpose, granted, signal) =>
      setMyAnalyticsChoice(
        purpose,
        { granted, noticeVersion: currentAnalyticsNoticeVersion },
        { ...request, signal }
      ),
    onSaved: onEnter,
  });

  return (
    <PublicFrame
      testId="analytics-consent"
      title="Ne ajuți să îmbunătățim aplicația?"
      description="Alegi ce poate vedea echipa SSM Ușor. Aplicația merge la fel, orice răspunzi."
    >
      <div className="grid gap-5 divide-y">
        {purposes.map((purpose) => (
          <ConsentQuestion
            key={purpose}
            {...questions[purpose]}
            testId={`analytics-consent-${purpose}`}
            no="Nu permit"
            yes="Permit"
            value={consent.answers[purpose]}
            disabled={consent.locked}
            onChange={(granted) => consent.answer(purpose, granted)}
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
      {consent.failed && (
        <Notice
          variant="destructive"
          data-testid="analytics-consent-error"
          action={
            <Button variant="outline" onClick={consent.submit}>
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
          disabled={!consent.complete || consent.saving}
          onClick={consent.failed ? onEnter : consent.submit}
        >
          {consent.saving ? 'Se salvează…' : 'Intră în aplicație'}
        </PublicFrameAction>
        {(!consent.complete || consent.failed) && (
          <p className="text-center text-[0.8125rem] leading-5 text-muted-foreground">
            {consent.failed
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
