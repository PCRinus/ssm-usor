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
  endMyImpersonationRoute,
  listMyInvitationsRoute,
  meRoute,
  setMyAnalyticsChoiceRoute,
  supportIdentityRoute,
  updateProfileRoute,
} from './routes';

export const meRouter = createRouter()
  .openapi(meRoute, getMe)
  .openapi(supportIdentityRoute, getSupportIdentity)
  .openapi(updateProfileRoute, updateProfile)
  .openapi(setMyAnalyticsChoiceRoute, setMyAnalyticsChoice)
  .openapi(listMyInvitationsRoute, listMyInvitations)
  .openapi(endMyImpersonationRoute, endMyImpersonation);
