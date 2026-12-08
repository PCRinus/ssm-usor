import {
  getListOrganizationMembersQueryKey,
  type OrganizationMemberListResponseItemsItem,
  useListOrganizationMembers,
} from '@/api/generated/api';
import { useApi } from '@/api/use-api';

import type { AccidentCase } from './steps/step-parts';

type Member = AccidentCase['commission'][number];
export type OrganizationMember = OrganizationMemberListResponseItemsItem;

export function useOrganizationMembers() {
  const { request, ready, key } = useApi();
  return useListOrganizationMembers({
    request,
    query: { queryKey: key(getListOrganizationMembersQueryKey()), enabled: ready },
  });
}

export function memberName(member: Member, people: readonly OrganizationMember[]) {
  if (member.person.type === 'named') return member.person.name;
  const userId = member.person.userId;
  const person = people.find((each) => each.userId === userId);
  return person?.fullName ?? person?.email ?? member.displayName ?? 'Membru al echipei';
}

export function memberTitle(member: Member, people: readonly OrganizationMember[]) {
  if (member.person.type === 'named') return member.person.jobTitle;
  const userId = member.person.userId;
  return people.find((each) => each.userId === userId)?.professionalTitle ?? null;
}
