import type { RouteHandler } from '@hono/zod-openapi';
import {
  type MeResponse,
  type PendingInvitationListResponse,
  type Profile,
  type SubscriptionSummary,
  type SupportIdentity,
} from '@ssm-usor/contracts';
import type { Context } from 'hono';

import type { Database } from '../../database.types';
import { createAdminClient } from '../../lib/admin-db';
import { readAnalyticsChoices, saveAnalyticsChoice } from '../../lib/analytics-choices';
import { createDataClient, type DataClient, fromDatabaseError } from '../../lib/db';
import { type ApiEnv, radarEnabled } from '../../lib/env';
import { ApiError } from '../../lib/errors';
import { hex } from '../../lib/hash';
import { currentImpersonation, endActiveImpersonation } from '../../lib/impersonation';
import { toIsoOrNull } from '../../lib/timestamps';
import { employeesOverStepOf } from '../billing/employees-over-step';
import { deletesAtOf } from '../billing/rules';
import { creditsStore } from '../credits/store';
import { creditsUsageOf } from '../credits/usage';
import { creditsForMember, smsForMember } from '../extras/members';
import { extrasStore } from '../extras/store';
import { smsUsageStore } from '../sms-usage/store';
import { smsUsageOf } from '../sms-usage/usage';
import type {
  endMyImpersonationRoute,
  listMyInvitationsRoute,
  meRoute,
  setMyAnalyticsChoiceRoute,
  supportIdentityRoute,
  updateProfileRoute,
} from './routes';

const profileColumns = 'full_name, professional_title, terms_version, terms_accepted_at';

interface ProfileRow {
  full_name: string;
  professional_title: string | null;
  terms_version: string | null;
  terms_accepted_at: string | null;
}

function toProfile(row: ProfileRow): Profile {
  return {
    fullName: row.full_name,
    professionalTitle: row.professional_title,
    termsVersion: row.terms_version,
    termsAcceptedAt: row.terms_accepted_at ? new Date(row.terms_accepted_at).toISOString() : null,
  };
}

type SubscriptionRow = Pick<
  Database['public']['Tables']['subscriptions']['Row'],
  'plan' | 'status' | 'trial_ends_at' | 'access_until' | 'stripe_subscription_id' | 'employee_step'
>;

function toSubscription(
  row: SubscriptionRow,
  access: SubscriptionSummary['access']
): SubscriptionSummary {
  return {
    plan: row.plan,
    planChosen: row.stripe_subscription_id !== null,
    step: row.employee_step ?? null,
    status: row.status,
    trialEndsAt: toIsoOrNull(row.trial_ends_at),
    accessUntil: toIsoOrNull(row.access_until),
    access,
    deletesAt: deletesAtOf(row.access_until, access),
  };
}

const noUsage = { smsThisMonth: null, creditsThisMonth: null, employeesOverStep: null };

// The logs of sends and credits are the secret key's alone. Every page waits for /me, so a failed
// count leaves the bar and the badge's meters out instead of the app.
async function usageOf(c: Context<ApiEnv>, organizationId: string) {
  try {
    const db = createAdminClient(c);
    const store = smsUsageStore(db);
    const [row, ceilings, employeesOverStep] = await Promise.all([
      store.subscription(organizationId),
      extrasStore(db).ceilings(organizationId),
      employeesOverStepOf(db, organizationId).catch((error: unknown) => {
        console.error(
          'Employees over step for /me failed:',
          error instanceof Error ? error.message : error
        );
        return null;
      }),
    ]);
    if (!row) return noUsage;
    const now = new Date();
    const [smsThisMonth, creditsThisMonth] = await Promise.all([
      smsUsageOf(store, organizationId, row, now, ceilings.sms),
      creditsUsageOf(creditsStore(db), organizationId, row, now, ceilings.credits),
    ]);
    return { smsThisMonth, creditsThisMonth, employeesOverStep };
  } catch (error) {
    console.error('Usage for /me failed:', error instanceof Error ? error.message : error);
    return noUsage;
  }
}

// The name only labels the banner, so a failed read leaves it out instead of the app.
async function memberName(db: DataClient, targetId: string) {
  const { data, error } = await db
    .rpc('organization_member_list')
    .eq('user_id', targetId)
    .maybeSingle();
  if (error) console.error(`Impersonated member for /me failed: ${error.code}`);
  return data?.full_name?.trim() || data?.email || null;
}

export const getMe: RouteHandler<typeof meRoute, ApiEnv> = async (c) => {
  const user = c.get('user');
  const db = createDataClient(c);

  const [profile, membership, row, analyticsChoices] = await Promise.all([
    db.from('profiles').select(profileColumns).eq('user_id', user.id).maybeSingle(),
    db.rpc('current_membership'),
    currentImpersonation(c),
    readAnalyticsChoices(db, 'app'),
  ]);
  if (profile.error) throw fromDatabaseError(profile.error, 'me profile');
  if (membership.error) throw fromDatabaseError(membership.error, 'me membership');

  // By the membership's id, not whatever the policies show: a member who is also a participant
  // of another organization's client sees that organization too (ADR 022).
  const organizationId = membership.data[0]?.organization_id;
  // An impersonation outlives the member's membership, and the banner that ends it must too.
  const targetMembership =
    row && membership.data[0]?.user_id === row.target_user_id ? membership.data[0] : undefined;
  const [organization, subscription, offers, targetName, loaded] = await Promise.all([
    organizationId
      ? db.from('organizations').select('id, name').eq('id', organizationId).maybeSingle()
      : { data: null, error: null },
    organizationId
      ? db
          .from('subscriptions')
          .select(
            'plan, status, trial_ends_at, access_until, stripe_subscription_id, employee_step'
          )
          .eq('organization_id', organizationId)
          .maybeSingle()
      : { data: null, error: null },
    organizationId ? db.rpc('current_organization_has_offers') : { data: null, error: null },
    targetMembership ? memberName(db, targetMembership.user_id) : null,
    organizationId && membership.data[0]?.access === 'full' ? usageOf(c, organizationId) : noUsage,
  ]);
  if (organization.error) throw fromDatabaseError(organization.error, 'me organization');
  if (subscription.error) throw fromDatabaseError(subscription.error, 'me subscription');
  // The API refuses what the plan lacks either way, so a failed read shows offers as open
  // instead of failing every page.
  if (offers.error) console.error(`Plan features for /me failed: ${offers.error.code}`);
  const role = membership.data[0]?.role;
  const ownerInPerson = role === 'owner' && !row;
  const usage = ownerInPerson
    ? loaded
    : {
        ...loaded,
        smsThisMonth: loaded.smsThisMonth && smsForMember(loaded.smsThisMonth),
        creditsThisMonth: loaded.creditsThisMonth && creditsForMember(loaded.creditsThisMonth),
      };

  return c.json(
    {
      user,
      profile: profile.data ? toProfile(profile.data) : null,
      membership:
        role && organization.data
          ? { organization: { id: organization.data.id, name: organization.data.name }, role }
          : null,
      impersonation: row
        ? {
            targetMemberId: row.target_user_id,
            targetOrganizationId: targetMembership?.organization_id ?? null,
            expiresAt: new Date(row.expires_at).toISOString(),
            targetName,
          }
        : null,
      subscription:
        subscription.data && membership.data[0]
          ? toSubscription(subscription.data, membership.data[0].access)
          : null,
      features:
        offers.error || offers.data === null
          ? null
          : { offers: offers.data, radar: offers.data && radarEnabled(c.env) },
      ...usage,
      analyticsChoices,
    } satisfies MeResponse,
    200
  );
};

export const endMyImpersonation: RouteHandler<typeof endMyImpersonationRoute, ApiEnv> = async (
  c
) => {
  if (!c.get('platformAdmin')) throw new ApiError('forbidden', 'Platform admins only.');
  await endActiveImpersonation(createDataClient(c), c.get('user').id);
  return c.body(null, 204);
};

export const getSupportIdentity: RouteHandler<typeof supportIdentityRoute, ApiEnv> = async (c) => {
  if (!c.get('aal2')) {
    const { data, error } = await createDataClient(c).rpc('member_mfa_satisfied');
    if (error) throw fromDatabaseError(error, 'support identity mfa');
    if (!data) {
      throw new ApiError(
        'forbidden',
        'Sign in with a second factor first.',
        undefined,
        'aal2_required'
      );
    }
  }
  const secret = c.env.POSTHOG_SUPPORT_SECRET_KEY;
  if (!secret) throw new ApiError('service_unavailable', 'Support is not configured.');

  const distinctId = c.get('user').id;
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(distinctId));
  const hash = hex(new Uint8Array(signature));

  return c.json({ distinctId, hash } satisfies SupportIdentity, 200);
};

export const updateProfile: RouteHandler<typeof updateProfileRoute, ApiEnv> = async (c) => {
  const { fullName, professionalTitle } = c.req.valid('json');
  const user = c.get('user');
  const db = createDataClient(c);
  // Left out, the title stays as it is; null clears it.
  const changes = {
    full_name: fullName,
    ...(professionalTitle === undefined ? {} : { professional_title: professionalTitle }),
  };

  // Not an upsert: the user may write only `full_name`, and an upsert also sets the key.
  const updated = await db
    .from('profiles')
    .update(changes)
    .eq('user_id', user.id)
    .select(profileColumns)
    .maybeSingle();
  if (updated.error) throw fromDatabaseError(updated.error, 'profile update');
  if (updated.data) return c.json(toProfile(updated.data), 200);

  const created = await db
    .from('profiles')
    .insert({ user_id: user.id, full_name: fullName })
    .select(profileColumns)
    .single();
  if (created.error) throw fromDatabaseError(created.error, 'profile create');
  if (!professionalTitle) return c.json(toProfile(created.data), 200);

  // The insert grant covers the name only, so a title given with the first save follows it.
  const titled = await db
    .from('profiles')
    .update({ professional_title: professionalTitle })
    .eq('user_id', user.id)
    .select(profileColumns)
    .single();
  if (titled.error) throw fromDatabaseError(titled.error, 'profile title');
  return c.json(toProfile(titled.data), 200);
};

export const setMyAnalyticsChoice: RouteHandler<typeof setMyAnalyticsChoiceRoute, ApiEnv> = async (
  c
) =>
  c.json(
    await saveAnalyticsChoice(
      createDataClient(c),
      'app',
      c.req.valid('param').purpose,
      c.req.valid('json')
    ),
    200
  );

export const listMyInvitations: RouteHandler<typeof listMyInvitationsRoute, ApiEnv> = async (c) => {
  const { data, error } = await createDataClient(c).rpc('my_open_invitations');
  if (error) throw fromDatabaseError(error, 'my invitations');

  return c.json(
    {
      items: data.map((invitation) => ({
        organizationName: invitation.organization_name,
        inviterName: invitation.inviter_name,
        role: invitation.role,
        expiresAt: new Date(invitation.expires_at).toISOString(),
      })),
    } satisfies PendingInvitationListResponse,
    200
  );
};
