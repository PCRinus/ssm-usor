import type { BillingPaymentNoticeEmail } from '@ssm-usor/contracts/mail';
import { printedDate } from '@ssm-usor/contracts/romanian';

import { Layout } from './_components/layout';
import { Action, FallbackLink, Paragraph, Title } from './_components/text';
import { euro } from './sms-usage-notice';

export type BillingPaymentNoticeProps = BillingPaymentNoticeEmail extends infer Variant
  ? Variant extends BillingPaymentNoticeEmail
    ? Omit<Variant, 'to'>
    : never
  : never;

function formatAmount(cents: number, currency: string) {
  if (currency.toLowerCase() === 'eur') return euro(cents);
  const amount = new Intl.NumberFormat('ro-RO', {
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(cents / 100);
  return `${amount} ${currency.toUpperCase()}`;
}

function addDays(isoDate: string, days: number) {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function subject(props: BillingPaymentNoticeProps) {
  switch (props.kind) {
    case 'payment_failed':
      return props.reason === 'change'
        ? 'Plata pentru modificarea abonamentului SSM Ușor nu a reușit'
        : 'Plata pentru reînnoirea abonamentului SSM Ușor nu a reușit';
    case 'payment_failed_reminder':
      return `Accesul complet în SSM Ușor se încheie pe ${printedDate(props.accessUntil)}`;
    case 'subscription_canceled_unpaid':
      return 'Abonamentul SSM Ușor a fost anulat după plăți nereușite';
  }
}

function nextStepParagraph(
  nextStep: 'retry' | 'confirmation' | 'none',
  accessUntil: string | null
) {
  const lead =
    nextStep === 'confirmation'
      ? 'Banca sau aplicația de plată cere confirmarea ta, iar această plată nu se reîncearcă automat.'
      : nextStep === 'retry'
        ? 'Reîncercăm plata automat în zilele următoare.'
        : 'Această plată nu se mai reîncearcă automat.';

  if (!accessUntil) return lead;
  const deadline = printedDate(accessUntil);
  const ending =
    nextStep === 'retry'
      ? `Contul rămâne cu acces complet până pe ${deadline} (14 zile de la prima plată nereușită); dacă plata nu reușește până atunci, contul trece în modul doar pentru citire.`
      : `Contul rămâne cu acces complet până pe ${deadline} (14 zile de la prima plată nereușită); dacă plata nu este achitată până atunci, contul trece în modul doar pentru citire.`;
  return `${lead} ${ending}`;
}

export default function BillingPaymentNotice(props: BillingPaymentNoticeProps) {
  const { organizationName, subscriptionUrl } = props;
  const reason = `Primești acest email pentru că ești adminul organizației ${organizationName} în SSM Ușor sau pentru că această adresă este setată pentru facturi.`;

  if (props.kind === 'payment_failed') {
    const amount = formatAmount(props.amountCents, props.currency);
    const what =
      props.reason === 'change' ? 'modificarea abonamentului' : 'reînnoirea abonamentului';
    const preview = props.accessUntil
      ? `Plata de ${amount} nu a reușit. Ai acces complet până pe ${printedDate(props.accessUntil)}.`
      : `Plata de ${amount} pentru ${organizationName} nu a reușit. Actualizează metoda de plată din Abonament.`;

    return (
      <Layout preview={preview} reason={reason}>
        <Title>
          {props.reason === 'change'
            ? 'Plata pentru modificarea abonamentului nu a reușit'
            : 'Plata pentru reînnoirea abonamentului nu a reușit'}
        </Title>
        <Paragraph>
          {`Plata de ${amount} (cu TVA) pentru ${what} organizației ${organizationName} nu a putut fi încasată.`}
        </Paragraph>
        <Paragraph>{nextStepParagraph(props.nextStep, props.accessUntil)}</Paragraph>
        <Paragraph>
          {props.accessUntil
            ? 'Cel mai repede rezolvi din pagina Abonament, cu „Schimbă metoda de plată”: când salvezi un card nou sau Revolut Pay, plata restantă se reîncearcă pe loc.'
            : 'Poți actualiza metoda de plată din pagina Abonament, cu „Schimbă metoda de plată”.'}
        </Paragraph>
        <Action href={subscriptionUrl}>Actualizează metoda de plată</Action>
        <FallbackLink href={subscriptionUrl} />
      </Layout>
    );
  }

  if (props.kind === 'payment_failed_reminder') {
    const deadline = printedDate(props.accessUntil);
    return (
      <Layout
        preview={`Plata abonamentului ${organizationName} este încă restantă. Pe ${deadline} contul devine doar pentru citire.`}
        reason={reason}
      >
        <Title>{`Accesul complet se încheie pe ${deadline}`}</Title>
        <Paragraph>
          {`Plata pentru abonamentul organizației ${organizationName} este în continuare restantă. Ai acces complet până pe ${deadline}, după care contul trece în modul doar pentru citire.`}
        </Paragraph>
        <Paragraph>
          În modul doar pentru citire, tu, colegii și clienții puteți vedea și descărca documentele
          existente, dar nu se mai pot face modificări și nu se mai trimit SMS-uri.
        </Paragraph>
        <Paragraph>
          Ca să nu pierzi accesul complet, intră în pagina Abonament și folosește „Schimbă metoda de
          plată”: imediat ce salvezi o metodă de plată validă, plata restantă se reîncearcă pe loc.
        </Paragraph>
        <Action href={subscriptionUrl}>Actualizează metoda de plată</Action>
        <FallbackLink href={subscriptionUrl} />
      </Layout>
    );
  }

  const readOnlyPeriod = props.accessUntil
    ? `După încheierea accesului complet (${printedDate(props.accessUntil)}), contul rămâne în modul doar pentru citire timp de 30 de zile (până pe ${printedDate(addDays(props.accessUntil, 30))}), perioadă în care tu, colegii și clienții puteți vedea și descărca documentele existente, fără a face modificări. După cele 30 de zile, datele organizației sunt șterse definitiv.`
    : 'Contul trece în modul doar pentru citire timp de 30 de zile, perioadă în care tu, colegii și clienții puteți vedea și descărca documentele existente, fără a face modificări. După cele 30 de zile, datele organizației sunt șterse definitiv.';

  return (
    <Layout
      preview={`Abonamentul ${organizationName} a fost anulat. Contul rămâne doar pentru citire timp de 30 de zile.`}
      reason={reason}
    >
      <Title>Abonamentul a fost anulat după plăți nereușite</Title>
      <Paragraph>
        {`Abonamentul organizației ${organizationName} a fost anulat automat după ce reîncercările de plată nu au reușit.`}
      </Paragraph>
      <Paragraph>{readOnlyPeriod}</Paragraph>
      <Paragraph>
        Poți reveni oricând la acces complet în cele 30 de zile, cu toate datele păstrate: intră în
        pagina Abonament și alege din nou un plan.
      </Paragraph>
      <Action href={subscriptionUrl}>Reactivează abonamentul</Action>
      <FallbackLink href={subscriptionUrl} />
    </Layout>
  );
}

BillingPaymentNotice.PreviewProps = {
  kind: 'payment_failed',
  organizationName: 'Prevenire Plus SRL',
  reason: 'renewal',
  amountCents: 18029,
  currency: 'eur',
  accessUntil: '2026-12-25',
  nextStep: 'retry',
  subscriptionUrl: 'https://app.ssmusor.ro/organizatie/abonament',
} satisfies BillingPaymentNoticeProps;
