import { createRouter } from '../../router';
import {
  getPortalEmployeeSigningAgreement,
  getPortalEmployeeSigningAgreementLink,
  getPortalSigningAgreement,
  getPortalSigningAgreementLink,
  getPortalSigningAgreementState,
  getSigningAgreement,
  getSigningAgreementLink,
  getSigningAgreementState,
  getSigningAgreementVersionLink,
  listPortalSigningAgreements,
  putSigningAgreementState,
} from './agreement';
import {
  getRecordSignatures,
  listSignerCandidates,
  markPaperSignature,
  voidRecordSignatures,
} from './handlers';
import {
  listClientSignatureRequests,
  listPortalClientSignatureRequests,
  listPortalSignatureRequests,
} from './request-lists';
import {
  createMySigningSessionRoute,
  createPortalSigningSessionRoute,
  getPortalEmployeeSigningAgreementLinkRoute,
  getPortalEmployeeSigningAgreementRoute,
  getPortalSigningAgreementLinkRoute,
  getPortalSigningAgreementRoute,
  getPortalSigningAgreementStateRoute,
  getRecordSignaturesRoute,
  getSigningAgreementLinkRoute,
  getSigningAgreementRoute,
  getSigningAgreementStateRoute,
  getSigningAgreementVersionLinkRoute,
  listClientSignatureRequestsRoute,
  listMySignaturesRoute,
  listPortalClientSignatureRequestsRoute,
  listPortalSignatureRequestsRoute,
  listPortalSigningAgreementsRoute,
  listSignerCandidatesRoute,
  markPaperSignatureRoute,
  putSigningAgreementStateRoute,
  signMySigningSessionRoute,
  signPortalSigningSessionRoute,
  voidRecordSignaturesRoute,
} from './routes';
import {
  createMySigningSession,
  createPortalSigningSession,
  signMySigningSession,
  signPortalSigningSession,
} from './session-signing';
import { listMySignatures } from './signature-list';

export const signingRouter = createRouter()
  .openapi(listSignerCandidatesRoute, listSignerCandidates)
  .openapi(getRecordSignaturesRoute, getRecordSignatures)
  .openapi(markPaperSignatureRoute, markPaperSignature)
  .openapi(voidRecordSignaturesRoute, voidRecordSignatures)
  .openapi(listMySignaturesRoute, listMySignatures)
  .openapi(listClientSignatureRequestsRoute, listClientSignatureRequests)
  .openapi(getSigningAgreementRoute, getSigningAgreement)
  .openapi(getSigningAgreementLinkRoute, getSigningAgreementLink)
  .openapi(getSigningAgreementStateRoute, getSigningAgreementState)
  .openapi(getSigningAgreementVersionLinkRoute, getSigningAgreementVersionLink)
  .openapi(putSigningAgreementStateRoute, putSigningAgreementState)
  .openapi(createMySigningSessionRoute, createMySigningSession)
  .openapi(signMySigningSessionRoute, signMySigningSession)
  .openapi(listPortalSignatureRequestsRoute, listPortalSignatureRequests)
  .openapi(listPortalClientSignatureRequestsRoute, listPortalClientSignatureRequests)
  .openapi(listPortalSigningAgreementsRoute, listPortalSigningAgreements)
  .openapi(getPortalEmployeeSigningAgreementRoute, getPortalEmployeeSigningAgreement)
  .openapi(getPortalEmployeeSigningAgreementLinkRoute, getPortalEmployeeSigningAgreementLink)
  .openapi(getPortalSigningAgreementRoute, getPortalSigningAgreement)
  .openapi(getPortalSigningAgreementLinkRoute, getPortalSigningAgreementLink)
  .openapi(getPortalSigningAgreementStateRoute, getPortalSigningAgreementState)
  .openapi(createPortalSigningSessionRoute, createPortalSigningSession)
  .openapi(signPortalSigningSessionRoute, signPortalSigningSession);
