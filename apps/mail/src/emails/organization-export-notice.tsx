import {
  organizationExportKindLabels,
  organizationExportKinds,
  type OrganizationExportNoticeEmail,
} from '@ssm-usor/contracts/mail';
import { formatCount, printedDate } from '@ssm-usor/contracts/romanian';

import { Layout } from './_components/layout';
import { Action, FallbackLink, Paragraph, Title } from './_components/text';
import { ownerReason } from './_components/wording';

export type OrganizationExportNoticeProps = OrganizationExportNoticeEmail extends infer Variant
  ? Variant extends OrganizationExportNoticeEmail
    ? Omit<Variant, 'to'>
    : never
  : never;

type ReadyProps = Extract<OrganizationExportNoticeProps, { kind: 'ready' }>;
type FailedProps = Extract<OrganizationExportNoticeProps, { kind: 'failed' }>;

export function subject(props: OrganizationExportNoticeProps) {
  return props.kind === 'ready' ? 'Arhiva organizației e gata' : 'Nu am reușit să pregătim arhiva';
}

export function formatArchiveSize(sizeBytes: number) {
  if (sizeBytes < 1024) return `${formatCount(sizeBytes)} B`;
  const units = [
    { threshold: 1024 * 1024 * 1024, suffix: 'GB' },
    { threshold: 1024 * 1024, suffix: 'MB' },
    { threshold: 1024, suffix: 'KB' },
  ] as const;
  for (const unit of units) {
    if (sizeBytes >= unit.threshold) {
      const value = Math.round((sizeBytes / unit.threshold) * 10) / 10;
      return `${formatCount(value)} ${unit.suffix}`;
    }
  }
  return `${formatCount(sizeBytes)} B`;
}

function Ready(props: ReadyProps) {
  const { organizationName, kinds, includeArchived, sizeBytes, expiresOn, exportUrl } = props;
  const selected = new Set(kinds);
  const labels = organizationExportKinds
    .filter((kind) => selected.has(kind))
    .map((kind) => organizationExportKindLabels[kind]);
  const size = formatArchiveSize(sizeBytes);
  const expires = printedDate(expiresOn);

  return (
    <Layout
      preview={`Arhiva organizației ${organizationName} (${size}) e gata. Expiră pe ${expires}.`}
      reason={ownerReason(organizationName)}
    >
      <Title>Arhiva organizației e gata</Title>
      <Paragraph>
        {`Arhiva pe care ai cerut-o pentru ${organizationName} e gata (${size}).`}
      </Paragraph>
      <Paragraph>
        {`Conține: ${labels.join(', ')}${includeArchived ? ', inclusiv clienții arhivați și lucrătorii plecați' : ''}.`}
      </Paragraph>
      <Paragraph>
        {`Expiră pe ${expires}. Pentru siguranța datelor, descărcarea se face din aplicație, după conectare.`}
      </Paragraph>
      <Action href={exportUrl}>Deschide „Export date”</Action>
      <FallbackLink href={exportUrl} />
    </Layout>
  );
}

function Failed(props: FailedProps) {
  const { organizationName, exportUrl } = props;

  return (
    <Layout
      preview="Știm deja de problemă și ne ocupăm de ea."
      reason={ownerReason(organizationName)}
    >
      <Title>Nu am reușit să pregătim arhiva</Title>
      <Paragraph>
        {`Nu am reușit să pregătim arhiva organizației ${organizationName}. Știm deja de problemă și ne ocupăm de ea.`}
      </Paragraph>
      <Paragraph>Poți încerca din nou mai târziu din pagina „Export date”.</Paragraph>
      <Action href={exportUrl}>Deschide „Export date”</Action>
      <FallbackLink href={exportUrl} />
    </Layout>
  );
}

export default function OrganizationExportNotice(props: OrganizationExportNoticeProps) {
  return props.kind === 'ready' ? <Ready {...props} /> : <Failed {...props} />;
}

OrganizationExportNotice.PreviewProps = {
  kind: 'ready',
  organizationName: 'Prevenire Plus SRL',
  kinds: ['client_documentation', 'employees', 'uploaded_files', 'library'],
  includeArchived: false,
  sizeBytes: 149_422_080,
  expiresOn: '2026-12-27',
  exportUrl: 'https://app.ssmusor.ro/organizatie/export-date',
} satisfies OrganizationExportNoticeProps;
