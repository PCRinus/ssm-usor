import { createRouter } from '../../router';
import {
  discardWorkAccidentDocumentDraft,
  downloadWorkAccidentDocument,
  generateWorkAccidentDocument,
  getWorkAccidentDocumentWord,
  issueWorkAccidentDocument,
  listWorkAccidentDocuments,
  printWorkAccidentDocument,
  saveWorkAccidentDocumentWord,
  startWorkAccidentDocumentDraft,
} from './document-handlers';
import {
  discardWorkAccidentDocumentDraftRoute,
  downloadWorkAccidentDocumentRoute,
  generateWorkAccidentDocumentRoute,
  getWorkAccidentDocumentWordRoute,
  issueWorkAccidentDocumentRoute,
  listWorkAccidentDocumentsRoute,
  printWorkAccidentDocumentRoute,
  saveWorkAccidentDocumentWordRoute,
  startWorkAccidentDocumentDraftRoute,
} from './document-routes';
import {
  deleteWorkAccident,
  deleteWorkAccidentEvidence,
  downloadWorkAccidentEvidence,
  replaceWorkAccidentEvidence,
  uploadWorkAccidentEvidence,
} from './evidence';
import { getWorkAccidentFiam, saveWorkAccidentFiam } from './fiam-handlers';
import { getWorkAccidentFiamRoute, saveWorkAccidentFiamRoute } from './fiam-routes';
import {
  closeWorkAccident,
  createWorkAccident,
  createWorkAccidentSending,
  getWorkAccident,
  listWorkAccidents,
  reopenWorkAccident,
  replaceWorkAccidentCommission,
  updateWorkAccident,
  updateWorkAccidentSending,
  updateWorkAccidentStep,
} from './handlers';
import {
  closeWorkAccidentRoute,
  createWorkAccidentRoute,
  createWorkAccidentSendingRoute,
  deleteWorkAccidentEvidenceRoute,
  deleteWorkAccidentRoute,
  downloadWorkAccidentEvidenceRoute,
  getWorkAccidentRoute,
  listWorkAccidentsRoute,
  reopenWorkAccidentRoute,
  replaceWorkAccidentCommissionRoute,
  replaceWorkAccidentEvidenceRoute,
  updateWorkAccidentRoute,
  updateWorkAccidentSendingRoute,
  updateWorkAccidentStepRoute,
  uploadWorkAccidentEvidenceRoute,
} from './routes';
import {
  getWorkAccidentStatementFileRoute,
  listWorkAccidentStatementsRoute,
  recordPaperWorkAccidentStatementRoute,
  requestWorkAccidentStatementsRoute,
  resendWorkAccidentStatementRoute,
  uploadPaperOriginalRoute,
  voidWorkAccidentStatementRoute,
} from './statement-routes';
import {
  getWorkAccidentStatementFileLink,
  listWorkAccidentStatements,
  recordPaperWorkAccidentStatement,
  requestWorkAccidentStatements,
  resendWorkAccidentStatement,
  uploadPaperOriginal,
  voidWorkAccidentStatement,
} from './statements';

export const workAccidentsRouter = createRouter()
  .openapi(listWorkAccidentDocumentsRoute, listWorkAccidentDocuments)
  .openapi(generateWorkAccidentDocumentRoute, generateWorkAccidentDocument)
  .openapi(getWorkAccidentDocumentWordRoute, getWorkAccidentDocumentWord)
  .openapi(saveWorkAccidentDocumentWordRoute, saveWorkAccidentDocumentWord)
  .openapi(printWorkAccidentDocumentRoute, printWorkAccidentDocument)
  .openapi(downloadWorkAccidentDocumentRoute, downloadWorkAccidentDocument)
  .openapi(issueWorkAccidentDocumentRoute, issueWorkAccidentDocument)
  .openapi(discardWorkAccidentDocumentDraftRoute, discardWorkAccidentDocumentDraft)
  .openapi(startWorkAccidentDocumentDraftRoute, startWorkAccidentDocumentDraft)
  .openapi(getWorkAccidentFiamRoute, getWorkAccidentFiam)
  .openapi(saveWorkAccidentFiamRoute, saveWorkAccidentFiam)
  .openapi(listWorkAccidentsRoute, listWorkAccidents)
  .openapi(createWorkAccidentRoute, createWorkAccident)
  .openapi(getWorkAccidentRoute, getWorkAccident)
  .openapi(updateWorkAccidentRoute, updateWorkAccident)
  .openapi(replaceWorkAccidentCommissionRoute, replaceWorkAccidentCommission)
  .openapi(updateWorkAccidentStepRoute, updateWorkAccidentStep)
  .openapi(createWorkAccidentSendingRoute, createWorkAccidentSending)
  .openapi(updateWorkAccidentSendingRoute, updateWorkAccidentSending)
  .openapi(uploadWorkAccidentEvidenceRoute, uploadWorkAccidentEvidence)
  .openapi(replaceWorkAccidentEvidenceRoute, replaceWorkAccidentEvidence)
  .openapi(downloadWorkAccidentEvidenceRoute, downloadWorkAccidentEvidence)
  .openapi(deleteWorkAccidentEvidenceRoute, deleteWorkAccidentEvidence)
  .openapi(closeWorkAccidentRoute, closeWorkAccident)
  .openapi(reopenWorkAccidentRoute, reopenWorkAccident)
  .openapi(deleteWorkAccidentRoute, deleteWorkAccident)
  .openapi(listWorkAccidentStatementsRoute, listWorkAccidentStatements)
  .openapi(requestWorkAccidentStatementsRoute, requestWorkAccidentStatements)
  .openapi(recordPaperWorkAccidentStatementRoute, recordPaperWorkAccidentStatement)
  .openapi(resendWorkAccidentStatementRoute, resendWorkAccidentStatement)
  .openapi(voidWorkAccidentStatementRoute, voidWorkAccidentStatement)
  .openapi(uploadPaperOriginalRoute, uploadPaperOriginal)
  .openapi(getWorkAccidentStatementFileRoute, getWorkAccidentStatementFileLink);
