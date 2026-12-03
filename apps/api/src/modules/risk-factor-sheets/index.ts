import { createRouter } from '../../router';
import { getRiskFactorSheet, updateRiskFactorSheet } from './handlers';
import { getRiskFactorSheetRoute, updateRiskFactorSheetRoute } from './routes';

export const riskFactorSheetsRouter = createRouter()
  .openapi(getRiskFactorSheetRoute, getRiskFactorSheet)
  .openapi(updateRiskFactorSheetRoute, updateRiskFactorSheet);
