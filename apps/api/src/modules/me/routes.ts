import { createRoute, z } from '@hono/zod-openapi';
import {
  analyticsChoicesSchema,
  analyticsPurposeSchema,
  meResponseSchema,
  pendingInvitationListResponseSchema,
  profileSchema,
  setAnalyticsChoiceRequestSchema,
  supportIdentitySchema,
  twoFactorRecoverRequestSchema,
  twoFactorRecoverResponseSchema,
  twoFactorRecoveryCodesResponseSchema,
  twoFactorRecoveryStatusSchema,
  updateProfileRequestSchema,
} from '@ssm-usor/contracts';

import { requireAuth } from '../../lib/auth';
import { refuseDuringImpersonation } from '../../lib/impersonation';
import { authErrors, bearerSecurity, errorContent } from '../../lib/openapi';

export const meRoute = createRoute({
  method: 'get',
  path: '/me',
  operationId: 'getMe',
  summary: 'Get the authenticated user, their profile, and their organization',
  description:
    'Answers for an account without a membership too, with `membership: null`, so the SPA can tell that apart from a failure.',
  security: bearerSecurity,
  middleware: [requireAuth] as const,
  responses: {
    200: {
      description: 'Verified user identity with profile and membership',
      content: { 'application/json': { schema: meResponseSchema.meta({ id: 'MeResponse' }) } },
    },
    ...authErrors,
  },
});

export const endMyImpersonationRoute = createRoute({
  method: 'delete',
  path: '/me/impersonation',
  operationId: 'endMyImpersonation',
  summary: "End the platform admin's active impersonation",
  description:
    "For the banner of the member app, with the admin's own token past the second factor (ADR 038). Answers `204` when no impersonation is active too. An impersonation starts only in the admin app.",
  security: bearerSecurity,
  middleware: [requireAuth] as const,
  responses: {
    204: { description: 'No impersonation is active any more' },
    403: {
      description: 'The caller is not a platform admin past the second factor',
      content: errorContent,
    },
    ...authErrors,
  },
});

export const supportIdentityRoute = createRoute({
  method: 'get',
  path: '/me/support-identity',
  operationId: 'getSupportIdentity',
  summary: 'Get the signed identity for the authenticated user in PostHog Support',
  security: bearerSecurity,
  middleware: [requireAuth] as const,
  responses: {
    200: {
      description: 'The caller ID and its server-generated signature',
      content: {
        'application/json': { schema: supportIdentitySchema.meta({ id: 'SupportIdentity' }) },
      },
    },
    ...authErrors,
  },
});

export const updateProfileRoute = createRoute({
  method: 'patch',
  path: '/me/profile',
  operationId: 'updateProfile',
  summary: "Change the authenticated user's name",
  description: 'Creates the profile when the account has none yet.',
  security: bearerSecurity,
  middleware: [requireAuth] as const,
  request: {
    body: {
      required: true,
      content: {
        'application/json': {
          schema: updateProfileRequestSchema.meta({ id: 'UpdateProfileRequest' }),
        },
      },
    },
  },
  responses: {
    200: {
      description: 'The saved profile',
      content: { 'application/json': { schema: profileSchema.meta({ id: 'ProfileResponse' }) } },
    },
    400: { description: 'Invalid request body', content: errorContent },
    ...authErrors,
  },
});

export const setMyAnalyticsChoiceRoute = createRoute({
  method: 'put',
  path: '/me/analytics-choices/{purpose}',
  operationId: 'setMyAnalyticsChoice',
  summary: 'Grant, refuse or withdraw usage analytics or session replay in the app',
  description:
    "Each change is kept with its notice version and time (ADR 056); sending the choice in force again changes nothing. Needs no membership and works while the organization is read-only. Always the caller's own choice, during an impersonation too.",
  security: bearerSecurity,
  middleware: [requireAuth] as const,
  request: {
    params: z.object({ purpose: analyticsPurposeSchema }),
    body: {
      required: true,
      content: {
        'application/json': {
          schema: setAnalyticsChoiceRequestSchema.meta({ id: 'SetAnalyticsChoiceRequest' }),
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Both choices for the app, as `GET /me` gives them',
      content: {
        'application/json': {
          schema: analyticsChoicesSchema.meta({ id: 'AnalyticsChoicesResponse' }),
        },
      },
    },
    400: { description: 'Unknown purpose or invalid request body', content: errorContent },
    ...authErrors,
  },
});

export const listMyInvitationsRoute = createRoute({
  method: 'get',
  path: '/me/invitations',
  operationId: 'listMyInvitations',
  summary: "List open invitations sent to the authenticated user's address",
  description:
    'For onboarding, so a person is told about an invitation before creating an organization of their own. Carries no id and no token: only the emailed link accepts an invitation.',
  security: bearerSecurity,
  middleware: [requireAuth] as const,
  responses: {
    200: {
      description: 'Open invitations, newest first',
      content: {
        'application/json': {
          schema: pendingInvitationListResponseSchema.meta({
            id: 'PendingInvitationListResponse',
          }),
        },
      },
    },
    ...authErrors,
  },
});

export const getTwoFactorRecoveryCodesRoute = createRoute({
  method: 'get',
  path: '/me/two-factor/recovery-codes',
  operationId: 'getTwoFactorRecoveryCodes',
  summary: 'Read how many unused two-factor recovery codes remain for the signed-in account',
  security: bearerSecurity,
  middleware: [requireAuth, refuseDuringImpersonation] as const,
  responses: {
    200: {
      description: 'Recovery code status',
      content: {
        'application/json': {
          schema: twoFactorRecoveryStatusSchema.meta({ id: 'TwoFactorRecoveryStatus' }),
        },
      },
    },
    403: {
      description: 'Two-factor verification required or impersonation active',
      content: errorContent,
    },
    ...authErrors,
  },
});

export const generateTwoFactorRecoveryCodesRoute = createRoute({
  method: 'post',
  path: '/me/two-factor/recovery-codes',
  operationId: 'generateTwoFactorRecoveryCodes',
  summary: 'Generate a fresh set of one-time recovery codes, invalidating any previous ones',
  security: bearerSecurity,
  middleware: [requireAuth, refuseDuringImpersonation] as const,
  responses: {
    201: {
      description: 'Newly generated recovery codes (returned once)',
      content: {
        'application/json': {
          schema: twoFactorRecoveryCodesResponseSchema.meta({
            id: 'TwoFactorRecoveryCodesResponse',
          }),
        },
      },
    },
    403: {
      description: 'Two-factor verification required or impersonation active',
      content: errorContent,
    },
    409: {
      description: 'Two-factor authentication is not enabled',
      content: errorContent,
    },
    ...authErrors,
  },
});

export const clearTwoFactorRecoveryCodesRoute = createRoute({
  method: 'delete',
  path: '/me/two-factor/recovery-codes',
  operationId: 'clearTwoFactorRecoveryCodes',
  summary: 'Clear stored recovery codes after disabling two-factor authentication',
  security: bearerSecurity,
  middleware: [requireAuth, refuseDuringImpersonation] as const,
  responses: {
    204: { description: 'Recovery codes cleared' },
    403: {
      description: 'A verified authenticator is still active or impersonation is active',
      content: errorContent,
    },
    ...authErrors,
  },
});

export const recoverTwoFactorRoute = createRoute({
  method: 'post',
  path: '/me/two-factor/recover',
  operationId: 'recoverTwoFactor',
  summary: 'Consume a one-time recovery code to remove a lost authenticator factor',
  description:
    'Callable from an aal1 session after password or Google sign-in. Consumes one recovery code, deletes all TOTP factors on the account, clears remaining codes, and notifies the account owner by email.',
  security: bearerSecurity,
  middleware: [requireAuth, refuseDuringImpersonation] as const,
  request: {
    body: {
      required: true,
      content: {
        'application/json': {
          schema: twoFactorRecoverRequestSchema.meta({ id: 'TwoFactorRecoverRequest' }),
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Authenticator factors removed',
      content: {
        'application/json': {
          schema: twoFactorRecoverResponseSchema.meta({ id: 'TwoFactorRecoverResponse' }),
        },
      },
    },
    400: { description: 'Invalid recovery code format', content: errorContent },
    403: { description: 'Impersonation active', content: errorContent },
    409: { description: 'Two-factor authentication is not enabled', content: errorContent },
    422: {
      description: 'Invalid recovery code or rate limited',
      content: errorContent,
    },
    ...authErrors,
  },
});
