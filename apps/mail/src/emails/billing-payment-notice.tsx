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

type PaymentFailed = Extract<BillingPaymentNoticeProps, { kind: 'payment_failed' }>;

const paidFor = ({ reason }: PaymentFailed) => (reason === 'change' ? 'modificarea' : 'reînnoirea');

const outcome = ({ nextStep }: PaymentFailed) =>
  nextStep === 'confirmation' ? 'așteaptă confirmarea ta' : 'nu a reușit';

export function subject(props: BillingPaymentNoticeProps) {
  switch (props.kind) {
    case 'payment_failed':
      return `Plata pentru ${paidFor(props)} abonamentului SSM Ușor ${outcome(props)}`;
    case 'payment_failed_reminder':
      return `Accesul complet în SSM Ușor se încheie pe ${printedDate(props.accessUntil)}`;
    case 'subscription_canceled_unpaid':
      return 'Abonamentul SSM Ușor a fost anulat după plăți nereușite';
  }
}

function nextStepParagraph({ nextStep, accessUntil }: PaymentFailed) {
  const lead =
    nextStep === 'confirmation'
      ? 'Fără confirmare, plata nu trece și nu se reîncearcă automat.'
      : nextStep === 'retry'
        ? 'Reîncercăm plata automat în zilele următoare.'
        : 'Această plată nu se mai reîncearcă automat.';

  if (!accessUntil) return lead;
  const deadline = printedDate(accessUntil);
  const ending =
    nextStep === 'confirmation'
      ? `Contul rămâne cu acces complet până pe ${deadline} (14 zile de la prima încercare de plată); dacă nu o confirmi până atunci, contul trece în modul doar pentru citire.`
      : nextStep === 'retry'
        ? `Contul rămâne cu acces complet până pe ${deadline} (14 zile de la prima plată nereușită); dacă plata nu reușește până atunci, contul trece în modul doar pentru citire.`
        : `Contul rămâne cu acces complet până pe ${deadline} (14 zile de la prima plată nereușită); dacă plata nu este achitată până atunci, contul trece în modul doar pentru citire.`;
  return `${lead} ${ending}`;
}

function whatToDo({ nextStep, reason, accessUntil }: PaymentFailed) {
  if (nextStep === 'confirmation') {
    return reason === 'change'
      ? {
          text: 'Deschide pagina Abonament și alege din nou modificarea: confirmi plata la ultimul pas.',
          button: 'Deschide pagina Abonament',
        }
      : {
          text: 'Deschide pagina Abonament și apasă „Confirmă plata”. Dacă vrei să plătești altfel, folosește „Schimbă metoda de plată”: când salvezi un card nou sau Revolut Pay, plata se reîncearcă pe loc.',
          button: 'Confirmă plata',
        };
  }
  return {
    text: accessUntil
      ? 'Cel mai repede rezolvi din pagina Abonament, cu „Schimbă metoda de plată”: când salvezi un card nou sau Revolut Pay, plata restantă se reîncearcă pe loc.'
      : 'Poți actualiza metoda de plată din pagina Abonament, cu „Schimbă metoda de plată”.',
    button: 'Actualizează metoda de plată',
  };
}

export default function BillingPaymentNotice(props: BillingPaymentNoticeProps) {
  const { organizationName, subscriptionUrl } = props;
  const reason = `Primești acest email pentru că ești adminul organizației ${organizationName} în SSM Ușor sau pentru că această adresă este setată pentru facturi.`;

  if (props.kind === 'payment_failed') {
    const amount = formatAmount(props.amountCents, props.currency);
    const waits = props.nextStep === 'confirmation';
    const todo = whatToDo(props);
    const preview = props.accessUntil
      ? `Plata de ${amount} ${outcome(props)}. Ai acces complet până pe ${printedDate(props.accessUntil)}.`
      : `Plata de ${amount} pentru ${organizationName} ${outcome(props)}. ${waits ? 'O rezolvi' : 'Actualizează metoda de plată'} din Abonament.`;

    return (
      <Layout preview={preview} reason={reason}>
        <Title>{`Plata pentru ${paidFor(props)} abonamentului ${outcome(props)}`}</Title>
        <Paragraph>
          {`Plata de ${amount} (cu TVA) pentru ${paidFor(props)} abonamentului organizației ${organizationName} ${
            waits
              ? 'nu a trecut încă: banca sau aplicația de plată cere să o confirmi.'
              : 'nu a putut fi încasată.'
          }`}
        </Paragraph>
        <Paragraph>{nextStepParagraph(props)}</Paragraph>
        <Paragraph>{todo.text}</Paragraph>
        <Action href={subscriptionUrl}>{todo.button}</Action>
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
          Ca să nu pierzi accesul complet, intră în pagina Abonament. Dacă banca sau aplicația de
          plată cere să confirmi plata, găsești acolo butonul „Confirmă plata”. Altfel, folosește
          „Schimbă metoda de plată”: imediat ce salvezi o metodă de plată validă, plata restantă se
          reîncearcă pe loc.
        </Paragraph>
        <Action href={subscriptionUrl}>Rezolvă plata</Action>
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
        {`Abonamentul organizației ${organizationName} a fost anulat automat, fiindcă plata restantă nu a fost încasată.`}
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
