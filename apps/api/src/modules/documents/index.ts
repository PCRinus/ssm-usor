import { createRouter } from '../../router';
import {
  attachDocumentSignedCopy,
  confirmDocumentSignedCopy,
  deleteDocumentDraft,
  generateClientDocuments,
  getClientDocumentJob,
  getCurrentClientDocumentJob,
  getDocumentAnnex,
  getDocumentArchive,
  getDocumentDownload,
  getDocumentReadiness,
  getDocumentsBehindSummary,
  getDocumentWord,
  getRegenerationJob,
  issueDocument,
  listClientDocuments,
  listDocumentsBehind,
  printDocument,
  regenerateDocument,
  removeDocumentSignedCopy,
  saveDocumentDraftFile,
  startClientDocumentJob,
  startDocumentDraft,
  startDocumentRegeneration,
  startSetRegeneration,
} from './handlers';
import {
  attachDocumentSignedCopyRoute,
  confirmDocumentSignedCopyRoute,
  deleteDocumentDraftRoute,
  generateClientDocumentsRoute,
  getClientDocumentJobRoute,
  getCurrentClientDocumentJobRoute,
  getDocumentAnnexRoute,
  getDocumentArchiveRoute,
  getDocumentDownloadRoute,
  getDocumentReadinessRoute,
  getDocumentsBehindSummaryRoute,
  getDocumentWordRoute,
  getRegenerationJobRoute,
  issueDocumentRoute,
  listClientDocumentsRoute,
  listDocumentsBehindRoute,
  printDocumentRoute,
  regenerateDocumentRoute,
  removeDocumentSignedCopyRoute,
  saveDocumentDraftFileRoute,
  startClientDocumentJobRoute,
  startDocumentDraftRoute,
  startDocumentRegenerationRoute,
  startSetRegenerationRoute,
} from './routes';

export const documentsRouter = createRouter()
  // Before the routes of one document: `/documents/behind/regenerate` would otherwise be
  // taken for `/documents/{documentId}/regenerate` and refused as an invalid id.
  .openapi(listDocumentsBehindRoute, listDocumentsBehind)
  .openapi(getDocumentsBehindSummaryRoute, getDocumentsBehindSummary)
  .openapi(startDocumentRegenerationRoute, startDocumentRegeneration)
  .openapi(startSetRegenerationRoute, startSetRegeneration)
  .openapi(getRegenerationJobRoute, getRegenerationJob)
  .openapi(getDocumentReadinessRoute, getDocumentReadiness)
  .openapi(listClientDocumentsRoute, listClientDocuments)
  .openapi(generateClientDocumentsRoute, generateClientDocuments)
  .openapi(startClientDocumentJobRoute, startClientDocumentJob)
  .openapi(getCurrentClientDocumentJobRoute, getCurrentClientDocumentJob)
  .openapi(getClientDocumentJobRoute, getClientDocumentJob)
  .openapi(getDocumentArchiveRoute, getDocumentArchive)
  .openapi(getDocumentDownloadRoute, getDocumentDownload)
  .openapi(getDocumentWordRoute, getDocumentWord)
  .openapi(getDocumentAnnexRoute, getDocumentAnnex)
  .openapi(regenerateDocumentRoute, regenerateDocument)
  .openapi(issueDocumentRoute, issueDocument)
  .openapi(startDocumentDraftRoute, startDocumentDraft)
  .openapi(deleteDocumentDraftRoute, deleteDocumentDraft)
  .openapi(saveDocumentDraftFileRoute, saveDocumentDraftFile)
  .openapi(printDocumentRoute, printDocument)
  .openapi(attachDocumentSignedCopyRoute, attachDocumentSignedCopy)
  .openapi(confirmDocumentSignedCopyRoute, confirmDocumentSignedCopy)
  .openapi(removeDocumentSignedCopyRoute, removeDocumentSignedCopy);
