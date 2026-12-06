import { clientConflictReasons } from '@ssm-usor/contracts';
import { toast } from '@ssm-usor/ui/lib/toast';
import { useState } from 'react';

import {
  dismissRadarOrganization,
  getListClientsQueryKey,
  getListRadarQueryKey,
  offerRadarOrganization,
  undismissRadarOrganization,
} from '@/api/generated/api';
import { apiErrorBody, apiErrorReason, ApiHttpError } from '@/api/http';
import { useApi } from '@/api/use-api';
import { commonFailure } from '@/lib/api-errors';

import type { RadarRowItem, RadarRowState } from './radar-row';

const idle: RadarRowState = { kind: 'idle' };

// Another owner may have added it since the list was read: the API names the record it found.
function alreadyThere(cause: unknown): RadarRowState | null {
  const reason = apiErrorReason(cause);
  const clientId = apiErrorBody(cause)?.clientId;
  if (typeof clientId !== 'string') return null;
  if (reason === clientConflictReasons.cuiTakenByLead) {
    return { kind: 'added', existing: { stage: 'lead', clientId } };
  }
  if (reason === clientConflictReasons.cuiTaken) {
    return { kind: 'added', existing: { stage: 'client', clientId } };
  }
  if (reason === clientConflictReasons.cuiTakenByArchived) {
    return {
      kind: 'addFailed',
      message:
        'Organizația este deja la tine, arhivată. O găsești printre clienții sau ofertele arhivate.',
    };
  }
  return null;
}

export function useRadarActions() {
  const { request, queryClient } = useApi();
  const [states, setStates] = useState<ReadonlyMap<string, RadarRowState>>(new Map());
  const setState = (cui: string, state: RadarRowState) =>
    setStates((current) => new Map(current).set(cui, state));
  const refreshList = () => queryClient.invalidateQueries({ queryKey: getListRadarQueryKey() });

  const add = async (item: RadarRowItem) => {
    setState(item.cui, { kind: 'adding' });
    try {
      const { clientId } = await offerRadarOrganization(item.cui, request);
      setState(item.cui, { kind: 'added', existing: { stage: 'lead', clientId } });
      void queryClient.invalidateQueries({ queryKey: getListClientsQueryKey() });
      void refreshList();
    } catch (cause) {
      // The API words this refusal in English for its logs.
      if (cause instanceof ApiHttpError && cause.status === 422) {
        setState(item.cui, idle);
        toast.error(
          'Numele sau CUI-ul organizației, așa cum apar în sursele publice, nu se pot folosi pentru o ofertă. Adaug-o din Oferte, cu datele ei corecte.'
        );
        return;
      }
      setState(
        item.cui,
        alreadyThere(cause) ?? {
          kind: 'addFailed',
          message:
            commonFailure(cause) ?? 'Nu am putut adăuga organizația în Oferte. Încearcă din nou.',
        }
      );
    }
  };

  const restore = async (item: RadarRowItem, announce: boolean) => {
    setState(item.cui, { kind: 'restoring' });
    try {
      await undismissRadarOrganization(item.cui, request);
      await refreshList();
      if (announce) toast('Organizația este din nou în De văzut.');
    } catch (cause) {
      toast.error(commonFailure(cause) ?? 'Nu am putut readuce organizația. Încearcă din nou.');
    } finally {
      setState(item.cui, idle);
    }
  };

  const ignore = async (item: RadarRowItem) => {
    setState(item.cui, { kind: 'ignoring' });
    try {
      await dismissRadarOrganization(item.cui, request);
      await refreshList();
      toast('Organizația a fost ignorată.', {
        action: { label: 'Anulează', onClick: () => void restore(item, false) },
      });
    } catch (cause) {
      toast.error(commonFailure(cause) ?? 'Nu am putut ignora organizația. Încearcă din nou.');
    } finally {
      setState(item.cui, idle);
    }
  };

  return {
    stateOf: (cui: string) => states.get(cui) ?? idle,
    add: (item: RadarRowItem) => void add(item),
    ignore: (item: RadarRowItem) => void ignore(item),
    restore: (item: RadarRowItem) => void restore(item, true),
  };
}
