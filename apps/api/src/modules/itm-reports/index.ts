import { createRouter } from '../../router';
import {
  getItmReport,
  getItmReportFile,
  listItmReports,
  markItmReportSent,
  unmarkItmReportSent,
  updateItmReport,
} from './handlers';
import {
  getItmReportFileRoute,
  getItmReportRoute,
  listItmReportsRoute,
  markItmReportSentRoute,
  unmarkItmReportSentRoute,
  updateItmReportRoute,
} from './routes';

export const itmReportsRouter = createRouter()
  .openapi(listItmReportsRoute, listItmReports)
  .openapi(getItmReportRoute, getItmReport)
  .openapi(updateItmReportRoute, updateItmReport)
  .openapi(markItmReportSentRoute, markItmReportSent)
  .openapi(unmarkItmReportSentRoute, unmarkItmReportSent)
  .openapi(getItmReportFileRoute, getItmReportFile);
