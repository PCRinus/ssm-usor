import { z } from 'zod';

import {
  type AuthLimit,
  type AuthLimitRefusal,
  authLimitRefusalPath,
  authLimits,
  type AuthLimitSurface,
  authLimitSurfaces,
} from './auth-limit-constants';

export {
  type AuthLimit,
  type AuthLimitRefusal,
  authLimitRefusalPath,
  authLimits,
  type AuthLimitSurface,
  authLimitSurfaces,
};

export const authLimitSchema = z.enum(authLimits);

export const authLimitSurfaceSchema = z.enum(authLimitSurfaces);

export const authLimitRefusalSchema = z.strictObject({
  limit: authLimitSchema,
  surface: authLimitSurfaceSchema,
});
