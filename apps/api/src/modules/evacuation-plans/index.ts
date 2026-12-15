import { createRouter } from '../../router';
import {
  deleteEvacuationPlan,
  getEvacuationPlan,
  getEvacuationPlanPdf,
  listEvacuationPlans,
  saveEvacuationPlan,
} from './handlers';
import {
  deleteEvacuationPlanRoute,
  getEvacuationPlanPdfRoute,
  getEvacuationPlanRoute,
  listEvacuationPlansRoute,
  saveEvacuationPlanRoute,
} from './routes';

export const evacuationPlansRouter = createRouter()
  .openapi(listEvacuationPlansRoute, listEvacuationPlans)
  .openapi(getEvacuationPlanRoute, getEvacuationPlan)
  .openapi(saveEvacuationPlanRoute, saveEvacuationPlan)
  .openapi(deleteEvacuationPlanRoute, deleteEvacuationPlan)
  .openapi(getEvacuationPlanPdfRoute, getEvacuationPlanPdf);
