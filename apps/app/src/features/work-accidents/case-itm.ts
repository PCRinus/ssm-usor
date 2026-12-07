import { itmDirectory } from '@ssm-usor/contracts';
import { getRouteApi } from '@tanstack/react-router';

const clientRoute = getRouteApi('/_authenticated/clienti/$clientId');

export type CaseItm = {
  name: string;
  eventFormUrl: string | null;
  eventFormNeedsEmployerAccount: boolean;
  email: string | null;
  phone: string;
  address: string | null;
};

export function useCaseItm(): CaseItm | null {
  const { countyCode } = clientRoute.useLoaderData().client;
  if (!countyCode) return null;
  const entry = itmDirectory[countyCode];
  return {
    name: entry.name.value,
    eventFormUrl: entry.eventFormUrl?.value ?? null,
    eventFormNeedsEmployerAccount: entry.eventFormNeedsEmployerAccount,
    email: (entry.eventEmail ?? entry.registryEmail)?.value ?? null,
    phone: (entry.eventPhone ?? entry.registryPhone).value,
    address: entry.registryAddress?.value ?? null,
  };
}
