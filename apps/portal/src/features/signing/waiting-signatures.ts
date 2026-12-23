import { useLingui } from '@lingui/react/macro';
import type { SignatureRequestSlot } from '@ssm-usor/contracts';

import {
  useListPortalClientSignatureRequests,
  useListPortalSignatureRequests,
} from '@/api/generated/api';
import { useFormatNames } from '@/lib/format';
import { useApiRequest } from '@/lib/request';

import type { PortalSignatureRequest } from './signing-items';
import { slotRoleMessages } from './signing-messages';

export type WaitingSignature = PortalSignatureRequest & { mine: boolean };

// The firm's list names each signer but does not say which of them is reading it.
export function useFirmSignatures(participantId: string, enabled = true) {
  const apiRequest = useApiRequest();
  const all = useListPortalClientSignatureRequests(participantId, {
    request: apiRequest,
    query: { enabled },
  });
  const own = useListPortalSignatureRequests(participantId, {
    request: apiRequest,
    query: { enabled },
  });
  const isError = all.isError || own.isError;
  const mine = new Set(own.data?.items.map(({ id }) => id));
  const waiting: WaitingSignature[] | null =
    !isError && all.data && own.data
      ? all.data.items.map((request) => ({ ...request, mine: mine.has(request.id) }))
      : null;
  return {
    // Null while unread, which is not the same as nothing waiting.
    waiting,
    isPending: all.isPending || own.isPending,
    isError,
    refetch: () => {
      if (all.isError) void all.refetch();
      if (own.isError) void own.refetch();
    },
  };
}

export function useSignerNames() {
  const { i18n } = useLingui();
  const names = useFormatNames();
  return (signatures: { slot: SignatureRequestSlot; signerName: string }[]) => {
    const people = signatures.map(({ slot, signerName }) => {
      const role = i18n._(slotRoleMessages[slot]);
      if (!signerName) return role;
      return slot === 'trainee' ? signerName : `${signerName} (${role})`;
    });
    return names([...new Set(people)]);
  };
}

export function useWaitingTexts() {
  const { t } = useLingui();
  const signerNames = useSignerNames();
  return (signatures: { slot: SignatureRequestSlot; signerName: string; mine: boolean }[]) => {
    const others = signatures.filter(({ mine }) => !mine);
    const people = signerNames(others);
    return [
      ...(others.length < signatures.length ? [t`așteaptă semnătura ta`] : []),
      ...(others.length > 0 ? [t`așteaptă semnătura: ${people}`] : []),
    ];
  };
}
