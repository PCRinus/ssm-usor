import type { RouteHandler } from '@hono/zod-openapi';

import type { ApiEnv } from '../../lib/env';
import { ApiError } from '../../lib/errors';
import type {
  createOrganizationExportRoute,
  getCurrentOrganizationExportRoute,
  getOrganizationExportDownloadRoute,
} from './routes';

const notImplemented = () =>
  new ApiError('not_implemented', undefined, undefined, 'not_implemented');

export const getCurrentOrganizationExport: RouteHandler<
  typeof getCurrentOrganizationExportRoute,
  ApiEnv
> = () => {
  throw notImplemented();
};

export const createOrganizationExport: RouteHandler<
  typeof createOrganizationExportRoute,
  ApiEnv
> = () => {
  throw notImplemented();
};

export const getOrganizationExportDownload: RouteHandler<
  typeof getOrganizationExportDownloadRoute,
  ApiEnv
> = () => {
  throw notImplemented();
};
