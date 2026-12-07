import { createRouter } from '../../router';
import {
  deleteWorkAccident,
  deleteWorkAccidentEvidence,
  downloadWorkAccidentEvidence,
  replaceWorkAccidentEvidence,
  uploadWorkAccidentEvidence,
} from './evidence';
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
  updateWorkAccidentTriggers,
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
  updateWorkAccidentTriggersRoute,
  uploadWorkAccidentEvidenceRoute,
} from './routes';

export const workAccidentsRouter = createRouter()
  .openapi(listWorkAccidentsRoute, listWorkAccidents)
  .openapi(createWorkAccidentRoute, createWorkAccident)
  .openapi(getWorkAccidentRoute, getWorkAccident)
  .openapi(updateWorkAccidentRoute, updateWorkAccident)
  .openapi(replaceWorkAccidentCommissionRoute, replaceWorkAccidentCommission)
  .openapi(updateWorkAccidentStepRoute, updateWorkAccidentStep)
  .openapi(updateWorkAccidentTriggersRoute, updateWorkAccidentTriggers)
  .openapi(createWorkAccidentSendingRoute, createWorkAccidentSending)
  .openapi(updateWorkAccidentSendingRoute, updateWorkAccidentSending)
  .openapi(uploadWorkAccidentEvidenceRoute, uploadWorkAccidentEvidence)
  .openapi(replaceWorkAccidentEvidenceRoute, replaceWorkAccidentEvidence)
  .openapi(downloadWorkAccidentEvidenceRoute, downloadWorkAccidentEvidence)
  .openapi(deleteWorkAccidentEvidenceRoute, deleteWorkAccidentEvidence)
  .openapi(closeWorkAccidentRoute, closeWorkAccident)
  .openapi(reopenWorkAccidentRoute, reopenWorkAccident)
  .openapi(deleteWorkAccidentRoute, deleteWorkAccident);
