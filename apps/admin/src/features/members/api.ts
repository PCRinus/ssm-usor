import type {
  AdminMemberList,
  AdminResetMfaRequest,
  AdminResetMfaResponse,
  OrganizationRole,
  SubscriptionPlan,
  SubscriptionStatus,
} from '@ssm-usor/contracts';

import { apiFetch, type ApiRequestOptions } from '@/api/http';
import { pageParam } from '@/lib/search';

export interface MembersSearch {
  search?: string;
  page?: number;
}

export const maxMemberSearchLength = 100;

export function membersSearchOf(search: Record<string, unknown>): MembersSearch {
  const text =
    typeof search.search === 'string'
      ? search.search.trim().slice(0, maxMemberSearchLength)
      : undefined;
  return {
    search: text || undefined,
    page: pageParam(search.page),
  };
}

export const membersPageSize = 25;

export function fetchMembers(
  search: MembersSearch,
  options: ApiRequestOptions & { signal?: AbortSignal }
) {
  const query = new URLSearchParams({
    page: String(search.page ?? 1),
    pageSize: String(membersPageSize),
  });
  if (search.search) query.set('search', search.search);
  return apiFetch<AdminMemberList>(`/api/members?${query}`, options);
}

export function resetMemberMfa(
  userId: string,
  body: AdminResetMfaRequest,
  options: ApiRequestOptions
) {
  return apiFetch<AdminResetMfaResponse>(`/api/members/${userId}/reset-mfa`, {
    ...options,
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export const roleLabels: Record<OrganizationRole, string> = {
  owner: 'Owner',
  specialist: 'Specialist',
};

export const planLabels: Record<SubscriptionPlan, string> = {
  start: 'Start',
  profesional: 'Profesional',
  enterprise: 'Enterprise',
};

export const subscriptionStatusLabels: Record<SubscriptionStatus, string> = {
  trialing: 'trial',
  active: 'active',
  past_due: 'past due',
  canceled: 'canceled',
};
