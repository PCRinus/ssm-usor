import { Button } from '@ssm-usor/ui/components/button';
import { toast } from '@ssm-usor/ui/lib/toast';
import { useState } from 'react';

import {
  getGetClientDocumentDetailsQueryKey,
  getGetClientFireSafetyQueryKey,
  getGetClientQueryKey,
  getGetDocumentReadinessQueryKey,
  getGetServiceContractQueryKey,
  getListClientDocumentsQueryKey,
  getListFireSubstancesQueryKey,
  getListRiskZonesQueryKey,
  updateClientDocumentDetails,
  updateClientFireSafety,
  updateFireSubstancesState,
  updateRiskZonesState,
} from '@/api/generated/api';
import { apiErrorReason } from '@/api/http';
import { useApi } from '@/api/use-api';
import { SensitiveGroupsNoneButton } from '@/features/risk-evaluations/sensitive-groups-none-button';
import { commonFailure } from '@/lib/api-errors';

import type { MissingAction, MissingRow } from './missing-rows';
import { RepresentativeEditor } from './representative-editor';

const button = {
  type: 'button',
  variant: 'secondary',
  size: 'sm',
  className: 'max-sm:w-full h-auto min-h-8 whitespace-normal',
} as const;

export function useDocumentMissingActions(clientId: string, disabled = false) {
  const { queryClient, request } = useApi();
  const [pending, setPending] = useState(false);
  const busy = disabled || pending;
  const binary = {
    declare_no_risk_zones: {
      label: 'Nu există zone cu risc ridicat',
      key: getListRiskZonesQueryKey(clientId),
      save: () => updateRiskZonesState(clientId, { state: 'none' }, request),
    },
    declare_no_fire_substances: {
      label: 'Nu se utilizează substanțe periculoase',
      key: getListFireSubstancesQueryKey(clientId),
      save: () => updateFireSubstancesState(clientId, { state: 'none' }, request),
    },
    declare_smoking_forbidden: {
      label: 'Interzis în toată unitatea',
      key: getGetClientFireSafetyQueryKey(clientId),
      save: () =>
        updateClientFireSafety(
          clientId,
          { smokingPolicy: 'forbidden_everywhere', smokingPlace: null },
          request
        ),
    },
  };
  async function save(change: () => Promise<unknown>, keys: readonly (readonly unknown[])[]) {
    if (busy) return false;
    setPending(true);
    try {
      await change();
      toast.success('Datele au fost salvate.');
      return true;
    } catch (cause) {
      const reason = apiErrorReason(cause);
      toast.error(
        reason === 'risk_zones_listed'
          ? 'Clientul are deja zone cu risc ridicat în listă.'
          : reason === 'substances_listed'
            ? 'Clientul are deja substanțe periculoase în listă.'
            : (commonFailure(cause) ?? 'Nu am putut salva datele. Încearcă din nou.')
      );
      return false;
    } finally {
      await Promise.all(
        [
          ...keys,
          getGetDocumentReadinessQueryKey(clientId),
          getListClientDocumentsQueryKey(clientId),
        ].map((queryKey) => queryClient.invalidateQueries({ queryKey }))
      );
      setPending(false);
    }
  }
  function renderAction(action: MissingAction, row: MissingRow) {
    if (action === 'declare_no_sensitive_groups')
      return (
        <SensitiveGroupsNoneButton
          clientId={clientId}
          disabled={busy}
          onPendingChange={setPending}
        />
      );
    if (
      action === 'fill_client_representative_name' ||
      action === 'fill_client_representative_role'
    ) {
      const field =
        action === 'fill_client_representative_name'
          ? 'legalRepresentativeName'
          : 'legalRepresentativeRole';
      return (
        <RepresentativeEditor
          label={row.label}
          field={field}
          disabled={busy}
          onSave={(value) =>
            save(
              () => updateClientDocumentDetails(clientId, { [field]: value }, request),
              [
                getGetClientQueryKey(clientId),
                getGetClientDocumentDetailsQueryKey(clientId),
                getGetServiceContractQueryKey(clientId),
              ]
            )
          }
        />
      );
    }
    const choice = binary[action];
    return (
      <Button {...button} disabled={busy} onClick={() => void save(choice.save, [choice.key])}>
        {choice.label}
      </Button>
    );
  }
  return { renderAction, pending };
}
