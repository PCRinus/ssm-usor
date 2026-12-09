import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import type {
  SignatureErrorReason,
  SignatureRequestSlot,
  SigningItemFailureReason,
} from '@ssm-usor/contracts';

export const signAsMessages: Record<SignatureRequestSlot, MessageDescriptor> = {
  trainee: msg`semnezi ca instruit`,
  trainer: msg`semnezi ca instructor`,
  verifier: msg`semnezi ca verificator`,
  admitter: msg`semnezi la „Admite la lucru”`,
  examiner: msg`semnezi ca examinator`,
};

export const slotRoleMessages: Record<SignatureRequestSlot, MessageDescriptor> = {
  trainee: msg`instruit`,
  trainer: msg`instructor`,
  verifier: msg`verificator`,
  admitter: msg`admite la lucru`,
  examiner: msg`examinator`,
};

export const itemFailureMessages: Record<SigningItemFailureReason, MessageDescriptor> = {
  request_not_pending: msg`Nu mai așteaptă semnătura ta: a fost semnat, anulat sau modificat între timp.`,
  agreement_not_awaiting: msg`Actul adițional nu mai așteaptă semnătura ta: a fost semnat sau schimbat între timp.`,
  sheet_busy: msg`Fișa era folosită chiar atunci de altă semnătură. Încearcă din nou peste un minut.`,
  slot_not_on_sheet: msg`Fișa nu are loc pentru această semnătură. Spune-i specialistului.`,
  missing_sheet_data: msg`Fișa nu poate fi întocmită încă: lipsesc date pe care le completează specialistul.`,
  signer_unavailable: msg`Serviciul de semnare nu a răspuns. Încearcă din nou peste câteva minute.`,
  pdf_unavailable: msg`Documentul nu a putut fi pregătit. Încearcă din nou peste câteva minute.`,
  template_missing: msg`Documentul nu poate fi întocmit încă. Spune-i specialistului.`,
  signing_failed: msg`Nu a putut fi semnat. Încearcă din nou; dacă se repetă, spune-i specialistului.`,
  agreement_changed: msg`Actul adițional s-a schimbat de când ai cerut codul. Cere un cod nou și semnează din nou.`,
  statement_agreement_required: msg`Ai nevoie de actul adițional care acoperă declarațiile, semnat și de angajator.`,
  agreement_withdrawn: msg`Ai retras acordul de semnare electronică. Dă declarația pe hârtie.`,
  statement_not_awaiting: msg`Declarația nu mai așteaptă semnătura ta: a fost semnată sau anulată între timp.`,
  statement_form_outdated: msg`Declarația a fost semnată pe formularul celuilalt traseu. Spune-i specialistului.`,
  statement_changed: msg`Declarația s-a schimbat de când ai cerut codul. Cere un cod nou și semnează din nou.`,
  missing_document_data: msg`Actul adițional nu poate fi întocmit încă: lipsesc date ale firmei pe care le completează specialistul.`,
  client_archived: msg`Firma nu mai este activă în aplicație, așa că nu se mai semnează nimic pentru ea.`,
  signer_not_of_client: msg`Nu mai poți semna pentru această firmă. Spune-i specialistului.`,
  row_locked: msg`Fișa nu poate primi semnătura acum. Spune-i specialistului.`,
  already_signed: msg`Rubrica era deja semnată.`,
  locked_field: msg`Fișa nu mai poate primi această semnătură. Spune-i specialistului.`,
  unknown_fields: msg`Fișa nu are rubricile așteptate. Spune-i specialistului.`,
  cannot_certify: msg`Fișa nu a putut fi certificată. Spune-i specialistului.`,
  signer_refused: msg`Serviciul de semnare a refuzat documentul. Spune-i specialistului.`,
};

export const statementFailureMessages: Record<SigningItemFailureReason, MessageDescriptor> = {
  ...itemFailureMessages,
  sheet_busy: msg`Declarația primea chiar atunci altă semnătură. Încearcă din nou peste un minut.`,
  slot_not_on_sheet: msg`Declarația nu are loc pentru această semnătură. Spune-i specialistului.`,
  missing_sheet_data: msg`Declarația nu poate fi întocmită încă: lipsesc date pe care le completează specialistul.`,
  missing_document_data: msg`Declarația nu poate fi întocmită încă: lipsesc date pe care le completează specialistul.`,
  row_locked: msg`Declarația nu poate primi semnătura acum. Spune-i specialistului.`,
  already_signed: msg`Declarația era deja semnată.`,
  locked_field: msg`Declarația nu mai poate primi această semnătură. Spune-i specialistului.`,
  unknown_fields: msg`Declarația nu are rubricile așteptate. Spune-i specialistului.`,
  cannot_certify: msg`Declarația nu a putut fi certificată. Spune-i specialistului.`,
};

type SessionReason = Extract<
  SignatureErrorReason,
  | 'signing_item_not_found'
  | 'signer_has_no_address'
  | 'signing_code_not_sent'
  | 'signing_unavailable'
>;

export const sessionFailureMessages: Record<
  | SessionReason
  | 'missing_document_data'
  | 'statement_agreement_required'
  | 'agreement_withdrawn'
  | 'statement_fields_missing',
  MessageDescriptor
> = {
  missing_document_data: msg`Actul adițional nu poate fi întocmit încă: lipsesc date ale firmei pe care le completează specialistul.`,
  statement_agreement_required: itemFailureMessages.statement_agreement_required,
  agreement_withdrawn: itemFailureMessages.agreement_withdrawn,
  statement_fields_missing: msg`Completează toate rubricile declarației sau bifează „nu e cazul” acolo unde nu ai ce scrie.`,
  signing_item_not_found: msg`Ceva din listă nu mai așteaptă semnătura ta. Am actualizat lista; verifică-o și cere din nou codul.`,
  signer_has_no_address: msg`Nu avem o adresă de email sau un telefon la care să-ți trimitem codul. Spune-i specialistului.`,
  signing_code_not_sent: msg`Nu am putut trimite codul. Încearcă din nou peste câteva minute.`,
  signing_unavailable: msg`Semnarea nu este disponibilă acum. Încearcă din nou mai târziu.`,
};

type CodeReason = Extract<
  SignatureErrorReason,
  'code_expired' | 'code_already_used' | 'code_attempts_exceeded' | 'signing_session_not_found'
>;

export const spentCodeMessages: Record<CodeReason, MessageDescriptor> = {
  code_expired: msg`Codul a expirat: e valabil 10 minute. Cere un cod nou.`,
  code_already_used: msg`Codul a fost deja folosit. Cere un cod nou.`,
  code_attempts_exceeded: msg`Codul a fost greșit de trei ori. Cere un cod nou.`,
  signing_session_not_found: msg`Sesiunea de semnare a expirat. Cere un cod nou.`,
};

export const tooManyItemsMessage = msg`Cu un cod semnezi cel mult 30 de documente. Debifează câteva și cere din nou codul.`;

export const signInAgainMessage = msg`Sesiunea ta în portal a expirat. Ieși din cont și intră din nou.`;
