import type { CardExpiringEmail } from '@ssm-usor/contracts/mail';
import { printedDate } from '@ssm-usor/contracts/romanian';

import { Layout } from './_components/layout';
import { Action, FallbackLink, Paragraph, Title } from './_components/text';
import { inDays, ownerReason, whenIn } from './_components/wording';

export type CardExpiringProps = Omit<CardExpiringEmail, 'to'>;

export const subject = ({ daysLeft, expiresOn }: CardExpiringProps) =>
  `Cardul pentru abonamentul SSM Ușor expiră ${whenIn(daysLeft, expiresOn)}`;

function renewal({ expiresOn, renewsOn }: CardExpiringProps) {
  const renews = `Abonamentul se reînnoiește pe ${printedDate(renewsOn)}`;
  return renewsOn > expiresOn
    ? `${renews}, după ce expiră cardul, iar banca poate refuza plata.`
    : `${renews}, când cardul este încă valabil. Plățile de după ${printedDate(expiresOn)} pot fi refuzate de bancă.`;
}

export default function CardExpiring(props: CardExpiringProps) {
  const { organizationName, cardBrand, last4, daysLeft, expiresOn, subscriptionUrl } = props;
  const card = `cardul ${cardBrand ? `${cardBrand} ` : ''}care se termină în ${last4}`;

  return (
    <Layout
      preview="Schimbă cardul din pagina Abonament, ca plățile următoare să nu fie refuzate."
      reason={ownerReason(organizationName)}
    >
      <Title>{`Cardul abonamentului expiră ${inDays(daysLeft)}`}</Title>
      <Paragraph>
        {`Abonamentul organizației ${organizationName} se plătește cu ${card}. Cardul este valabil până pe ${printedDate(expiresOn)}, inclusiv.`}
      </Paragraph>
      <Paragraph>{renewal(props)}</Paragraph>
      <Paragraph>
        Schimbă cardul din pagina Abonament, cu „Schimbă metoda de plată”. Dacă banca ți-a trimis
        deja un card nou, salvează-l acolo, chiar dacă are același număr.
      </Paragraph>
      <Action href={subscriptionUrl}>Schimbă cardul</Action>
      <FallbackLink href={subscriptionUrl} />
    </Layout>
  );
}

CardExpiring.PreviewProps = {
  organizationName: 'Prevenire Plus SRL',
  cardBrand: 'Visa',
  last4: '4242',
  daysLeft: 30,
  expiresOn: '2027-01-31',
  renewsOn: '2027-02-14',
  subscriptionUrl: 'https://app.ssmusor.ro/organizatie/abonament',
} satisfies CardExpiringProps;
