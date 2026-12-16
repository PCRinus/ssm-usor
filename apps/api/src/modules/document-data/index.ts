import { createRouter } from '../../router';
import {
  archiveResponsiblePerson,
  archiveWorkplace,
  createResponsiblePerson,
  createWorkplace,
  getClientDocumentDetails,
  getDocumentBranding,
  getOrganizationAuthorizations,
  getOrganizationCompanyDetails,
  listResponsiblePersons,
  listWorkplaces,
  updateClientDocumentDetails,
  updateDocumentBranding,
  updateOrganizationAuthorizations,
  updateOrganizationCompanyDetails,
  updateResponsiblePerson,
  updateWorkplace,
} from './handlers';
import {
  archiveResponsiblePersonRoute,
  archiveWorkplaceRoute,
  createResponsiblePersonRoute,
  createWorkplaceRoute,
  getClientDocumentDetailsRoute,
  getDocumentBrandingRoute,
  getOrganizationAuthorizationsRoute,
  getOrganizationCompanyDetailsRoute,
  listResponsiblePersonsRoute,
  listWorkplacesRoute,
  updateClientDocumentDetailsRoute,
  updateDocumentBrandingRoute,
  updateOrganizationAuthorizationsRoute,
  updateOrganizationCompanyDetailsRoute,
  updateResponsiblePersonRoute,
  updateWorkplaceRoute,
} from './routes';

export const documentDataRouter = createRouter()
  .openapi(getOrganizationCompanyDetailsRoute, getOrganizationCompanyDetails)
  .openapi(updateOrganizationCompanyDetailsRoute, updateOrganizationCompanyDetails)
  .openapi(getOrganizationAuthorizationsRoute, getOrganizationAuthorizations)
  .openapi(updateOrganizationAuthorizationsRoute, updateOrganizationAuthorizations)
  .openapi(getDocumentBrandingRoute, getDocumentBranding)
  .openapi(updateDocumentBrandingRoute, updateDocumentBranding)
  .openapi(getClientDocumentDetailsRoute, getClientDocumentDetails)
  .openapi(updateClientDocumentDetailsRoute, updateClientDocumentDetails)
  .openapi(listWorkplacesRoute, listWorkplaces)
  .openapi(createWorkplaceRoute, createWorkplace)
  .openapi(updateWorkplaceRoute, updateWorkplace)
  .openapi(archiveWorkplaceRoute, archiveWorkplace)
  .openapi(listResponsiblePersonsRoute, listResponsiblePersons)
  .openapi(createResponsiblePersonRoute, createResponsiblePerson)
  .openapi(updateResponsiblePersonRoute, updateResponsiblePerson)
  .openapi(archiveResponsiblePersonRoute, archiveResponsiblePerson);
