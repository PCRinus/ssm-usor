import type { CSSProperties, ReactNode } from 'react';
import { Body, Container, Head, Hr, Html, Img, Link, Preview, Section, Text } from 'react-email';

import { color, darkColor, font, site } from '../../theme';

type LayoutProps = {
  preview: string;
  children: ReactNode;
  /** Why the recipient got this email; shown in the footer. */
  reason: string;
};

// Gmail mobile strips prefers-color-scheme, so the forest-green header keeps the light logo
// legible under forced inversion; clients that do support dark mode get the full dark palette.
const darkModeStyles = `
  :root {
    color-scheme: light dark;
    supported-color-schemes: light dark;
  }
  @media (prefers-color-scheme: dark) {
    body, .email-body, .email-body > table > tbody > tr > td { background-color: ${darkColor.canvas} !important; color: ${darkColor.text} !important; }
    .email-card { background-color: ${darkColor.card} !important; border-color: ${darkColor.border} !important; }
    .email-header { background-color: ${color.forest} !important; border-bottom: 1px solid ${darkColor.border} !important; }
    .email-text { color: ${darkColor.text} !important; }
    .email-muted, .email-muted a { color: ${darkColor.muted} !important; }
    .email-rule { border-top-color: ${darkColor.border} !important; }
    .email-action { background-color: ${color.lime} !important; border-color: ${color.lime} !important; color: ${color.forest} !important; }
    .email-action span { color: ${color.forest} !important; }
    .email-code { background-color: ${darkColor.recessed} !important; border-color: ${darkColor.border} !important; color: ${darkColor.text} !important; }
    .email-figure-total { border-top-color: ${darkColor.border} !important; color: ${darkColor.text} !important; }
  }
  [data-ogsb] .email-body, [data-ogsb] .email-body > table > tbody > tr > td { background-color: ${darkColor.canvas} !important; color: ${darkColor.text} !important; }
  [data-ogsb] .email-card { background-color: ${darkColor.card} !important; border-color: ${darkColor.border} !important; }
  [data-ogsb] .email-header { background-color: ${color.forest} !important; border-bottom: 1px solid ${darkColor.border} !important; }
  [data-ogsc] .email-text { color: ${darkColor.text} !important; }
  [data-ogsc] .email-muted, [data-ogsc] .email-muted a { color: ${darkColor.muted} !important; }
  [data-ogsb] .email-action { background-color: ${color.lime} !important; border-color: ${color.lime} !important; color: ${color.forest} !important; }
  [data-ogsc] .email-action, [data-ogsc] .email-action span { color: ${color.forest} !important; }
  [data-ogsb] .email-code { background-color: ${darkColor.recessed} !important; border-color: ${darkColor.border} !important; color: ${darkColor.text} !important; }
  [data-ogsc] .email-figure-total { border-top-color: ${darkColor.border} !important; color: ${darkColor.text} !important; }
`;

export function Layout({ preview, children, reason }: LayoutProps) {
  return (
    <Html lang="ro">
      <Head>
        <meta name="color-scheme" content="light dark" />
        <meta name="supported-color-schemes" content="light dark" />
        <style>{darkModeStyles}</style>
      </Head>
      <Body className="email-body" style={body}>
        <Preview>{preview}</Preview>
        <Container className="email-card" style={container}>
          <Section className="email-header" style={header}>
            <Link href={site.url} style={logoLink}>
              <Img src={site.logoUrl} alt={site.name} width="150" height="50" style={logoImg} />
            </Link>
          </Section>
          <Section style={content}>{children}</Section>
          <Section style={footer}>
            <Hr className="email-rule" style={rule} />
            <Text className="email-muted" style={footnote}>
              {reason}
            </Text>
            <Text className="email-muted" style={footnote}>
              {site.name} ·{' '}
              <Link href={site.url} className="email-muted" style={footerLink}>
                ssmusor.ro
              </Link>
            </Text>
          </Section>
        </Container>
      </Body>
    </Html>
  );
}

const body: CSSProperties = {
  margin: 0,
  padding: '32px 12px',
  backgroundColor: color.cream,
  fontFamily: font.sans,
  color: color.forest,
};

const container: CSSProperties = {
  maxWidth: '560px',
  margin: '0 auto',
  backgroundColor: color.paper,
  border: `1px solid ${color.border}`,
  borderRadius: '12px',
  overflow: 'hidden',
};

const header: CSSProperties = {
  padding: '16px 32px',
  backgroundColor: color.forest,
  backgroundImage: `linear-gradient(${color.forest}, ${color.forest})`,
  borderRadius: '11px 11px 0 0',
};

const logoLink: CSSProperties = {
  display: 'inline-block',
  color: color.onForest,
  textDecoration: 'none',
};

const logoImg: CSSProperties = {
  display: 'block',
  color: color.onForest,
  fontSize: '18px',
  fontWeight: 600,
};

const content: CSSProperties = { padding: '28px 32px 8px' };
const rule: CSSProperties = { margin: '0 0 16px', borderTop: `1px solid ${color.border}` };
const footer: CSSProperties = { padding: '16px 32px 24px' };

const footnote: CSSProperties = {
  margin: '8px 0 0',
  fontSize: '13px',
  lineHeight: '20px',
  color: color.muted,
};

const footerLink: CSSProperties = { color: color.muted, textDecoration: 'underline' };
