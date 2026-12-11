import type { Context } from 'hono';
import { createMiddleware } from 'hono/factory';
import { endTime, startTime } from 'hono/timing';

import type { Database } from '../database.types';
import { assertWritable } from './access';
import { authenticatedUser } from './auth';
import { createDataClient, fromDatabaseError } from './db';
import type { ApiEnv } from './env';
import { ApiError } from './errors';

export interface Membership {
  // The effective user: the impersonated user during an active impersonation.
  userId: string;
  organizationId: string;
  role: Database['public']['Enums']['organization_role'];
  access: Database['public']['Enums']['access_level'];
}

// Resolves the caller's effective organization through the database helper, so the
// API and the row-level security policies always agree on who the caller acts for. The helper
// also refuses a token whose session has ended, which the token check alone cannot see (ADR 053).
async function currentMembership(c: Context<ApiEnv>) {
  const db = createDataClient(c);
  startTime(c, 'membership');
  const { data, error } = await db.rpc('current_membership');
  endTime(c, 'membership');
  if (error) throw fromDatabaseError(error, 'current_membership');
  const membership = data?.[0];
  if (!membership) return undefined;
  c.set('membership', {
    userId: membership.user_id,
    organizationId: membership.organization_id,
    role: membership.role,
    access: membership.access,
  });
  assertWritable(c, membership.access);
  return membership;
}

export const requireMembership = createMiddleware<ApiEnv>(async (c, next) => {
  if (!(await currentMembership(c))) {
    throw new ApiError('forbidden', 'This account is not a member of an organization.');
  }
  await next();
});

// For what onboarding needs before the organization exists. It lets through whoever
// create_organization accepts, an account with a confirmed email, without a membership.
// The token does not say whether the email is confirmed, so only a caller without a membership
// asks Supabase Auth.
export const requireConfirmedEmailOrMembership = createMiddleware<ApiEnv>(async (c, next) => {
  if (!(await currentMembership(c)) && !(await authenticatedUser(c)).email_confirmed_at) {
    throw new ApiError('forbidden', 'This account is not a member of an organization.');
  }
  await next();
});

// Runs after requireMembership. The database checks the role again; this gives the
// caller a clear answer before any work is done.
export const requireOwner = createMiddleware<ApiEnv>(async (c, next) => {
  if (c.get('membership').role !== 'owner') {
    throw new ApiError('forbidden', 'Only an owner of the organization can do this.');
  }
  await next();
});

export const isOwnerInPerson = (membership: Membership, userId: string) =>
  membership.role === 'owner' && membership.userId === userId;

// Paying, changing the plan and reading the invoices are the owner's own acts (ADR 029): an
// admin impersonating an owner is refused too.
export const requireOwnerInPerson = createMiddleware<ApiEnv>(async (c, next) => {
  if (!isOwnerInPerson(c.get('membership'), c.get('user').id)) {
    throw new ApiError('forbidden', 'Only the owner of the organization, in person, can do this.');
  }
  await next();
});
