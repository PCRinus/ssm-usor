import { describe, expect, it } from 'vitest';

import {
  buildAgreementSignatureEvidenceCsv,
  buildItmReportSignatureEvidenceCsv,
  buildStatementSignatureEvidenceCsv,
  buildTestSheetSignatureEvidenceCsv,
  buildTrainingSignatureEvidenceCsv,
} from './signature-evidence';

const decode = (bytes: Uint8Array) => {
  expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  return new TextDecoder('utf-8').decode(bytes.subarray(3));
};

describe('shared signature evidence CSV builders', () => {
  it('writes Romanian headers with Bucharest timestamps and no internal ids or storage paths for training signatures', () => {
    const recordsById = new Map([['rec-1', { heldOn: '2026-06-10', phase: 'periodic' as const }]]);
    const rows = [
      {
        training_record_id: 'rec-1',
        slot: 'trainee' as const,
        method: 'electronic',
        signer_account_id: 'acc-employee',
        signer_name: 'Pop Ana',
        signer_job_title: 'Brutar',
        channel: 'sms',
        address: '+40722111222',
        code_sent_at: '2026-06-10T08:00:00.123456Z',
        code_verified_at: '2026-06-10T08:01:05.654321Z',
        signed_at: '2026-06-10T08:01:30.000000Z',
        digest_before: 'aaa',
        digest_after: 'bbb',
        certificate_serial: 'SER-1',
        client_ip: '1.2.3.4',
        user_agent: 'Safari',
        signing_session_id: 'sess-1',
        voided_at: null,
        void_reason: null,
      },
      {
        training_record_id: 'rec-1',
        slot: 'trainer' as const,
        method: 'electronic',
        signer_account_id: 'acc-trainer',
        signer_name: 'Mureșan Andreea',
        signer_job_title: 'Specialist SSM',
        channel: 'email',
        address: 'andreea@exemplu.ro',
        code_sent_at: '2026-06-10T08:05:00Z',
        code_verified_at: '2026-06-10T08:05:40Z',
        signed_at: '2026-06-10T08:06:00Z',
        digest_before: 'bbb',
        digest_after: 'ccc',
        certificate_serial: 'SER-2',
        client_ip: '5.6.7.8',
        user_agent: 'Chrome',
        signing_session_id: 'sess-2',
        voided_at: '2026-06-11T09:00:00Z',
        void_reason: 'Corectare cu Ion Ionescu',
      },
    ];

    const fullCsv = decode(buildTrainingSignatureEvidenceCsv(rows, recordsById));
    expect(fullCsv.split('\r\n')[0]).toBe(
      'Data instruirii;Tip instruire;Rubrică;Metodă;Semnatar;Funcție semnatar;Semnat la;Anulat la;Motiv anulare;Canal;Adresă;Cod trimis la;Cod verificat la;Certificat;Amprentă înainte;Amprentă după;Adresă IP;Browser;Sesiune de semnare'
    );
    expect(fullCsv).toContain(
      '2026-06-10;Periodică;Instruit;Electronică;Pop Ana;Brutar;2026-06-10 11:01:30;;;SMS;0040 722 111 222;2026-06-10 11:00:00;2026-06-10 11:01:05;SER-1;aaa;bbb;1.2.3.4;Safari;sess-1'
    );
    expect(fullCsv).toContain(
      '2026-06-10;Periodică;Instructor;Electronică;Mureșan Andreea;Specialist SSM;2026-06-10 11:06:00;2026-06-11 12:00:00;Corectare cu Ion Ionescu;Email;andreea@exemplu.ro;2026-06-10 11:05:00;2026-06-10 11:05:40;SER-2;bbb;ccc;5.6.7.8;Chrome;sess-2'
    );
    expect(fullCsv).not.toContain('rec-1');
    expect(fullCsv).not.toContain('acc-employee');

    const redactedCsv = decode(
      buildTrainingSignatureEvidenceCsv(rows, recordsById, {
        redactOtherSignersForAccountId: 'acc-employee',
      })
    );
    const [headersLine, employeeLine, trainerLine] = redactedCsv.trimEnd().split('\r\n');
    const headers = headersLine!.split(';');
    const trainerCells = trainerLine!.split(';');
    expect(employeeLine).toContain('1.2.3.4;Safari;sess-1');
    expect(
      Object.fromEntries(
        headers.flatMap((header, index) =>
          trainerCells[index] ? [[header, trainerCells[index]]] : []
        )
      )
    ).toEqual({
      Semnatar: 'Mureșan Andreea',
      'Semnat la': '2026-06-10 11:06:00',
    });
    expect(trainerLine).not.toContain('andreea@exemplu.ro');
    expect(trainerLine).not.toContain('5.6.7.8');
    expect(trainerLine).not.toContain('Corectare cu Ion Ionescu');
    expect(trainerLine).not.toContain('Instructor');
    expect(trainerLine).not.toContain('Electronică');
    expect(trainerLine).not.toContain('2026-06-11');
  });

  it('builds Romanian CSVs for test sheets, agreements, statements and ITM reports', () => {
    const testCsv = decode(
      buildTestSheetSignatureEvidenceCsv([
        {
          slot: 'trainee',
          method: 'electronic',
          signer_account_id: 'acc-1',
          signer_name: 'Pop Ana',
          signer_job_title: 'Brutar',
          channel: 'email',
          address: 'ana@exemplu.ro',
          code_sent_at: '2026-01-15T10:00:00Z',
          code_verified_at: '2026-01-15T10:01:00Z',
          signed_at: '2026-01-15T10:02:00Z',
          digest_before: 'd1',
          digest_after: 'd2',
          certificate_serial: 'C1',
          client_ip: '10.0.0.1',
          user_agent: 'Firefox',
          signing_session_id: 's1',
        },
      ])
    );
    expect(testCsv).toContain('Rubrică;Metodă;Semnatar;Funcție semnatar;Semnat la;Canal;Adresă');
    expect(testCsv).toContain('Instruit;Electronică;Pop Ana;Brutar;2026-01-15 12:02:00');

    const agreementCsv = decode(
      buildAgreementSignatureEvidenceCsv([
        {
          party: 'employee',
          text_version: 2,
          signer_account_id: 'acc-1',
          signer_name: 'Pop Ana',
          channel: 'sms',
          address: '+40722111222',
          code_sent_at: '2026-01-15T10:00:00Z',
          code_verified_at: '2026-01-15T10:01:00Z',
          signed_at: '2026-01-15T10:02:00Z',
          digest_before: 'd1',
          digest_after: 'd2',
          certificate_serial: 'C2',
          client_ip: '10.0.0.2',
          user_agent: 'Safari',
          signing_session_id: 's2',
        },
      ])
    );
    expect(agreementCsv).toContain('Parte;Versiune text;Semnatar;Semnat la;Canal;Adresă');
    expect(agreementCsv).toContain('Lucrător;2;Pop Ana;2026-01-15 12:02:00;SMS;0040 722 111 222');

    const statementCsv = decode(
      buildStatementSignatureEvidenceCsv([
        {
          party: 'commission_member',
          document: 'typed_copy',
          signer_name: 'Mureșan Andreea',
          signed_at: '2026-01-15T10:02:00Z',
          attested_original_digest: 'abcd1234',
          channel: 'email',
          address: 'andreea@exemplu.ro',
          code_sent_at: '2026-01-15T10:00:00Z',
          code_verified_at: '2026-01-15T10:01:00Z',
          digest_before: 'd3',
          digest_after: 'd4',
          certificate_serial: 'C3',
          client_ip: '10.0.0.3',
          user_agent: 'Chrome',
          signing_session_id: 's3',
        },
      ])
    );
    expect(statementCsv).toContain(
      'Parte;Document;Semnatar;Semnat la;Amprentă original atestat;Canal;Adresă'
    );
    expect(statementCsv).toContain(
      'Membru comisie;Copie tehnoredactată;Mureșan Andreea;2026-01-15 12:02:00;abcd1234'
    );

    const itmCsv = decode(
      buildItmReportSignatureEvidenceCsv([
        {
          slot: 'legal_representative',
          signer_name: 'Olga Popescu',
          signer_job_title: 'Administrator',
          signed_at: '2026-07-05T11:52:00Z',
          channel: 'email',
          address: 'olga@exemplu.ro',
          code_sent_at: '2026-07-05T11:50:00Z',
          code_verified_at: '2026-07-05T11:51:00Z',
          digest_before: '111',
          digest_after: '222',
          certificate_serial: 'AA11',
          client_ip: '1.1.1.1',
          user_agent: 'Browser',
          signing_session_id: 'sess-i1',
        },
      ])
    );
    expect(itmCsv).toContain('Rubrică;Semnatar;Funcție semnatar;Semnat la;Canal;Adresă');
    expect(itmCsv).toContain('Reprezentant legal;Olga Popescu;Administrator;2026-07-05 14:52:00');
  });

  it('fills only signer name and signing time for other signers on redacted test sheet and agreement CSVs', () => {
    const filledColumns = (csv: string, rowIndex: number) => {
      const lines = csv.trimEnd().split('\r\n');
      const headers = lines[0]!.split(';');
      const cells = lines[rowIndex]!.split(';');
      return Object.fromEntries(
        headers.flatMap((header, index) => (cells[index] ? [[header, cells[index]]] : []))
      );
    };

    const testCsv = decode(
      buildTestSheetSignatureEvidenceCsv(
        [
          {
            slot: 'examiner',
            method: 'electronic',
            signer_account_id: 'acc-examiner',
            signer_name: 'Specialist SSM',
            signer_job_title: 'Specialist',
            channel: 'email',
            address: 'specialist@exemplu.ro',
            code_sent_at: '2026-01-15T10:00:00Z',
            code_verified_at: '2026-01-15T10:01:00Z',
            signed_at: '2026-01-15T10:02:00Z',
            digest_before: 'd1',
            digest_after: 'd2',
            certificate_serial: 'C1',
            client_ip: '10.0.0.1',
            user_agent: 'Firefox',
            signing_session_id: 's1',
          },
        ],
        { redactOtherSignersForAccountId: 'acc-employee' }
      )
    );
    expect(filledColumns(testCsv, 1)).toEqual({
      Semnatar: 'Specialist SSM',
      'Semnat la': '2026-01-15 12:02:00',
    });

    const agreementCsv = decode(
      buildAgreementSignatureEvidenceCsv(
        [
          {
            party: 'employer',
            text_version: 2,
            signer_account_id: 'acc-employer',
            signer_name: 'Director Firma',
            channel: 'email',
            address: 'director@exemplu.ro',
            code_sent_at: '2026-01-15T10:00:00Z',
            code_verified_at: '2026-01-15T10:01:00Z',
            signed_at: '2026-01-15T10:02:00Z',
            digest_before: 'd1',
            digest_after: 'd2',
            certificate_serial: 'C2',
            client_ip: '10.0.0.2',
            user_agent: 'Safari',
            signing_session_id: 's2',
          },
        ],
        { redactOtherSignersForAccountId: 'acc-employee' }
      )
    );
    expect(filledColumns(agreementCsv, 1)).toEqual({
      Semnatar: 'Director Firma',
      'Semnat la': '2026-01-15 12:02:00',
    });
  });
});
