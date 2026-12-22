import { Trans, useLingui } from '@lingui/react/macro';
import {
  type AnalyticsPurpose,
  currentAnalyticsNoticeVersion,
} from '@ssm-usor/contracts/analytics-notice';
import { useAnalyticsAnswers } from '@ssm-usor/spa-runtime/analytics-answers';
import { Button } from '@ssm-usor/ui/components/button';
import { ConsentQuestion } from '@ssm-usor/ui/components/consent-question';
import { Notice } from '@ssm-usor/ui/components/notice';

import { getGetPortalMeQueryKey, setPortalAnalyticsChoice } from '@/api/generated/api';
import { PublicFrame } from '@/app/public-frame';
import { ParticipantLanguagePicker } from '@/features/language/language-picker';
import type { Participation } from '@/features/participation/participation-context';
import { privacyPolicyUrl } from '@/features/participation/privacy-notice';
import { useApiRequest } from '@/lib/request';

export function AnalyticsConsentPage({
  participation,
  purposes,
  onEnter,
}: {
  participation: Participation;
  purposes: AnalyticsPurpose[];
  onEnter: () => void;
}) {
  const { t } = useLingui();
  const request = useApiRequest();
  const consent = useAnalyticsAnswers({
    purposes,
    queryKey: getGetPortalMeQueryKey(),
    save: (purpose, granted, signal) =>
      setPortalAnalyticsChoice(
        purpose,
        { granted, noticeVersion: currentAnalyticsNoticeVersion },
        { ...request, signal }
      ),
    onSaved: onEnter,
  });
  const questions: Record<AnalyticsPurpose, { title: string; about: string }> = {
    analytics: {
      title: t`Analiza utilizării`,
      about: t`Vedem ce pagini deschizi, ce butoane apeși și ce erori tehnice apar.`,
    },
    replay: {
      title: t`Înregistrarea sesiunilor`,
      about: t`Putem revedea ce s-a întâmplat pe ecranul tău, ca să aflăm unde te-ai blocat. Numele, datele personale și ce scrii sunt ascunse.`,
    },
  };

  return (
    <PublicFrame
      testId="analytics-consent"
      width="questions"
      languagePicker={<ParticipantLanguagePicker participation={participation} />}
      title={t`Ne ajuți să îmbunătățim portalul?`}
      description={t`Instruirile, testele și semnarea merg la fel, orice răspunzi.`}
    >
      <div className="grid gap-5 divide-y">
        {purposes.map((purpose) => (
          <ConsentQuestion
            key={purpose}
            {...questions[purpose]}
            testId={`analytics-consent-${purpose}`}
            no={t`Nu permit`}
            yes={t`Permit`}
            value={consent.answers[purpose]}
            disabled={consent.locked}
            onChange={(granted) => consent.answer(purpose, granted)}
          />
        ))}
      </div>
      <p className="text-[0.8125rem] leading-5 text-muted-foreground">
        <Trans>
          Ce vedem este legat de contul tău și nu ajunge la angajator sau la prestatorul SSM. Te
          poți răzgândi oricând în Contul meu.
        </Trans>{' '}
        <a
          href={privacyPolicyUrl}
          target="_blank"
          rel="noreferrer"
          className="text-foreground underline underline-offset-4"
        >
          <Trans>Politica de confidențialitate</Trans>
        </a>
      </p>
      {consent.failed && (
        <Notice
          variant="destructive"
          data-testid="analytics-consent-error"
          action={
            <Button variant="outline" className="h-11" onClick={consent.submit}>
              <Trans>Încearcă din nou</Trans>
            </Button>
          }
        >
          <Trans>
            Nu am putut salva răspunsurile. Verifică conexiunea la internet și încearcă din nou.
          </Trans>
        </Notice>
      )}
      <div className="grid gap-2.5">
        <Button
          data-testid="analytics-consent-enter"
          className="h-12 w-full text-base"
          disabled={!consent.complete || consent.saving}
          onClick={consent.failed ? onEnter : consent.submit}
        >
          {consent.saving
            ? t`Se salvează…`
            : t({ context: 'after the analytics questions', message: 'Intră în portal' })}
        </Button>
        {(!consent.complete || consent.failed) && (
          <p className="text-center text-[0.8125rem] leading-5 text-muted-foreground">
            {consent.failed
              ? t`Poți intra și acum. Te întrebăm din nou data viitoare.`
              : purposes.length > 1
                ? t`Răspunde la ambele întrebări ca să continui.`
                : t`Răspunde la întrebare ca să continui.`}
          </p>
        )}
      </div>
    </PublicFrame>
  );
}
