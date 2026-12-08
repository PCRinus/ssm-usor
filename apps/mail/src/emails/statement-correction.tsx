import { Layout } from './_components/layout';
import { Action, FallbackLink, Paragraph, Title } from './_components/text';

export type StatementCorrectionProps = {
  declarantName: string;
  clientName: string;
  caseUrl: string;
};

export const subject = (clientName: string) => `Date de corectat într-o declarație – ${clientName}`;

// What is wrong stays in the app: it is the declarant's personal data.
export default function StatementCorrection({
  declarantName,
  clientName,
  caseUrl,
}: StatementCorrectionProps) {
  return (
    <Layout
      preview={`${declarantName} spune că datele din declarația cerută nu sunt corecte.`}
      reason="Ai primit acest email pentru că ai cerut această declarație din SSM Ușor."
    >
      <Title>Date de corectat într-o declarație</Title>
      <Paragraph>
        {`${declarantName}, de la ${clientName}, spune că datele din declarația pe care i-ai cerut-o nu sunt corecte. Ce a scris vezi în aplicație, la declarațiile dosarului.`}
      </Paragraph>
      <Paragraph>
        Corectează datele lucrătorului. Declarația preia datele corectate cât timp nu e semnată.
      </Paragraph>
      <Action href={caseUrl}>Deschide dosarul</Action>
      <FallbackLink href={caseUrl} />
    </Layout>
  );
}

StatementCorrection.PreviewProps = {
  declarantName: 'Ioana Pătrașcu',
  clientName: 'Rapid Livrări S.R.L.',
  caseUrl: 'https://app.ssmusor.ro/clienti/00000000-0000-4000-8000-000000000000/accidente',
} satisfies StatementCorrectionProps;
