import { Layout } from './_components/layout';
import { Action, FallbackLink, Paragraph, Title } from './_components/text';

export type TwoFactorResetProps = {
  reason: 'recovery_code' | 'admin_reset';
  securityUrl: string;
};

export const subject = 'Autentificarea în doi pași a contului tău SSM Ușor a fost resetată';

export default function TwoFactorReset({ reason, securityUrl }: TwoFactorResetProps) {
  const byRecovery = reason === 'recovery_code';
  return (
    <Layout
      preview={
        byRecovery
          ? 'Autentificarea în doi pași a fost oprită cu un cod de recuperare.'
          : 'Echipa SSM Ușor a resetat autentificarea în doi pași pentru contul tău.'
      }
      reason="Ai primit acest email pentru că autentificarea în doi pași a contului SSM Ușor cu această adresă a fost resetată. Îl trimitem la fiecare resetare, ca titularul contului să afle imediat."
    >
      <Title>Autentificarea în doi pași a fost resetată</Title>
      <Paragraph>
        {byRecovery
          ? 'Autentificarea în doi pași a contului tău SSM Ușor a fost oprită cu unul dintre codurile tale de recuperare. Dacă tu ai făcut asta, intră în Setări, la Securitate, și configurează o aplicație nouă.'
          : 'Echipa SSM Ușor a resetat autentificarea în doi pași pentru contul tău, la cererea ta. Acum te poți autentifica din nou și poți configura o aplicație nouă în Setări, la Securitate.'}
      </Paragraph>
      <Paragraph>
        Dacă nu ai cerut tu asta, schimbă-ți parola imediat și scrie-ne la contact@ssmusor.ro.
      </Paragraph>
      <Action href={securityUrl}>Deschide setările de securitate</Action>
      <FallbackLink href={securityUrl} />
    </Layout>
  );
}

TwoFactorReset.PreviewProps = {
  reason: 'recovery_code',
  securityUrl: 'https://app.ssmusor.ro/dashboard?setari=securitate',
} satisfies TwoFactorResetProps;
