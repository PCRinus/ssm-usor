import { Layout } from './_components/layout';
import { Action, FallbackLink, Paragraph, Title } from './_components/text';

export type StatementRequestProps = {
  organizationName: string;
  portalUrl: string;
};

export const subject = 'Ți se cere o declarație în portalul SSM Ușor';

// Nothing of the event or the people in it: those are shown after the sign-in.
export default function StatementRequest({ organizationName, portalUrl }: StatementRequestProps) {
  return (
    <Layout
      preview={`${organizationName} îți cere o declarație despre un eveniment de la locul de muncă.`}
      reason={`Ai primit acest email pentru că ${organizationName} cercetează un eveniment de la locul tău de muncă și ți-a cerut o declarație.`}
    >
      <Title>Ți se cere o declarație</Title>
      <Paragraph>
        {`${organizationName} cercetează un eveniment de la locul tău de muncă și îți cere o declarație despre ce știi. O scrii și o semnezi în portalul SSM Ușor.`}
      </Paragraph>
      <Paragraph>
        La semnare îți trimitem un cod de unică folosință, pe care îl introduci ca să confirmi că tu
        semnezi. Dacă preferi să scrii declarația pe hârtie, spune-i specialistului.
      </Paragraph>
      <Action href={portalUrl}>Deschide portalul</Action>
      <FallbackLink href={portalUrl} />
    </Layout>
  );
}

StatementRequest.PreviewProps = {
  organizationName: 'Siguranța Muncii Consult',
  portalUrl: 'https://portal.ssmusor.ro',
} satisfies StatementRequestProps;
