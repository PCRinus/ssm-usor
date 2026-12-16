import { createRoute, z } from '@hono/zod-openapi';
import {
  clientDocumentDetailsResponseSchema,
  documentBrandingSchema,
  organizationAuthorizationsResponseSchema,
  organizationCompanyDetailsResponseSchema,
  responsiblePersonListResponseSchema,
  responsiblePersonRequestSchema,
  responsiblePersonResponseSchema,
  updateClientDocumentDetailsRequestSchema,
  updateDocumentBrandingRequestSchema,
  updateOrganizationAuthorizationsRequestSchema,
  updateOrganizationCompanyDetailsRequestSchema,
  workplaceListResponseSchema,
  workplaceRequestSchema,
  workplaceResponseSchema,
} from '@ssm-usor/contracts';

import { requireAuth } from '../../lib/auth';
import { requireMembership, requireOwner } from '../../lib/membership';
import {
  bearerSecurity,
  clientNotFoundResponse,
  clientParams,
  errorContent,
  membershipErrors,
  ownerErrors,
} from '../../lib/openapi';

const workplaceParams = clientParams.extend({ workplaceId: z.uuid() });
const responsiblePersonParams = clientParams.extend({ responsiblePersonId: z.uuid() });

const companyDetailsContent = {
  'application/json': {
    schema: organizationCompanyDetailsResponseSchema.meta({
      id: 'OrganizationCompanyDetailsResponse',
    }),
  },
};
const authorizationsContent = {
  'application/json': {
    schema: organizationAuthorizationsResponseSchema.meta({
      id: 'OrganizationAuthorizationsResponse',
    }),
  },
};
const brandingContent = {
  'application/json': {
    schema: documentBrandingSchema.meta({ id: 'DocumentBrandingResponse' }),
  },
};
const documentDetailsContent = {
  'application/json': {
    schema: clientDocumentDetailsResponseSchema.meta({ id: 'ClientDocumentDetailsResponse' }),
  },
};
const workplaceContent = {
  'application/json': { schema: workplaceResponseSchema.meta({ id: 'WorkplaceResponse' }) },
};
const workplaceBody = {
  required: true,
  content: {
    'application/json': { schema: workplaceRequestSchema.meta({ id: 'WorkplaceRequest' }) },
  },
};
const responsiblePersonContent = {
  'application/json': {
    schema: responsiblePersonResponseSchema.meta({ id: 'ResponsiblePersonResponse' }),
  },
};
const responsiblePersonBody = {
  required: true,
  content: {
    'application/json': {
      schema: responsiblePersonRequestSchema.meta({ id: 'ResponsiblePersonRequest' }),
    },
  },
};

export const getOrganizationCompanyDetailsRoute = createRoute({
  method: 'get',
  path: '/organization/company-details',
  operationId: 'getOrganizationCompanyDetails',
  summary: 'Read what documents print about the organization as a company',
  description:
    'Its name, registration, VAT status, registered office with postal code, phone, e-mail, legal representative and bank account. Any member reads them. All optional; generating a document or a contract is what asks for them.',
  security: bearerSecurity,
  middleware: [requireAuth, requireMembership] as const,
  responses: {
    200: { description: 'The company details', content: companyDetailsContent },
    ...membershipErrors,
  },
});

export const updateOrganizationCompanyDetailsRoute = createRoute({
  method: 'put',
  path: '/organization/company-details',
  operationId: 'updateOrganizationCompanyDetails',
  summary: 'Replace what documents print about the organization as a company',
  description:
    'Owners only. A field left out or null is cleared. The IBAN is taken with or without spaces, checked, and stored without them.',
  security: bearerSecurity,
  middleware: [requireAuth, requireMembership, requireOwner] as const,
  request: {
    body: {
      required: true,
      content: {
        'application/json': {
          schema: updateOrganizationCompanyDetailsRequestSchema.meta({
            id: 'UpdateOrganizationCompanyDetailsRequest',
          }),
        },
      },
    },
  },
  responses: {
    200: { description: 'The company details after the change', content: companyDetailsContent },
    400: { description: 'Invalid request body', content: errorContent },
    ...ownerErrors,
  },
});

export const getOrganizationAuthorizationsRoute = createRoute({
  method: 'get',
  path: '/organization/authorizations',
  operationId: 'getOrganizationAuthorizations',
  summary: "Read the organization's authorizations",
  description:
    'The certificate of authorization, the fire-safety technician, the risk evaluator and the head of the external service. Any member reads them. All optional; generating a contract is what asks for them.',
  security: bearerSecurity,
  middleware: [requireAuth, requireMembership] as const,
  responses: {
    200: { description: 'The authorizations', content: authorizationsContent },
    ...membershipErrors,
  },
});

export const updateOrganizationAuthorizationsRoute = createRoute({
  method: 'put',
  path: '/organization/authorizations',
  operationId: 'updateOrganizationAuthorizations',
  summary: "Replace the organization's authorizations",
  description:
    'Owners only. A field left out or null is cleared. The head of the service can be linked to a member of the organization, and keeps a name either way.',
  security: bearerSecurity,
  middleware: [requireAuth, requireMembership, requireOwner] as const,
  request: {
    body: {
      required: true,
      content: {
        'application/json': {
          schema: updateOrganizationAuthorizationsRequestSchema.meta({
            id: 'UpdateOrganizationAuthorizationsRequest',
          }),
        },
      },
    },
  },
  responses: {
    200: { description: 'The authorizations after the change', content: authorizationsContent },
    400: { description: 'Invalid request body', content: errorContent },
    ...ownerErrors,
  },
});

export const getDocumentBrandingRoute = createRoute({
  method: 'get',
  path: '/organization/document-branding',
  operationId: 'getDocumentBranding',
  summary: 'Read whether generated documents carry the SSM Ușor line',
  description:
    'Any member reads it. `showsBranding` is what the next document prints: always true on a plan without the choice, which `canHideBranding` says.',
  security: bearerSecurity,
  middleware: [requireAuth, requireMembership] as const,
  responses: {
    200: { description: 'What the documents carry', content: brandingContent },
    ...membershipErrors,
  },
});

export const updateDocumentBrandingRoute = createRoute({
  method: 'put',
  path: '/organization/document-branding',
  operationId: 'updateDocumentBranding',
  summary: 'Show or hide the SSM Ușor line in generated documents',
  description:
    'Owners only. Documents generated from then on follow it; the ones already generated keep their line. Answers 403 with `branding_not_in_plan` on a plan without the choice.',
  security: bearerSecurity,
  middleware: [requireAuth, requireMembership, requireOwner] as const,
  request: {
    body: {
      required: true,
      content: {
        'application/json': {
          schema: updateDocumentBrandingRequestSchema.meta({ id: 'UpdateDocumentBrandingRequest' }),
        },
      },
    },
  },
  responses: {
    200: { description: 'What the documents carry after the change', content: brandingContent },
    400: { description: 'Invalid request body', content: errorContent },
    ...ownerErrors,
  },
});

export const getClientDocumentDetailsRoute = createRoute({
  method: 'get',
  path: '/clients/{clientId}/document-details',
  operationId: 'getClientDocumentDetails',
  summary: "Read the representative's role and the training schedule of a client",
  security: bearerSecurity,
  middleware: [requireAuth, requireMembership] as const,
  request: { params: clientParams },
  responses: {
    200: { description: 'The document details', content: documentDetailsContent },
    400: { description: 'Invalid path', content: errorContent },
    404: clientNotFoundResponse,
    ...membershipErrors,
  },
});

export const updateClientDocumentDetailsRoute = createRoute({
  method: 'patch',
  path: '/clients/{clientId}/document-details',
  operationId: 'updateClientDocumentDetails',
  summary: 'Change the representative and the training schedule of a client',
  description:
    "Changes only the fields sent: a field left out stays as saved, and null clears it. At least one field is sent. The two days are sent together, and so are a category's interval and its not-applicable choice. Each staff category has a training interval, an explicit not-applicable choice, or an undecided blank. An interval outside the list the app offers for its category is refused, even the one already saved. The first month and the days say when in the year trainings fall.",
  security: bearerSecurity,
  middleware: [requireAuth, requireMembership] as const,
  request: {
    params: clientParams,
    body: {
      required: true,
      content: {
        'application/json': {
          schema: updateClientDocumentDetailsRequestSchema.meta({
            id: 'UpdateClientDocumentDetailsRequest',
          }),
        },
      },
    },
  },
  responses: {
    200: { description: 'The document details after the change', content: documentDetailsContent },
    400: { description: 'Invalid path or request body', content: errorContent },
    404: clientNotFoundResponse,
    ...membershipErrors,
  },
});

export const listWorkplacesRoute = createRoute({
  method: 'get',
  path: '/clients/{clientId}/workplaces',
  operationId: 'listWorkplaces',
  summary: "List a client's workplaces",
  description:
    'The registered office first, then by name. Archived workplaces are not listed. Each carries how many current employees work there, and the list how many current employees have no workplace.',
  security: bearerSecurity,
  middleware: [requireAuth, requireMembership] as const,
  request: { params: clientParams },
  responses: {
    200: {
      description: 'The workplaces',
      content: {
        'application/json': {
          schema: workplaceListResponseSchema.meta({ id: 'WorkplaceListResponse' }),
        },
      },
    },
    400: { description: 'Invalid path', content: errorContent },
    404: clientNotFoundResponse,
    ...membershipErrors,
  },
});

export const createWorkplaceRoute = createRoute({
  method: 'post',
  path: '/clients/{clientId}/workplaces',
  operationId: 'createWorkplace',
  summary: 'Add a workplace to a client',
  security: bearerSecurity,
  middleware: [requireAuth, requireMembership] as const,
  request: { params: clientParams, body: workplaceBody },
  responses: {
    201: { description: 'The created workplace', content: workplaceContent },
    400: { description: 'Invalid path or request body', content: errorContent },
    404: clientNotFoundResponse,
    409: {
      description:
        'The client is archived (reason `client_archived`), or it already has a registered office',
      content: errorContent,
    },
    ...membershipErrors,
  },
});

export const updateWorkplaceRoute = createRoute({
  method: 'put',
  path: '/clients/{clientId}/workplaces/{workplaceId}',
  operationId: 'updateWorkplace',
  summary: 'Replace a workplace',
  description:
    'Every field is replaced but those of the risk-factor sheets (`sanitaryFacilities` to `roomHeightM`, ADR 048): one left out keeps its answer, and null clears it.',
  security: bearerSecurity,
  middleware: [requireAuth, requireMembership] as const,
  request: { params: workplaceParams, body: workplaceBody },
  responses: {
    200: { description: 'The workplace after the change', content: workplaceContent },
    400: { description: 'Invalid path or request body', content: errorContent },
    404: { description: 'The workplace does not exist under this client', content: errorContent },
    409: {
      description:
        'The client is archived (reason `client_archived`), or it already has a registered office',
      content: errorContent,
    },
    ...membershipErrors,
  },
});

export const archiveWorkplaceRoute = createRoute({
  method: 'delete',
  path: '/clients/{clientId}/workplaces/{workplaceId}',
  operationId: 'archiveWorkplace',
  summary: 'Archive a workplace',
  description: 'A soft delete: the row stays, and lists and documents leave it out.',
  security: bearerSecurity,
  middleware: [requireAuth, requireMembership] as const,
  request: { params: workplaceParams },
  responses: {
    204: { description: 'Archived' },
    400: { description: 'Invalid path', content: errorContent },
    404: { description: 'The workplace does not exist under this client', content: errorContent },
    ...membershipErrors,
  },
});

export const listResponsiblePersonsRoute = createRoute({
  method: 'get',
  path: '/clients/{clientId}/responsible-persons',
  operationId: 'listResponsiblePersons',
  summary: 'List the people a client designates by decision',
  description: 'By name. Archived rows are not listed.',
  security: bearerSecurity,
  middleware: [requireAuth, requireMembership] as const,
  request: { params: clientParams },
  responses: {
    200: {
      description: 'The responsible persons',
      content: {
        'application/json': {
          schema: responsiblePersonListResponseSchema.meta({
            id: 'ResponsiblePersonListResponse',
          }),
        },
      },
    },
    400: { description: 'Invalid path', content: errorContent },
    404: clientNotFoundResponse,
    ...membershipErrors,
  },
});

export const createResponsiblePersonRoute = createRoute({
  method: 'post',
  path: '/clients/{clientId}/responsible-persons',
  operationId: 'createResponsiblePerson',
  summary: 'Add a responsible person to a client',
  description:
    "A name, a job title, and one or more roles. `employeeId` is optional, since the administrator is often designated without being an employee, except for a workers' representative. `workplaceId` ties the person to one active workplace of the client; null means every workplace.",
  security: bearerSecurity,
  middleware: [requireAuth, requireMembership] as const,
  request: { params: clientParams, body: responsiblePersonBody },
  responses: {
    201: { description: 'The created responsible person', content: responsiblePersonContent },
    400: {
      description: 'Invalid path or body, or an employee or a workplace that is not of this client',
      content: errorContent,
    },
    404: clientNotFoundResponse,
    409: {
      description:
        "The client is archived (reason `client_archived`), the employee is already a responsible person, or a workers' representative is the client's legal representative",
      content: errorContent,
    },
    ...membershipErrors,
  },
});

export const updateResponsiblePersonRoute = createRoute({
  method: 'put',
  path: '/clients/{clientId}/responsible-persons/{responsiblePersonId}',
  operationId: 'updateResponsiblePerson',
  summary: 'Replace a responsible person',
  security: bearerSecurity,
  middleware: [requireAuth, requireMembership] as const,
  request: { params: responsiblePersonParams, body: responsiblePersonBody },
  responses: {
    200: {
      description: 'The responsible person after the change',
      content: responsiblePersonContent,
    },
    400: {
      description: 'Invalid path or body, or an employee or a workplace that is not of this client',
      content: errorContent,
    },
    404: {
      description: 'The responsible person does not exist under this client',
      content: errorContent,
    },
    409: {
      description:
        "The client is archived (reason `client_archived`), the employee is already a responsible person, or a workers' representative is the client's legal representative",
      content: errorContent,
    },
    ...membershipErrors,
  },
});

export const archiveResponsiblePersonRoute = createRoute({
  method: 'delete',
  path: '/clients/{clientId}/responsible-persons/{responsiblePersonId}',
  operationId: 'archiveResponsiblePerson',
  summary: 'Archive a responsible person',
  description: 'A soft delete: the row stays, and lists and documents leave it out.',
  security: bearerSecurity,
  middleware: [requireAuth, requireMembership] as const,
  request: { params: responsiblePersonParams },
  responses: {
    204: { description: 'Archived' },
    400: { description: 'Invalid path', content: errorContent },
    404: {
      description: 'The responsible person does not exist under this client',
      content: errorContent,
    },
    ...membershipErrors,
  },
});
