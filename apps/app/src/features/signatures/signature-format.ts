import {
  type ApiErrorReason,
  clientConflictReasons,
  countOf,
  type ItmReportSemester,
  type ItmReportSignerSlot,
  signatureErrorReasons,
  type SignatureRequestKind,
  type SignatureRequestSlot,
  type SignatureSlotState,
  type SignatureVoidReason,
  type SignerKind,
  signerSlotLabels,
  type SigningAgreementState,
  type SigningAgreementSummary,
  type TrainingDomain,
  type TrainingPhase,
  trainingPhaseLabels,
  type TrainingSource,
} from '@ssm-usor/contracts';

import type { SignSessionResponseFailedItemReason } from '@/api/generated/api';
import { apiErrorBody, apiErrorReason, ApiHttpError } from '@/api/http';
import { commonFailure } from '@/lib/api-errors';
import { formatDate } from '@/lib/dates';

export const slotStateLabels: Record<SignatureSlotState, string> = {
  pending: 'De semnat',
  signed: 'Semnat electronic',
  paper: 'Semnat pe hârtie',
  void: 'Anulat',
  unassigned: 'Fără semnatar',
};

export const slotStateBadgeClasses: Record<SignatureSlotState, string> = {
  pending: 'border-warning-border bg-warning text-warning-foreground',
  signed: 'border-success-border bg-success text-success-foreground',
  paper: 'border-border bg-secondary text-secondary-foreground',
  void: 'border-border text-muted-foreground',
  unassigned: 'border-dashed border-border text-muted-foreground',
};

export const signAsLabel = (slot: SignatureRequestSlot) =>
  slot === 'admitter'
    ? `semnezi la „${signerSlotLabels.admitter}”`
    : `semnezi ca ${signerSlotLabels[slot].toLowerCase()}`;

interface RequestDocument {
  label: string;
  record: { domain: TrainingDomain; phase: TrainingPhase; heldOn: string } | null;
  testSheet: { domain: TrainingDomain; takenOn: string } | null;
}

/** What the signing dialog lists of a request, whichever list it was chosen from. */
export interface SigningRequest extends RequestDocument {
  id: string;
  kind: SignatureRequestKind;
  slot: SignatureRequestSlot;
  client: { id: string; name: string };
  employee: { id: string; lastName: string; firstName: string };
  agreement: SigningAgreementSummary;
}

/** A slot of the organization's ITM report (ADR 051): no client, no worker, no agreement. */
export interface ReportSigningRequest {
  id: string;
  kind: 'itm_report';
  slot: ItmReportSignerSlot;
  semester: ItmReportSemester;
}

export type AnySigningRequest = SigningRequest | ReportSigningRequest;

export const isReportRequest = (request: AnySigningRequest): request is ReportSigningRequest =>
  request.kind === 'itm_report';

// A request signs either a training record or a test sheet: exactly one of the two is set.
export function requestDocument(request: RequestDocument) {
  if (request.record) {
    const { domain, phase, heldOn } = request.record;
    return {
      domain,
      day: heldOn,
      ofEmployee: 'instruirea lui',
      summary: `${trainingPhaseLabels[phase]} · ${formatDate(heldOn)}`,
    };
  }
  const { domain, takenOn } = request.testSheet!;
  return { domain, day: takenOn, ofEmployee: 'fișa de test a lui', summary: request.label };
}

const voidReasonLabels: Record<SignatureVoidReason, string> = {
  record_changed: 'instruirea a fost modificată',
  signer_changed: 'semnatarul a fost schimbat',
  paper: 'trecută pe hârtie',
  signer_left: 'semnatarul nu mai face parte din client sau din organizație',
  archived: 'clientul a fost arhivat',
  withdrawn: 'salariatul a revenit la semnarea de mână',
  signed_on_paper: 'semnată pe hârtie',
};

// A void reason is one of the app's codes, or the member's own words when they voided it.
export const voidReasonLabel = (reason: string) =>
  (voidReasonLabels as Partial<Record<string, string>>)[reason] ?? reason;

export const signerKindLabels: Record<SignerKind, string> = {
  member: 'organizația ta',
  employee: 'lucrător',
  client_administrator: 'administratorul clientului',
};

export const agreementStateLabels: Record<SigningAgreementState | 'none', string> = {
  none: 'Nesemnat',
  generated: 'Descărcat',
  signed_electronically: 'Semnat electronic',
  signed_on_paper: 'Semnat pe hârtie',
  withdrawn: 'Semnează de mână',
  in_contract: 'Clauză în contract',
};

export const agreementSigned = (state: SigningAgreementState | null | undefined) =>
  state === 'signed_electronically' || state === 'signed_on_paper' || state === 'in_contract';

interface AgreementSignatures {
  state: SigningAgreementState;
  employeeSignedAt: string | null;
  employerSignedAt: string | null;
}

export const agreementAwaitsEmployer = <T extends AgreementSignatures>(
  agreement: T | null | undefined
): agreement is T & { employeeSignedAt: string } =>
  agreement?.state === 'generated' &&
  Boolean(agreement.employeeSignedAt) &&
  !agreement.employerSignedAt;

const signingMessages: Partial<Record<string, string>> = {
  [signatureErrorReasons.recordSigned]:
    'Instruirea are semnături electronice și nu se mai poate modifica. Anulează semnăturile, apoi modifică instruirea.',
  [signatureErrorReasons.recordHasSignatures]:
    'Instruirea are semnături, pe hârtie sau electronice, care rămân în evidență; nu se mai poate șterge.',
  [signatureErrorReasons.slotSigned]: 'Rubrica este deja semnată.',
  [signatureErrorReasons.slotNotOnRecord]: 'Instruirea nu are această rubrică de semnătură.',
  [signatureErrorReasons.reasonRequired]: 'Scrie motivul anulării.',
  [signatureErrorReasons.signerNameRequired]: 'Completează numele celui care a semnat.',
  [signatureErrorReasons.signerNotOfClient]:
    'Semnatarul ales nu mai este membru al organizației sau participant al clientului. Alege din nou.',
  [signatureErrorReasons.signerNameMismatch]:
    'Contul ales nu poartă numele tipărit în rubrică. Alege persoana cu acest nume sau folosește numele semnatarului.',
  [signatureErrorReasons.agreementRecorded]:
    'Actul adițional are o stare înregistrată și rămâne în dosarul lucrătorului.',
  [signatureErrorReasons.agreementWithdrawalRecorded]:
    'Revenirea la semnarea de mână este deja înregistrată, cu cererea lucrătorului.',
  [signatureErrorReasons.agreementSignedElectronically]:
    'Actul adițional este semnat electronic; starea lui nu se mai schimbă de aici.',
  [signatureErrorReasons.employeeHasNoAddress]:
    'Lucrătorul nu are email sau telefon. Actul adițional spune unde primește codurile de semnare, așa că adaugă unul în datele lui.',
  [clientConflictReasons.clientArchived]:
    'Clientul este arhivat; semnăturile lui nu se mai schimbă.',
};

export const printedTrainingMessage =
  'Instruirea este trecută pe o fișă individuală semnată electronic, care nu se mai schimbă, așa că nu se mai poate modifica sau șterge.';

// Null for a refusal the caller words itself. A training from paper has no electronic signatures
// to cancel: it is refused as signed because a certified sheet prints it.
export function signingMessage(
  cause: unknown,
  training?: { source: TrainingSource } | null
): string | null {
  const reason = apiErrorReason(cause);
  if (reason === signatureErrorReasons.recordSigned && training?.source === 'paper') {
    return printedTrainingMessage;
  }
  return (reason && signingMessages[reason]) || null;
}

export function signingFailure(cause: unknown, fallback: string) {
  return commonFailure(cause) ?? signingMessage(cause) ?? fallback;
}

export const hasSigningReason = (cause: unknown, reason: ApiErrorReason) =>
  apiErrorReason(cause) === reason;

const sessionMessages: Partial<Record<string, string>> = {
  [signatureErrorReasons.signerHasNoAddress]:
    'Contul tău nu are o adresă la care să trimitem codul. Nu s-a semnat nimic.',
  [signatureErrorReasons.signingCodeNotSent]:
    'Codul nu a putut fi trimis. Nu s-a semnat nimic; încearcă din nou.',
  [signatureErrorReasons.signingUnavailable]:
    'Semnarea nu este disponibilă acum. Nu s-a semnat nimic; încearcă mai târziu.',
  [signatureErrorReasons.signingItemNotFound]:
    'O instruire din listă nu mai așteaptă semnătura ta: a fost semnată, anulată sau modificată între timp. Închide și alege din nou.',
  [signatureErrorReasons.agreementSignedInPortal]:
    'Actul adițional se semnează în portal, de lucrător și de administratorul clientului.',
};

export function signingSessionFailure(cause: unknown) {
  const body = apiErrorBody(cause);
  if (body?.reason === signatureErrorReasons.codeRateLimited) {
    const wait = body.retryAfterSeconds;
    return wait
      ? `Ți-am trimis un cod acum mai puțin de un minut. Poți cere altul peste ${countOf(wait, 'secundă', 'secunde')}.`
      : 'Ți-am trimis un cod acum mai puțin de un minut. Așteaptă puțin, apoi cere altul.';
  }
  if (cause instanceof ApiHttpError && cause.status === 400) {
    return `Cu un cod semnezi cel mult ${signingBatchLimit} de instruiri. Alege mai puține și încearcă din nou.`;
  }
  return (
    (body?.reason && sessionMessages[body.reason]) ??
    signingFailure(cause, 'Nu am putut trimite codul. Verifică conexiunea și încearcă din nou.')
  );
}

// Null when the refusal carries no count.
export const attemptsLeftOf = (cause: unknown) => apiErrorBody(cause)?.attemptsLeft ?? null;

// The code is spent or dead: only a new one goes on.
export const codeNeedsRenewal: ReadonlySet<string> = new Set([
  signatureErrorReasons.codeExpired,
  signatureErrorReasons.codeAlreadyUsed,
  signatureErrorReasons.codeAttemptsExceeded,
  signatureErrorReasons.signingSessionNotFound,
]);

export const renewalMessages: Partial<Record<string, string>> = {
  [signatureErrorReasons.codeExpired]: 'Codul a expirat. Cere un cod nou.',
  [signatureErrorReasons.codeAlreadyUsed]: 'Codul a fost folosit deja. Cere un cod nou.',
  [signatureErrorReasons.codeAttemptsExceeded]:
    'Codul a fost greșit de prea multe ori. Cere un cod nou.',
  [signatureErrorReasons.signingSessionNotFound]: 'Sesiunea de semnare a expirat. Cere un cod nou.',
};

export const wrongCodeMessage = (attemptsLeft: number) =>
  attemptsLeft > 1
    ? `Codul nu este corect. Mai ai ${attemptsLeft} încercări.`
    : 'Codul nu este corect. Mai ai o singură încercare.';

export const signingItemFailures: Record<SignSessionResponseFailedItemReason, string> = {
  request_not_pending:
    'Nu mai aștepta semnătura ta: a fost semnată, anulată sau instruirea s-a modificat.',
  agreement_not_awaiting: 'Actul adițional nu mai aștepta semnătura.',
  sheet_busy: 'Fișa lucrătorului primea în același timp altă semnătură. Semnează din nou.',
  slot_not_on_sheet:
    'Fișa nu are o rubrică pentru această semnătură; marchează rubrica semnată pe hârtie.',
  missing_sheet_data:
    'Fișa lucrătorului nu are toate datele (locul de muncă, traseul). Completează-le, apoi semnează din nou.',
  signer_unavailable: 'Serviciul de semnare nu a răspuns. Încearcă din nou mai târziu.',
  pdf_unavailable: 'Fișa nu a putut fi făcută PDF acum. Încearcă din nou mai târziu.',
  template_missing: 'Modelul fișei de instruire lipsește. Scrie-ne, ca să-l punem la loc.',
  signing_failed: 'Semnătura nu a reușit. Încearcă din nou; dacă se repetă, scrie-ne.',
  agreement_changed: 'Actul adițional s-a schimbat de când ai cerut codul. Semnează din nou.',
  statement_not_awaiting: 'Declarația nu mai aștepta să fie pusă în dosar.',
  statement_form_outdated:
    'Declarația a fost semnată pe formularul celuilalt traseu. Anuleaz-o și cere una nouă.',
  statement_agreement_required: 'Lucrătorul are nevoie de acordul care acoperă declarațiile.',
  agreement_withdrawn: 'Lucrătorul a retras acordul. Ia declarația pe hârtie.',
  statement_changed: 'Declarația s-a schimbat de când ai cerut codul. Semnează din nou.',
  missing_document_data:
    'Clientului îi lipsesc numele sau funcția reprezentantului legal. Completează-le, apoi semnează din nou.',
  client_archived: 'Clientul a fost arhivat; nu se mai semnează nimic pentru el.',
  signer_not_of_client: 'Nu mai faci parte din organizație sau din client, așa că nu poți semna.',
  row_locked:
    'Rândul instruirii pe fișă este ținut de o semnătură fără evidență. Scrie-ne, ca să-l deblocăm.',
  already_signed: 'Rubrica era deja semnată pe fișă.',
  locked_field: 'Rubrica fișei este blocată de o semnătură de după ea. Scrie-ne.',
  unknown_fields: 'Fișa nu are rubricile așteptate. Scrie-ne, ca să o refacem.',
  cannot_certify: 'Fișa nu a mai putut fi certificată. Scrie-ne.',
  signer_refused: 'Serviciul de semnare a refuzat fișa. Scrie-ne.',
};

export const statementItemFailures: Record<SignSessionResponseFailedItemReason, string> = {
  ...signingItemFailures,
  sheet_busy: 'Declarația primea în același timp altă semnătură. Pune-o din nou în dosar.',
  slot_not_on_sheet: 'Declarația nu are o rubrică pentru această semnătură. Scrie-ne.',
  missing_sheet_data: 'Declarației îi lipsesc date. Completează-le, apoi pune-o din nou în dosar.',
  pdf_unavailable: 'Declarația nu a putut fi făcută PDF acum. Încearcă din nou mai târziu.',
  template_missing: 'Modelul declarației lipsește. Scrie-ne, ca să-l punem la loc.',
  missing_document_data:
    'Declarației îi lipsesc date. Completează-le, apoi pune-o din nou în dosar.',
  row_locked: 'Declarația este ținută de o semnătură fără evidență. Scrie-ne.',
  already_signed: 'Declarația era deja pusă în dosar.',
  locked_field: 'Declarația este blocată de o semnătură de după ea. Scrie-ne.',
  unknown_fields: 'Declarația nu are rubricile așteptate. Scrie-ne, ca să o refacem.',
  cannot_certify: 'Copia declarației nu a putut fi certificată. Scrie-ne.',
  signer_refused: 'Serviciul de semnare a refuzat declarația. Scrie-ne.',
};

export const reportItemFailures: Record<SignSessionResponseFailedItemReason, string> = {
  ...signingItemFailures,
  request_not_pending:
    'Nu mai aștepta semnătura ta: a fost semnat, semnarea a fost anulată sau raportul s-a modificat.',
  sheet_busy: 'Raportul primea în același timp altă semnătură. Semnează din nou.',
  slot_not_on_sheet: 'Raportul nu are o rubrică pentru această semnătură. Scrie-ne.',
  pdf_unavailable: 'Raportul nu a putut fi făcut PDF acum. Încearcă din nou mai târziu.',
  signer_not_of_client:
    'Nu mai poți semna raportul: nu mai faci parte din organizație sau nu mai ai rolul pentru care ai fost ales.',
  already_signed: 'Rubrica era deja semnată pe raport.',
  locked_field: 'Rubrica raportului este blocată de o semnătură de după ea. Scrie-ne.',
  unknown_fields: 'Raportul nu are rubricile așteptate. Scrie-ne.',
  cannot_certify: 'Raportul nu a mai putut fi certificat. Scrie-ne.',
  signer_refused: 'Serviciul de semnare a refuzat raportul. Scrie-ne.',
};

// The API's limit on one signing session.
export const signingBatchLimit = 30;

export const trainingCount = (count: number) => countOf(count, 'instruire', 'instruiri');
