// The list's offset is an int4 in the database, which (page - 1) * pageSize past this would
// overflow.
export const maxAdminMemberPage = 100_000;

export const maxImpersonationReasonLength = 500;

export const adminResetMfaErrorReasons = {
  targetNotMember: 'target_not_member',
  targetIsSelf: 'target_is_self',
  mfaNotEnabled: 'mfa_not_enabled',
} as const;

// The `reason` of a refused start, which the admin app words itself.
export const adminImpersonationErrorReasons = {
  // 422: the account does not exist or belongs to no organization, such as a portal participant.
  targetNotMember: 'target_not_member',
  // 422: the admin chose his own account.
  targetIsSelf: 'target_is_self',
  // 409: another start by the same admin, such as a double click, is being written.
  startInProgress: 'impersonation_start_in_progress',
} as const;

// The `reason` of the 403 for what an admin impersonating a member may not do in the member's
// name: sign, or send an email or SMS to another person (ADR 038). The member app words it.
export const impersonationErrorReasons = {
  refused: 'impersonation_refused',
  // 409: the page was built for someone other than whom the request acts as (`actingAsHeader`).
  identityChanged: 'identity_changed',
} as const;

// Whom the member app's page was built for: the impersonated member's user id, or
// `actingAsSelf`. An impersonation applies to all of the admin's sessions at once, so a page
// built before he switched member is refused before it reads or writes (ADR 038).
export const actingAsHeader = 'X-Acting-As';

export const actingAsSelf = 'self';
