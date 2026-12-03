import { createRouter } from '../../router';
import {
  acceptRiskSheetSuggestion,
  dismissRiskSheetSuggestion,
  getRiskFactorSheet,
  restoreRiskSheetSuggestion,
  updateRiskFactorSheet,
} from './handlers';
import {
  acceptRiskSheetSuggestionRoute,
  dismissRiskSheetSuggestionRoute,
  getRiskFactorSheetRoute,
  restoreRiskSheetSuggestionRoute,
  updateRiskFactorSheetRoute,
} from './routes';

export const riskFactorSheetsRouter = createRouter()
  .openapi(getRiskFactorSheetRoute, getRiskFactorSheet)
  .openapi(updateRiskFactorSheetRoute, updateRiskFactorSheet)
  .openapi(acceptRiskSheetSuggestionRoute, acceptRiskSheetSuggestion)
  .openapi(dismissRiskSheetSuggestionRoute, dismissRiskSheetSuggestion)
  .openapi(restoreRiskSheetSuggestionRoute, restoreRiskSheetSuggestion);
