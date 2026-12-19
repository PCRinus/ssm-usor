import { createRouter } from '../../router';
import {
  endMyImpersonation,
  getMe,
  getSupportIdentity,
  listMyInvitations,
  setMyAnalyticsChoice,
  updateProfile,
} from './handlers';
import {
  clearTwoFactorRecoveryCodesRoute,
  endMyImpersonationRoute,
  generateTwoFactorRecoveryCodesRoute,
  getTwoFactorRecoveryCodesRoute,
  listMyInvitationsRoute,
  meRoute,
  recoverTwoFactorRoute,
  setMyAnalyticsChoiceRoute,
  supportIdentityRoute,
  updateProfileRoute,
} from './routes';
import {
  clearTwoFactorRecoveryCodes,
  generateTwoFactorRecoveryCodes,
  getTwoFactorRecoveryCodes,
  recoverTwoFactor,
} from './two-factor';

export const meRouter = createRouter()
  .openapi(meRoute, getMe)
  .openapi(supportIdentityRoute, getSupportIdentity)
  .openapi(updateProfileRoute, updateProfile)
  .openapi(setMyAnalyticsChoiceRoute, setMyAnalyticsChoice)
  .openapi(listMyInvitationsRoute, listMyInvitations)
  .openapi(endMyImpersonationRoute, endMyImpersonation)
  .openapi(getTwoFactorRecoveryCodesRoute, getTwoFactorRecoveryCodes)
  .openapi(generateTwoFactorRecoveryCodesRoute, generateTwoFactorRecoveryCodes)
  .openapi(clearTwoFactorRecoveryCodesRoute, clearTwoFactorRecoveryCodes)
  .openapi(recoverTwoFactorRoute, recoverTwoFactor);
