import { createRouter } from '../../router';
import {
  createOrganizationExport,
  getCurrentOrganizationExport,
  getOrganizationExportDownload,
} from './handlers';
import {
  createOrganizationExportRoute,
  getCurrentOrganizationExportRoute,
  getOrganizationExportDownloadRoute,
} from './routes';

export const organizationExportsRouter = createRouter()
  .openapi(getCurrentOrganizationExportRoute, getCurrentOrganizationExport)
  .openapi(createOrganizationExportRoute, createOrganizationExport)
  .openapi(getOrganizationExportDownloadRoute, getOrganizationExportDownload);
