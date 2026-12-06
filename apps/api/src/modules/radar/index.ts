import { createRouter } from '../../router';
import {
  dismissRadarOrganization,
  getRadarSettings,
  listRadar,
  offerRadarOrganization,
  recordRadarVisit,
  saveRadarSettings,
  undismissRadarOrganization,
} from './handlers';
import {
  dismissRadarOrganizationRoute,
  getRadarSettingsRoute,
  listRadarRoute,
  offerRadarOrganizationRoute,
  recordRadarVisitRoute,
  saveRadarSettingsRoute,
  undismissRadarOrganizationRoute,
} from './routes';

export const radarRouter = createRouter()
  .openapi(listRadarRoute, listRadar)
  .openapi(getRadarSettingsRoute, getRadarSettings)
  .openapi(saveRadarSettingsRoute, saveRadarSettings)
  .openapi(recordRadarVisitRoute, recordRadarVisit)
  .openapi(dismissRadarOrganizationRoute, dismissRadarOrganization)
  .openapi(undismissRadarOrganizationRoute, undismissRadarOrganization)
  .openapi(offerRadarOrganizationRoute, offerRadarOrganization);
