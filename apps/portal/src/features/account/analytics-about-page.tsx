import { Trans, useLingui } from '@lingui/react/macro';

import { BackHeader, Page, PageGrid } from '@/components/page';
import { Section } from '@/components/rows';
import { privacyPolicyUrl } from '@/features/participation/privacy-notice';

export function AnalyticsAboutPage() {
  const { t } = useLingui();
  return (
    <Page testId="analytics-about-page">
      <BackHeader
        to="/contul-meu"
        backLabel={t`Înapoi la Contul meu`}
        replayCopy
        title={t`Ce vedem și de ce`}
      />
      <PageGrid>
        <div className="grid gap-6 leading-relaxed lg:col-span-8">
          <p data-replay-copy>
            <Trans>
              Alegi ce poate vedea echipa SSM Ușor ca să îmbunătățească portalul. Ce vedem este
              legat de contul tău, ca să putem găsi și repara mai repede o problemă pe care o
              întâmpini. Poți opri oricând una sau pe amândouă, iar instruirile, testele și semnarea
              merg la fel.
            </Trans>
          </p>
          <Section title={t`Analiza utilizării`}>
            <p data-replay-copy>
              <Trans>
                Vedem ce pagini deschizi, ce butoane apeși și ce erori tehnice apar, ca să știm ce
                avem de îmbunătățit.
              </Trans>
            </p>
          </Section>
          <Section title={t`Înregistrarea sesiunilor`}>
            <p data-replay-copy>
              <Trans>
                Putem revedea ce s-a întâmplat pe ecranul tău, ca să aflăm unde se blochează
                oamenii. Numele, datele personale și ce scrii sunt ascunse.
              </Trans>
            </p>
            <p data-replay-copy>
              <Trans>
                Înregistrările le vede doar echipa SSM Ușor. Nu evaluăm pe nimeni după ele și nu le
                arătăm angajatorului sau prestatorului SSM.
              </Trans>
            </p>
          </Section>
          <p data-replay-copy>
            <Trans>
              Mai multe găsești în{' '}
              <a
                href={privacyPolicyUrl}
                target="_blank"
                rel="noreferrer"
                data-replay-copy
                className="font-medium text-foreground underline underline-offset-4"
              >
                politica de confidențialitate
              </a>
              .
            </Trans>
          </p>
        </div>
      </PageGrid>
    </Page>
  );
}
