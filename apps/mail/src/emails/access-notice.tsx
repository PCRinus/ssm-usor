import type { AccessNoticeEmail } from '@ssm-usor/contracts/mail';
import { printedDate } from '@ssm-usor/contracts/romanian';

import { Layout } from './_components/layout';
import { Action, FallbackLink, Paragraph, Title } from './_components/text';
import { days, inDays, ownerReason, whenIn } from './_components/wording';

export type AccessNoticeProps = AccessNoticeEmail extends infer Variant
  ? Variant extends AccessNoticeEmail
    ? Omit<Variant, 'to'>
    : never
  : never;

type TrialEndingProps = Extract<AccessNoticeProps, { kind: 'trial_ending' }>;
type ReadOnlyProps = Extract<AccessNoticeProps, { kind: 'read_only' }>;

export function subject(props: AccessNoticeProps) {
  return props.kind === 'trial_ending'
    ? `Perioada de probă SSM Ușor se încheie ${whenIn(props.daysLeft, props.endsOn)}`
    : 'Contul tău SSM Ușor este acum doar pentru citire';
}

function TrialEnding(props: TrialEndingProps) {
  const { daysLeft, endsOn, readOnlyDays, organizationName, subscriptionUrl } = props;
  const charge =
    daysLeft > 1
      ? 'Plătești pe loc, iar plata încheie perioada de probă: zilele de probă rămase nu se păstrează.'
      : 'Plătești pe loc, iar plata încheie perioada de probă.';

  return (
    <Layout
      preview={`Alege un plan ca să lucrezi mai departe. Altfel, contul rămâne ${days(readOnlyDays)} doar pentru citire.`}
      reason={ownerReason(organizationName)}
    >
      <Title>{`Perioada de probă se încheie ${inDays(daysLeft)}`}</Title>
      <Paragraph>
        {`Perioada de probă a organizației ${organizationName} se încheie pe ${printedDate(endsOn)}. Până atunci ai tot ce include Profesional.`}
      </Paragraph>
      <Paragraph>
        {`Ca să lucrezi mai departe fără întrerupere, alege un plan din pagina Abonament. ${charge}`}
      </Paragraph>
      <Paragraph>
        {`Dacă nu alegi un plan, contul rămâne ${days(readOnlyDays)} doar pentru citire: tu, colegii și clienții puteți vedea și descărca documentele existente, dar nu mai puteți face modificări. Apoi datele organizației se șterg definitiv.`}
      </Paragraph>
      <Action href={subscriptionUrl}>Alege un plan</Action>
      <FallbackLink href={subscriptionUrl} />
    </Layout>
  );
}

function ReadOnly(props: ReadOnlyProps) {
  const { ended, endedOn, deletesOn, organizationName, subscriptionUrl } = props;
  const trial = ended === 'trial';
  const deletes = printedDate(deletesOn);

  return (
    <Layout
      preview={`Poți vedea și descărca documentele până pe ${deletes}; apoi datele se șterg.`}
      reason={ownerReason(organizationName)}
    >
      <Title>Contul este acum doar pentru citire</Title>
      <Paragraph>
        {trial
          ? `Perioada de probă a organizației ${organizationName} s-a încheiat pe ${printedDate(endedOn)}, fără un plan ales.`
          : `Abonamentul organizației ${organizationName} s-a încheiat pe ${printedDate(endedOn)}.`}
      </Paragraph>
      <Paragraph>
        {`Până pe ${deletes}, tu, colegii și clienții puteți vedea și descărca documentele existente, dar nu mai puteți face modificări. După această dată, datele organizației se șterg definitiv.`}
      </Paragraph>
      <Paragraph>
        {`Ca să lucrezi mai departe, ${trial ? 'alege un plan' : 'reactivează abonamentul'} din pagina Abonament. Plătești pe loc, iar contul revine la acces complet, cu toate datele păstrate.`}
      </Paragraph>
      <Action href={subscriptionUrl}>{trial ? 'Alege un plan' : 'Reactivează abonamentul'}</Action>
      <FallbackLink href={subscriptionUrl} />
    </Layout>
  );
}

export default function AccessNotice(props: AccessNoticeProps) {
  return props.kind === 'trial_ending' ? <TrialEnding {...props} /> : <ReadOnly {...props} />;
}

AccessNotice.PreviewProps = {
  kind: 'trial_ending',
  organizationName: 'Prevenire Plus SRL',
  daysLeft: 7,
  endsOn: '2026-12-23',
  readOnlyDays: 30,
  subscriptionUrl: 'https://app.ssmusor.ro/organizatie/abonament',
} satisfies AccessNoticeProps;
