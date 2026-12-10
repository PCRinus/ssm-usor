import { createRouter } from '../../router';
import {
  getItmReport,
  getItmReportFile,
  getItmReportSigningProposals,
  getSignedItmReportFile,
  listItmReports,
  markItmReportSent,
  startItmReportSigningHandler,
  unmarkItmReportSent,
  updateItmReport,
} from './handlers';
import {
  getItmReportFileRoute,
  getItmReportRoute,
  getItmReportSigningProposalsRoute,
  getSignedItmReportFileRoute,
  listItmReportsRoute,
  markItmReportSentRoute,
  startItmReportSigningRoute,
  unmarkItmReportSentRoute,
  updateItmReportRoute,
} from './routes';

export const itmReportsRouter = createRouter()
  .openapi(listItmReportsRoute, listItmReports)
  .openapi(getItmReportRoute, getItmReport)
  .openapi(updateItmReportRoute, updateItmReport)
  .openapi(markItmReportSentRoute, markItmReportSent)
  .openapi(unmarkItmReportSentRoute, unmarkItmReportSent)
  .openapi(getItmReportFileRoute, getItmReportFile)
  .openapi(getItmReportSigningProposalsRoute, getItmReportSigningProposals)
  .openapi(startItmReportSigningRoute, startItmReportSigningHandler)
  .openapi(getSignedItmReportFileRoute, getSignedItmReportFile);
