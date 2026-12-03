import { createRouter } from '../../router';
import {
  getClientRiskSheetCopies,
  getClientRiskSheetCopiesPdf,
  getEmployeeRiskSheetCopy,
  getEmployeeRiskSheetCopyPdf,
  getEmployeeRiskSheetCopyWord,
} from './handlers';
import {
  getClientRiskSheetCopiesPdfRoute,
  getClientRiskSheetCopiesRoute,
  getEmployeeRiskSheetCopyPdfRoute,
  getEmployeeRiskSheetCopyRoute,
  getEmployeeRiskSheetCopyWordRoute,
} from './routes';

export const riskSheetCopiesRouter = createRouter()
  .openapi(getEmployeeRiskSheetCopyRoute, getEmployeeRiskSheetCopy)
  .openapi(getEmployeeRiskSheetCopyPdfRoute, getEmployeeRiskSheetCopyPdf)
  .openapi(getEmployeeRiskSheetCopyWordRoute, getEmployeeRiskSheetCopyWord)
  .openapi(getClientRiskSheetCopiesRoute, getClientRiskSheetCopies)
  .openapi(getClientRiskSheetCopiesPdfRoute, getClientRiskSheetCopiesPdf);
