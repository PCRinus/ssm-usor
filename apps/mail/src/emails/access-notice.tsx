import type { AccessNoticeEmail } from '@ssm-usor/contracts/mail';
import { countOf, printedDate } from '@ssm-usor/contracts/romanian';

import { Layout } from './_components/layout';
import { Action, FallbackLink, Paragraph, Title } from './_components/text';

export type AccessNoticeProps = AccessNoticeEmail extends infer Variant
  ? Variant extends AccessNoticeEmail
    ? Omit<Variant, 'to'>
    : never
  : never;

type TrialEndingProps = Extract<AccessNoticeProps, { kind: 'trial_ending' }>;
type ReadOnlyProps = Extract<AccessNoticeProps, { kind: 'read_only' }>;

const days = (count: number) => countOf(count, 'zi', 'zile');

function inDays(daysLeft: number) {
  if (daysLeft === 0) return 'azi';
  if (daysLeft === 1) return 'mâine';
  return `în ${days(daysLeft)}`;
}

// The date stands beside "azi" and "mâine", which stop being true if the email is read later.
const when = ({ daysLeft, endsOn }: TrialEndingProps) =>
  `${inDays(daysLeft)}, ${daysLeft > 1 ? 'pe ' : ''}${printedDate(endsOn)}`;

export function subject(props: AccessNoticeProps) {
  return props.kind === 'trial_ending'
    ? `Perioada de probă SSM Ușor se încheie ${when(props)}`
    : 'Contul tău SSM Ușor este acum doar pentru citire';
}

const reasonFor = (organizationName: string) =>
  `Primești acest email pentru că ești adminul organizației ${organizationName} în SSM Ușor.`;

function TrialEnding(props: TrialEndingProps) {
  const { daysLeft, endsOn, readOnlyDays, organizationName, subscriptionUrl } = props;
  const charge =
    daysLeft > 1
      ? 'Plătești pe loc, iar plata încheie perioada de probă: zilele de probă rămase nu se păstrează.'
      : 'Plătești pe loc, iar plata încheie perioada de probă.';

  return (
    <Layout
      preview={`Alege un plan ca să lucrezi mai departe. Altfel, contul rămâne ${days(readOnlyDays)} doar pentru citire.`}
      reason={reasonFor(organizationName)}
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
      reason={reasonFor(organizationName)}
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
