import {
  signatureErrorReasons,
  type StatementAgreementStanding,
  workAccidentErrorReasons,
  workAccidentStatementErrorReasons,
} from '@ssm-usor/contracts';

import type { WorkAccidentStatementsResponse } from '@/api/generated/api';
import { apiErrorReason } from '@/api/http';
import { commonFailure } from '@/lib/api-errors';
import { formatRoDateOf, timeFormat } from '@/lib/dates';

export type StatementDetail = WorkAccidentStatementsResponse['statements'][number];
export type StatementCandidate = WorkAccidentStatementsResponse['candidates'][number];
export type StatementRole = StatementDetail['role'];
export type StatementState = StatementDetail['state'];

export const statementSmsTrialMessage =
  'În perioada de probă codurile nu se trimit prin SMS: declarația se ia pe hârtie.';

export const statementRoleLabels: Record<StatementRole, string> = {
  victim: 'Persoana accidentată',
  witness: 'Martor',
  other: 'Altă persoană',
  medical_declaration: 'Declarația lucrătorului',
};

export const agreementStandingLines: Record<StatementAgreementStanding, string> = {
  none: 'Fără act adițional: îl semnează în portal, apoi administratorul clientului; altfel, pe hârtie.',
  old_text:
    'Act adițional vechi: semnează în portal versiunea nouă, apoi administratorul clientului; altfel, pe hârtie.',
  awaiting_employer: 'Actul adițional așteaptă semnătura administratorului clientului în portal.',
  withdrawn: 'A retras acordul. Declarația se ia pe hârtie.',
};

export const statementStateLabels: Record<StatementState, string> = {
  requested: 'Cerută',
  signed: 'Semnată',
  in_dossier: 'În dosar',
  on_paper: 'Pe hârtie',
  voided: 'Anulată',
};

export const statementStateClasses: Record<StatementState, string> = {
  requested: 'text-foreground',
  signed: 'text-warning-foreground',
  in_dossier: 'text-success-foreground',
  on_paper: 'text-foreground',
  voided: 'text-muted-foreground',
};

export const momentOf = (timestamp: string) =>
  `${formatRoDateOf(timestamp)}, ${timeFormat.format(new Date(timestamp))}`;

export function statementWhen(statement: StatementDetail) {
  switch (statement.state) {
    case 'requested':
      if (!statement.notifiedAt) return 'Cererea nu a ajuns la lucrător';
      return statement.notifiedChannel === 'sms'
        ? `SMS la ${statement.notifiedAddressHint ?? ''}, pe ${formatRoDateOf(statement.notifiedAt)}`
        : `E-mail la ${statement.notifiedAddressHint ?? ''}, pe ${formatRoDateOf(statement.notifiedAt)}`;
    case 'signed':
      return statement.signedAt ? momentOf(statement.signedAt) : '';
    case 'in_dossier':
      return statement.filedAt
        ? `${momentOf(statement.filedAt)}${statement.filedByName ? `, de ${statement.filedByName}` : ''}`
        : '';
    case 'on_paper': {
      const received = statement.paperReceivedAt ? formatRoDateOf(statement.paperReceivedAt) : null;
      const pages = statement.pageCount
        ? statement.pageCount === 1
          ? '1 pagină'
          : `${statement.pageCount} pagini`
        : null;
      return [received, pages].filter(Boolean).join(', ');
    }
    case 'voided':
      return statement.voidedAt
        ? `${formatRoDateOf(statement.voidedAt)}: ${statement.voidReason ?? ''}`
        : '';
  }
}

export const fileable = (statement: StatementDetail) =>
  !statement.formOutdated &&
  (statement.state === 'signed' ||
    (statement.state === 'on_paper' && statement.files.includes('paper_original')));

export function declarantLine(statement: StatementDetail) {
  const role = statementRoleLabels[statement.role];
  const detail = statement.outsideEmployerName ?? statement.declarantJobTitle;
  return detail ? `${role}, ${detail}` : role;
}

const statementMessages: Partial<Record<string, string>> = {
  [signatureErrorReasons.agreementWithdrawn]:
    'Lucrătorul a retras acordul. Ia declarația pe hârtie.',
  [workAccidentStatementErrorReasons.notAwaiting]:
    'Declarația nu mai este în starea de dinainte: a fost semnată, anulată sau pusă în dosar între timp.',
  [workAccidentStatementErrorReasons.changed]:
    'Declarația s-a schimbat de când ai cerut codul. Cere un cod nou.',
  [workAccidentStatementErrorReasons.alreadyRequested]:
    'Unui lucrător ales i s-a cerut deja o declarație care încă așteaptă.',
  [workAccidentStatementErrorReasons.notReached]:
    'Cererea nu a ajuns la lucrător. Verifică datele de contact sau ia declarația pe hârtie.',
  sms_trial: statementSmsTrialMessage,
  [workAccidentStatementErrorReasons.cannotFile]:
    'Doar membrul comisiei de cercetare sau, la un accident ușor, persoana care a cerut declarația poate face asta.',
  [workAccidentStatementErrorReasons.formOutdated]:
    'Declarația a fost semnată pe formularul celuilalt traseu. Anuleaz-o și cere una nouă.',
  [workAccidentStatementErrorReasons.fileMissing]: 'Fișierul nu mai există.',
  [workAccidentStatementErrorReasons.textMissing]: 'Scrie textul declarației.',
  [signatureErrorReasons.signingItemNotFound]:
    'Declarația nu mai așteaptă să fie pusă în dosar, sau nu o poți pune tu în dosar.',
  [workAccidentStatementErrorReasons.declarationRefused]:
    'Cazul are deja o declarație a lucrătorului, sau nu a pornit de la un certificat medical.',
  [workAccidentStatementErrorReasons.declarationRequiresInjuredWorker]:
    'Doar lucrătorul accidentat poate da această declarație.',
  [workAccidentErrorReasons.closed]: 'Cazul este închis; redeschide-l ca să schimbi declarațiile.',
};

export function statementFailure(cause: unknown, fallback: string) {
  const reason = apiErrorReason(cause);
  return commonFailure(cause) ?? (reason ? statementMessages[reason] : undefined) ?? fallback;
}
