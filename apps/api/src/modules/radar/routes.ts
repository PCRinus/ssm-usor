import { createRoute } from '@hono/zod-openapi';
import {
  listRadarQuerySchema,
  radarCuiParamsSchema,
  radarListResponseSchema,
  radarOfferResponseSchema,
  radarSettingsSchema,
  saveRadarSettingsRequestSchema,
} from '@ssm-usor/contracts';

import { allowWhileReadOnly } from '../../lib/access';
import { requireAuth } from '../../lib/auth';
import { requireMembership, requireOwner } from '../../lib/membership';
import { authErrors, bearerSecurity, errorContent } from '../../lib/openapi';
import { requireRadar, requireRadarInPlan } from './access';

const radarErrors = {
  ...authErrors,
  403: {
    description:
      'The account is not an owner of an organization, or its plan has no offers (reason `radar_not_in_plan`)',
    content: errorContent,
  },
  404: { description: 'Radar is off in this environment', content: errorContent },
} as const;

const settingsContent = {
  'application/json': { schema: radarSettingsSchema.meta({ id: 'RadarSettings' }) },
};

export const listRadarRoute = createRoute({
  method: 'get',
  path: '/radar',
  operationId: 'listRadar',
  summary: "The organisations in the organization's zone with a live signal",
  description:
    "Owners only, on a plan with offers (ADR 049). Lists live signals in the zone, limited to enabled kinds requested by `kinds` (comma-separated). Organisations with a phone or email come first. Only registrations up to 90 days old qualify without either. Within each group, prospects precede clients and offers. The order is registrations, hiring with at most two known employees, other qualifying hiring or growth, then purchases. Within a priority, a Romanian phone shared by organisations with live qualifying signals ranks lower if there is no email. Distance bands (up to 10 km, up to 30 km, farther, unknown) and recency break ties. `maxKm` keeps those within that distance of the office, leaving out those without a position, and is ignored without an office. `q` matches every term against the name, ignoring diacritics and legal forms, or the CUI. `dismissed=true` lists only the ignored ones instead. An organisation that is already a client or an offer is listed with `existing`. `points` holds every result with a position, not only the page's, up to 2000. `newSince` is `since` when given, else the last visit recorded with `POST /radar/visit`; an item is new when one of its signals was first seen after it. A page records the visit once and sends the `newSince` of its first answer as `since` with every later page and filter, so that what is new stays new while the owner looks.",
  security: bearerSecurity,
  middleware: [
    requireRadar,
    requireAuth,
    requireMembership,
    requireOwner,
    requireRadarInPlan,
  ] as const,
  request: { query: listRadarQuerySchema },
  responses: {
    200: {
      description: 'One page of organisations, the map points and the zone',
      content: {
        'application/json': {
          schema: radarListResponseSchema.meta({ id: 'RadarListResponse' }),
        },
      },
    },
    400: { description: 'Invalid query', content: errorContent },
    ...radarErrors,
  },
});

export const getRadarSettingsRoute = createRoute({
  method: 'get',
  path: '/radar/settings',
  operationId: 'getRadarSettings',
  summary: "The organization's Radar zone and the kinds of signal turned off",
  description:
    "Until an owner saves a zone: the organization's own county and the office at its locality's centre when Radar knows the locality, as they are now; a visit saves no zone. Every kind is on until turned off. An organization without a county has an empty zone until one is saved.",
  security: bearerSecurity,
  middleware: [
    requireRadar,
    requireAuth,
    requireMembership,
    requireOwner,
    requireRadarInPlan,
  ] as const,
  responses: {
    200: { description: 'The zone', content: settingsContent },
    ...radarErrors,
  },
});

export const saveRadarSettingsRoute = createRoute({
  method: 'put',
  path: '/radar/settings',
  operationId: 'saveRadarSettings',
  summary: "Replace the organization's Radar zone and the kinds of signal turned off",
  security: bearerSecurity,
  middleware: [
    requireRadar,
    requireAuth,
    requireMembership,
    requireOwner,
    requireRadarInPlan,
  ] as const,
  request: {
    body: {
      required: true,
      content: {
        'application/json': {
          schema: saveRadarSettingsRequestSchema.meta({ id: 'SaveRadarSettingsRequest' }),
        },
      },
    },
  },
  responses: {
    200: { description: 'The zone as saved', content: settingsContent },
    400: { description: 'Invalid request body', content: errorContent },
    ...radarErrors,
  },
});

export const recordRadarVisitRoute = createRoute({
  method: 'post',
  path: '/radar/visit',
  operationId: 'recordRadarVisit',
  summary: 'Record a visit, from which the next visit counts what is new',
  description:
    'Also for a read-only organization, whose owners still read Radar: it changes nothing of theirs.',
  security: bearerSecurity,
  middleware: [
    requireRadar,
    allowWhileReadOnly,
    requireAuth,
    requireMembership,
    requireOwner,
    requireRadarInPlan,
  ] as const,
  responses: {
    204: { description: 'The visit is recorded' },
    ...radarErrors,
  },
});

export const dismissRadarOrganizationRoute = createRoute({
  method: 'post',
  path: '/radar/{cui}/dismiss',
  operationId: 'dismissRadarOrganization',
  summary: 'Ignore an organisation in Radar',
  description:
    'For every owner of the organization, until undone. Ignoring it again changes nothing.',
  security: bearerSecurity,
  middleware: [
    requireRadar,
    requireAuth,
    requireMembership,
    requireOwner,
    requireRadarInPlan,
  ] as const,
  request: { params: radarCuiParamsSchema },
  responses: {
    204: { description: 'The organisation is ignored' },
    400: { description: 'Invalid path', content: errorContent },
    ...radarErrors,
  },
});

export const undismissRadarOrganizationRoute = createRoute({
  method: 'delete',
  path: '/radar/{cui}/dismiss',
  operationId: 'undismissRadarOrganization',
  summary: 'Stop ignoring an organisation in Radar',
  security: bearerSecurity,
  middleware: [
    requireRadar,
    requireAuth,
    requireMembership,
    requireOwner,
    requireRadarInPlan,
  ] as const,
  request: { params: radarCuiParamsSchema },
  responses: {
    204: { description: 'The organisation is listed again' },
    400: { description: 'Invalid path', content: errorContent },
    ...radarErrors,
  },
});

export const offerRadarOrganizationRoute = createRoute({
  method: 'post',
  path: '/radar/{cui}/offer',
  operationId: 'offerRadarOrganization',
  summary: 'Make an organisation from Radar an offer',
  description:
    'Creates a lead as `POST /clients` does, with the name, CUI, county, locality, address, CAEN and published phone and email Radar holds. A detail that a lead does not accept as it is, such as a phone too long, is left empty.',
  security: bearerSecurity,
  middleware: [
    requireRadar,
    requireAuth,
    requireMembership,
    requireOwner,
    requireRadarInPlan,
  ] as const,
  request: { params: radarCuiParamsSchema },
  responses: {
    201: {
      description: 'The lead',
      content: {
        'application/json': {
          schema: radarOfferResponseSchema.meta({ id: 'RadarOfferResponse' }),
        },
      },
    },
    400: { description: 'Invalid path', content: errorContent },
    ...radarErrors,
    404: {
      description: 'Radar is off in this environment, or knows no organisation with this CUI',
      content: errorContent,
    },
    409: {
      description:
        'The CUI is already a client (`cui_taken`), an archived client (`cui_taken_by_archived`) or an offer (`cui_taken_by_lead`) of the organization; `clientId` names it',
      content: errorContent,
    },
    422: {
      description: "The organisation's name or CUI as Radar holds them do not fit an offer",
      content: errorContent,
    },
  },
});
