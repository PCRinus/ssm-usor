import { Trans, useLingui } from '@lingui/react/macro';
import { useFileLink } from '@ssm-usor/api-http/file-link';
import {
  testErrorReasons,
  testPassScore,
  testSittingSize,
  type TrainingDomain,
} from '@ssm-usor/contracts';
import { Button } from '@ssm-usor/ui/components/button';
import { Notice } from '@ssm-usor/ui/components/notice';
import { cn } from '@ssm-usor/ui/lib/utils';
import { FileText, LoaderCircle } from 'lucide-react';

import { getPortalMaterialLink, type TestStudyCard } from '@/api/generated/api';
import { apiErrorReason } from '@/api/http';
import { FileLinkButton } from '@/components/file-link-button';
import { cardClass, SectionLabel } from '@/components/page';
import { romanianDayOf, useFormatDate } from '@/lib/format';
import { useApiRequest } from '@/lib/request';

const passScore = testPassScore(testSittingSize);

export function StudyCard({
  participantId,
  domain,
  card,
  awaiting,
  inProgress,
  starting,
  startFailure,
  onStart,
}: {
  participantId: string;
  domain: TrainingDomain;
  card: TestStudyCard;
  awaiting: boolean;
  inProgress: boolean;
  starting: boolean;
  startFailure: string | null;
  onStart: () => void;
}) {
  const { t } = useLingui();
  return (
    <div className="grid gap-6">
      <section aria-labelledby="study-card-title" className="grid gap-2.5">
        <SectionLabel replayCopy id="study-card-title">{t`Ce trebuie să știi`}</SectionLabel>
        {card.explanations.length > 0 ? (
          <ul
            data-testid="study-card-explanations"
            className={cn(cardClass, 'divide-y overflow-hidden')}
          >
            {card.explanations.map((explanation, index) => (
              <li
                key={index}
                className="px-4 py-3 text-[0.9375rem] leading-relaxed sm:px-5"
                data-testid="study-card-explanation"
              >
                {explanation}
              </li>
            ))}
          </ul>
        ) : (
          <p data-replay-copy className="text-[0.9375rem] leading-relaxed text-foreground/80">
            <Trans>Testul nu are explicații pe scurt.</Trans>
          </p>
        )}
      </section>
      <MaterialRow participantId={participantId} domain={domain} material={card.material} />
      {awaiting ? (
        <div className="grid gap-3">
          <p data-replay-copy className="text-sm leading-relaxed text-muted-foreground">
            {t`Zece întrebări, fără limită de timp. Promovezi cu cel puțin ${passScore} răspunsuri corecte și poți relua testul oricând.`}
          </p>
          {startFailure && (
            <Notice variant="destructive" data-testid="test-start-error">
              <span data-replay-copy>{startFailure}</span>
            </Notice>
          )}
          <Button
            data-replay-copy
            data-testid="test-start"
            className="h-12 w-full text-base sm:w-fit sm:px-8"
            disabled={starting}
            onClick={onStart}
          >
            {starting && <LoaderCircle aria-hidden="true" className="animate-spin" />}
            {inProgress ? t`Continuă testul` : t`Începe testul`}
          </Button>
        </div>
      ) : (
        <Notice variant="info" data-testid="test-not-awaiting">
          <span data-replay-copy>
            <Trans>Testul nu te așteaptă acum. Când va fi de susținut, apare pe Acasă.</Trans>
          </span>
        </Notice>
      )}
    </div>
  );
}

function MaterialRow({
  participantId,
  domain,
  material,
}: {
  participantId: string;
  domain: TrainingDomain;
  material: TestStudyCard['material'];
}) {
  const { t } = useLingui();
  const apiRequest = useApiRequest();
  const formatDate = useFormatDate();
  const link = useFileLink({
    queryKey: ['test-material-link', participantId, domain, material?.revisionId],
    load: (signal) => getPortalMaterialLink(participantId, domain, { ...apiRequest, signal }),
    enabled: material !== null,
    apiRequest,
    disposition: 'inline',
  });

  if (!material || apiErrorReason(link.error) === testErrorReasons.materialNotIssued) {
    return (
      <p
        data-replay-copy
        data-testid="test-material-missing"
        className="text-sm leading-relaxed text-foreground/80"
      >
        {domain === 'ssm'
          ? t`Materialul de instruire nu este emis încă; îl găsești aici după ce îl emite specialistul.`
          : t`Instrucțiunile proprii SU nu sunt emise încă; le găsești aici după ce le emite specialistul.`}
      </p>
    );
  }

  const issuedOn = formatDate(romanianDayOf(material.issuedAt), 'short');
  return (
    <section
      aria-labelledby="test-material-title"
      data-testid="test-material"
      className={cn(cardClass, 'grid gap-3 px-4 py-3.5 sm:px-5')}
    >
      <div className="flex items-start gap-3">
        <FileText aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
        <div className="grid gap-0.5">
          <h2 id="test-material-title" className="text-[0.9375rem] font-semibold">
            {material.title}
          </h2>
          <p className="text-sm text-muted-foreground">
            {t`Materialul complet, emis pe ${issuedOn}.`}
          </p>
        </div>
      </div>
      <FileLinkButton
        variant="outline"
        data-replay-copy
        data-testid="test-material-open"
        className="h-11 w-full sm:w-fit"
        link={link}
      >
        <Trans>Deschide PDF</Trans>
      </FileLinkButton>
    </section>
  );
}
