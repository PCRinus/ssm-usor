import { signerSlotLabels, type TrainingPhase, trainingPhaseLabels } from '@ssm-usor/contracts';

import { type CsvCellValue, encodeCsv } from './csv';
import { formatExportDate, formatExportDateTime } from './dates';
import { formatExportPhone } from './phone';

const methodLabels: Record<string, string> = {
  electronic: 'Electronică',
  paper: 'Pe hârtie',
};

const channelLabels: Record<string, string> = {
  email: 'Email',
  sms: 'SMS',
};

const agreementPartyLabels: Record<string, string> = {
  employee: 'Lucrător',
  employer: 'Angajator',
};

const statementPartyLabels: Record<string, string> = {
  declarant: 'Declarant',
  commission_member: 'Membru comisie',
  statement_taker: 'Persoană care a consemnat declarația',
};

const statementDocumentLabels: Record<string, string> = {
  statement: 'Declarație',
  typed_copy: 'Copie tehnoredactată',
};

const slotLabels: Record<string, string> = {
  ...signerSlotLabels,
  legal_representative: 'Reprezentant legal',
  head_of_service: 'Conducător serviciu extern',
};

const technicalEvidenceHeaders = [
  'Canal',
  'Adresă',
  'Cod trimis la',
  'Cod verificat la',
  'Certificat',
  'Amprentă înainte',
  'Amprentă după',
  'Adresă IP',
  'Browser',
  'Sesiune de semnare',
] as const;

export type TechnicalSignatureEvidence = {
  signer_account_id?: string | null;
  channel: string | null;
  address: string | null;
  code_sent_at: string | null;
  code_verified_at: string | null;
  certificate_serial: string | null;
  digest_before: string | null;
  digest_after: string | null;
  client_ip: unknown;
  user_agent: string | null;
  signing_session_id: string | null;
};

export type TrainingSignatureEvidenceRow = TechnicalSignatureEvidence & {
  training_record_id: string;
  slot: string;
  method: string;
  signer_name: string;
  signer_job_title?: string | null;
  signed_at: string;
  voided_at: string | null;
  void_reason: string | null;
};

export type TrainingRecordEvidenceContext = {
  heldOn: string;
  phase: TrainingPhase;
};

export type TestSheetSignatureEvidenceRow = TechnicalSignatureEvidence & {
  slot: string;
  method: string;
  signer_name: string;
  signer_job_title?: string | null;
  signed_at: string;
};

export type AgreementSignatureEvidenceRow = TechnicalSignatureEvidence & {
  party: string;
  text_version: number;
  signer_name: string;
  signed_at: string;
};

export type StatementSignatureEvidenceRow = TechnicalSignatureEvidence & {
  party: string;
  document: string;
  signer_name: string;
  signed_at: string;
  attested_original_digest: string | null;
};

export type ItmReportSignatureEvidenceRow = TechnicalSignatureEvidence & {
  slot: string;
  signer_name: string;
  signer_job_title: string | null;
  signed_at: string;
};

export type SignatureEvidenceOptions = {
  // When set (portal art. 15(4) download), keep full technical evidence and free-text void
  // reasons only for this account's own rows; other signers carry name and signing time only.
  redactOtherSignersForAccountId?: string;
};

function ipText(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function isRedactedSigner(
  row: TechnicalSignatureEvidence,
  options?: SignatureEvidenceOptions
): boolean {
  if (!options?.redactOtherSignersForAccountId) return false;
  return row.signer_account_id !== options.redactOtherSignersForAccountId;
}

function portalOtherSignerRow(
  headers: readonly string[],
  row: { signer_name: string; signed_at: string }
): CsvCellValue[] {
  // GDPR art. 15(4): in the employee's portal download, other signers carry name and signing time only.
  return headers.map((header) =>
    header === 'Semnatar'
      ? row.signer_name
      : header === 'Semnat la'
        ? formatExportDateTime(row.signed_at)
        : ''
  );
}

function technicalEvidenceCells(
  row: TechnicalSignatureEvidence,
  isElectronic: boolean
): CsvCellValue[] {
  if (!isElectronic) {
    return Array.from({ length: technicalEvidenceHeaders.length }, () => '');
  }
  return [
    row.channel ? (channelLabels[row.channel] ?? row.channel) : '',
    row.channel === 'sms' ? formatExportPhone(row.address) : (row.address ?? ''),
    formatExportDateTime(row.code_sent_at),
    formatExportDateTime(row.code_verified_at),
    row.certificate_serial ?? '',
    row.digest_before ?? '',
    row.digest_after ?? '',
    ipText(row.client_ip),
    row.user_agent ?? '',
    row.signing_session_id ?? '',
  ];
}

export const trainingSignatureEvidenceHeaders = [
  'Data instruirii',
  'Tip instruire',
  'Rubrică',
  'Metodă',
  'Semnatar',
  'Funcție semnatar',
  'Semnat la',
  'Anulat la',
  'Motiv anulare',
  ...technicalEvidenceHeaders,
] as const;

export function buildTrainingSignatureEvidenceCsv(
  signatures: readonly TrainingSignatureEvidenceRow[],
  recordsById: ReadonlyMap<string, TrainingRecordEvidenceContext>,
  options?: SignatureEvidenceOptions
): Uint8Array {
  const rows: CsvCellValue[][] = signatures.map((row) => {
    if (isRedactedSigner(row, options)) {
      return portalOtherSignerRow(trainingSignatureEvidenceHeaders, row);
    }
    const record = recordsById.get(row.training_record_id);
    return [
      record ? formatExportDate(record.heldOn) : '',
      record ? trainingPhaseLabels[record.phase] : '',
      slotLabels[row.slot] ?? row.slot,
      methodLabels[row.method] ?? row.method,
      row.signer_name,
      row.signer_job_title ?? '',
      formatExportDateTime(row.signed_at),
      formatExportDateTime(row.voided_at),
      row.void_reason ?? '',
      ...technicalEvidenceCells(row, row.method === 'electronic'),
    ];
  });
  return encodeCsv(trainingSignatureEvidenceHeaders, rows);
}

export const testSheetSignatureEvidenceHeaders = [
  'Rubrică',
  'Metodă',
  'Semnatar',
  'Funcție semnatar',
  'Semnat la',
  ...technicalEvidenceHeaders,
] as const;

export function buildTestSheetSignatureEvidenceCsv(
  signatures: readonly TestSheetSignatureEvidenceRow[],
  options?: SignatureEvidenceOptions
): Uint8Array {
  const rows: CsvCellValue[][] = signatures.map((row) => {
    if (isRedactedSigner(row, options)) {
      return portalOtherSignerRow(testSheetSignatureEvidenceHeaders, row);
    }
    return [
      slotLabels[row.slot] ?? row.slot,
      methodLabels[row.method] ?? row.method,
      row.signer_name,
      row.signer_job_title ?? '',
      formatExportDateTime(row.signed_at),
      ...technicalEvidenceCells(row, row.method === 'electronic'),
    ];
  });
  return encodeCsv(testSheetSignatureEvidenceHeaders, rows);
}

export const agreementSignatureEvidenceHeaders = [
  'Parte',
  'Versiune text',
  'Semnatar',
  'Semnat la',
  ...technicalEvidenceHeaders,
] as const;

export function buildAgreementSignatureEvidenceCsv(
  signatures: readonly AgreementSignatureEvidenceRow[],
  options?: SignatureEvidenceOptions
): Uint8Array {
  const rows: CsvCellValue[][] = signatures.map((row) => {
    if (isRedactedSigner(row, options)) {
      return portalOtherSignerRow(agreementSignatureEvidenceHeaders, row);
    }
    return [
      agreementPartyLabels[row.party] ?? row.party,
      row.text_version,
      row.signer_name,
      formatExportDateTime(row.signed_at),
      ...technicalEvidenceCells(row, true),
    ];
  });
  return encodeCsv(agreementSignatureEvidenceHeaders, rows);
}

export const statementSignatureEvidenceHeaders = [
  'Parte',
  'Document',
  'Semnatar',
  'Semnat la',
  'Amprentă original atestat',
  ...technicalEvidenceHeaders,
] as const;

export function buildStatementSignatureEvidenceCsv(
  signatures: readonly StatementSignatureEvidenceRow[],
  options?: SignatureEvidenceOptions
): Uint8Array {
  const rows: CsvCellValue[][] = signatures.map((row) => {
    if (isRedactedSigner(row, options)) {
      return portalOtherSignerRow(statementSignatureEvidenceHeaders, row);
    }
    return [
      statementPartyLabels[row.party] ?? row.party,
      statementDocumentLabels[row.document] ?? row.document,
      row.signer_name,
      formatExportDateTime(row.signed_at),
      row.attested_original_digest ?? '',
      ...technicalEvidenceCells(row, true),
    ];
  });
  return encodeCsv(statementSignatureEvidenceHeaders, rows);
}

export const itmReportSignatureEvidenceHeaders = [
  'Rubrică',
  'Semnatar',
  'Funcție semnatar',
  'Semnat la',
  ...technicalEvidenceHeaders,
] as const;

export function buildItmReportSignatureEvidenceCsv(
  signatures: readonly ItmReportSignatureEvidenceRow[],
  options?: SignatureEvidenceOptions
): Uint8Array {
  const rows: CsvCellValue[][] = signatures.map((row) => {
    if (isRedactedSigner(row, options)) {
      return portalOtherSignerRow(itmReportSignatureEvidenceHeaders, row);
    }
    return [
      slotLabels[row.slot] ?? row.slot,
      row.signer_name,
      row.signer_job_title ?? '',
      formatExportDateTime(row.signed_at),
      ...technicalEvidenceCells(row, true),
    ];
  });
  return encodeCsv(itmReportSignatureEvidenceHeaders, rows);
}
