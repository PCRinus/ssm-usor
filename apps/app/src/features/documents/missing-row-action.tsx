import { Button } from '@ssm-usor/ui/components/button';
import { toast } from '@ssm-usor/ui/lib/toast';
import { useState } from 'react';

import {
  getGetClientOverviewQueryKey,
  getGetDocumentReadinessQueryKey,
  getListFireSubstancesQueryKey,
  getListRiskZonesQueryKey,
  updateFireSubstancesState,
  updateRiskZonesState,
} from '@/api/generated/api';
import { apiErrorReason, ApiHttpError } from '@/api/http';
import { useApi } from '@/api/use-api';
import type { MissingAction } from '@/features/missing-data/missing-rows';
import { SensitiveGroupsNoneButton } from '@/features/risk-evaluations/sensitive-groups-none-button';
import { zoneFailure } from '@/features/risk-zones/risk-zone-model';
import { commonFailure } from '@/lib/api-errors';

function RiskZonesNoneButton({ clientId }: { clientId: string }) {
  const { request, queryClient } = useApi();
  const [pending, setPending] = useState(false);

  async function declareNone() {
    setPending(true);
    try {
      await updateRiskZonesState(clientId, { state: 'none' }, request);
      toast.success('Am notat că clientul nu are zone cu risc ridicat și specific.');
    } catch (cause) {
      toast.error(
        zoneFailure(cause, 'Nu am putut salva declarația. Verifică conexiunea și încearcă din nou.')
      );
    } finally {
      try {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: getListRiskZonesQueryKey(clientId) }),
          queryClient.invalidateQueries({ queryKey: getGetDocumentReadinessQueryKey(clientId) }),
          queryClient.invalidateQueries({ queryKey: getGetClientOverviewQueryKey(clientId) }),
        ]);
      } finally {
        setPending(false);
      }
    }
  }

  return (
    <Button
      type="button"
      variant="secondary"
      size="sm"
      data-testid="risk-zones-none-inline"
      className="max-sm:w-full"
      disabled={pending}
      onClick={() => void declareNone()}
    >
      {pending ? 'Se salvează…' : 'Nu există zone'}
    </Button>
  );
}

function FireSubstancesNoneButton({ clientId }: { clientId: string }) {
  const { request, queryClient } = useApi();
  const [pending, setPending] = useState(false);

  async function declareNone() {
    setPending(true);
    try {
      await updateFireSubstancesState(clientId, { state: 'none' }, request);
      toast.success('Am notat că clientul nu utilizează substanțe periculoase.');
    } catch (cause) {
      const status = cause instanceof ApiHttpError ? cause.status : null;
      const reason = apiErrorReason(cause);
      toast.error(
        commonFailure(cause) ??
          (status === 409 && reason === 'substances_listed'
            ? 'Clientul are substanțe în listă; șterge-le înainte să declari că nu utilizează niciuna.'
            : 'Nu am putut salva alegerea. Verifică conexiunea și încearcă din nou.')
      );
    } finally {
      try {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: getListFireSubstancesQueryKey(clientId) }),
          queryClient.invalidateQueries({ queryKey: getGetDocumentReadinessQueryKey(clientId) }),
          queryClient.invalidateQueries({ queryKey: getGetClientOverviewQueryKey(clientId) }),
        ]);
      } finally {
        setPending(false);
      }
    }
  }

  return (
    <Button
      type="button"
      variant="secondary"
      size="sm"
      data-testid="fire-substances-none-inline"
      className="max-sm:w-full"
      disabled={pending}
      onClick={() => void declareNone()}
    >
      {pending ? 'Se salvează…' : 'Nu se utilizează substanțe'}
    </Button>
  );
}

export function MissingRowAction({
  clientId,
  action,
}: {
  clientId: string;
  action: MissingAction;
}) {
  switch (action) {
    case 'declare_no_sensitive_groups':
      return <SensitiveGroupsNoneButton clientId={clientId} />;
    case 'declare_no_risk_zones':
      return <RiskZonesNoneButton clientId={clientId} />;
    case 'declare_no_fire_substances':
      return <FireSubstancesNoneButton clientId={clientId} />;
  }
}
