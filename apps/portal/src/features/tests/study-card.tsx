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
import { FileText, LoaderCircle } from 'lucide-react';

import { getPortalMaterialLink, type TestStudyCard } from '@/api/generated/api';
import { apiErrorReason } from '@/api/http';
import { DocumentRow } from '@/components/document-opening';
import { Rows } from '@/components/rows';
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
    <>
      {card.explanations.length > 0 ? (
        <Rows testId="study-card-explanations">
          {card.explanations.map((explanation, index) => (
            <li
              key={index}
              className="px-4 py-3.5 leading-normal wrap-anywhere"
              data-testid="study-card-explanation"
            >
              {explanation}
            </li>
          ))}
        </Rows>
      ) : (
        <p data-replay-copy>
          <Trans>Testul nu are explicații pe scurt.</Trans>
        </p>
      )}
      <MaterialRow participantId={participantId} domain={domain} material={card.material} />
      {awaiting ? (
        <>
          <p data-replay-copy className="text-[0.9375rem] text-muted-foreground">
            {t`Zece întrebări. Promovezi cu cel puțin ${passScore} răspunsuri corecte și poți relua oricând.`}
          </p>
          {startFailure && (
            <Notice variant="destructive" data-testid="test-start-error">
              <span data-replay-copy>{startFailure}</span>
            </Notice>
          )}
          <Button
            data-replay-copy
            data-testid="test-start"
            className="h-12 text-base"
            disabled={starting}
            onClick={onStart}
          >
            {starting && <LoaderCircle aria-hidden="true" className="animate-spin" />}
            {inProgress ? t`Continuă testul` : t`Începe testul`}
          </Button>
        </>
      ) : (
        <Notice variant="info" data-testid="test-not-awaiting">
          <span data-replay-copy>
            <Trans>Nu ai de susținut testul acum. Când va fi nevoie, apare pe Acasă.</Trans>
          </span>
        </Notice>
      )}
    </>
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
  const link = useFileLink({
    queryKey: ['test-material-link', participantId, domain, material?.revisionId],
    load: (signal) => getPortalMaterialLink(participantId, domain, { ...apiRequest, signal }),
    enabled: material !== null,
    apiRequest,
    disposition: 'inline',
  });

  if (!material || apiErrorReason(link.error) === testErrorReasons.materialNotIssued) {
    return (
      <p data-replay-copy data-testid="test-material-missing">
        {domain === 'ssm'
          ? t`Materialul de instruire nu este emis încă; îl găsești aici după ce îl emite specialistul.`
          : t`Instrucțiunile proprii SU nu sunt emise încă; le găsești aici după ce le emite specialistul.`}
      </p>
    );
  }

  return (
    <Rows>
      <DocumentRow
        opening={{ kind: 'link', link }}
        icon={FileText}
        title={material.title}
        description={t`Materialul complet, PDF`}
        testId="test-material-open"
      />
    </Rows>
  );
}
