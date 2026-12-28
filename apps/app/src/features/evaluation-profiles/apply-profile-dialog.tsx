import { Button } from '@ssm-usor/ui/components/button';
import { Notice } from '@ssm-usor/ui/components/notice';
import { useState } from 'react';

import {
  getListEvaluationProfileChoicesQueryKey,
  useApplyEvaluationProfile,
  useListEvaluationProfileChoices,
} from '@/api/generated/api';
import { useApi } from '@/api/use-api';
import { FormDialogContent, ResponsiveFormDialog } from '@/components/form-dialog';
import { useSavedToast } from '@/features/missing-data/saved-toast';
import { evaluationFailure } from '@/features/risk-evaluations/evaluation-failure';
import {
  evaluationTitle,
  factorCountLabel,
  type RiskEvaluation,
} from '@/features/risk-evaluations/risk-evaluation-schema';
import { useEvaluationCache } from '@/features/risk-evaluations/use-evaluation-cache';

import { ProfileChoices } from './profile-choices';
import { isProfileArchived } from './profile-schema';
import { useProfileCache } from './use-profile-cache';

function addedFactorsMessage(added: number, profileName: string) {
  if (added === 0) return `„${profileName}” nu mai are factori; fișa a rămas cum era.`;
  return added === 1
    ? `Un factor din „${profileName}” a fost adăugat în fișă.`
    : `${factorCountLabel(added)} din „${profileName}” au fost adăugați în fișă.`;
}

export function ApplyProfileDialog({
  evaluation,
  open,
  onClose,
}: {
  evaluation: RiskEvaluation;
  open: boolean;
  onClose: () => void;
}) {
  const { request, key } = useApi();
  const savedToast = useSavedToast();
  const cache = useEvaluationCache(evaluation.clientId);
  const profileCache = useProfileCache();
  const profiles = useListEvaluationProfileChoices({
    request,
    query: { queryKey: key(getListEvaluationProfileChoicesQueryKey()), enabled: open },
  });
  const apply = useApplyEvaluationProfile({ request });
  const [selected, setSelected] = useState('');
  const [error, setError] = useState<string | null>(null);
  const chosen = profiles.data?.items.find((profile) => profile.id === selected);

  function close() {
    setSelected('');
    setError(null);
    onClose();
  }

  async function applyProfile() {
    if (!chosen) return;
    setError(null);
    try {
      const result = await apply.mutateAsync({
        clientId: evaluation.clientId,
        evaluationId: evaluation.id,
        data: { profileId: chosen.id },
      });
      await Promise.all([cache.saved(result.evaluation), profileCache.applied(chosen.id)]);
      savedToast(addedFactorsMessage(result.addedFactorCount, chosen.name));
      close();
    } catch (cause) {
      if (isProfileArchived(cause)) {
        setSelected('');
        setError(`„${chosen.name}” a fost arhivată între timp. Alege altă evaluare.`);
        await profiles.refetch();
        return;
      }
      setError(
        evaluationFailure(
          cause,
          'Nu am putut aplica evaluarea. Verifică conexiunea și încearcă din nou.'
        )
      );
    }
  }

  return (
    <ResponsiveFormDialog open={open} onClose={close}>
      <FormDialogContent
        data-testid="apply-profile-dialog"
        className="sm:max-w-lg"
        title="Aplică din bibliotecă"
        description={
          <>
            Factorii evaluării alese, cu clasele, măsurile și câmpurile planului, se adaugă după cei
            pe care{' '}
            <span className="font-medium text-foreground">{evaluationTitle(evaluation)}</span> îi
            are deja. Sistemul de muncă al evaluării completează doar câmpurile goale ale fișei.
            Ajustează apoi clasele la acest client.
          </>
        }
        saving={apply.isPending}
        error={
          error && (
            <Notice variant="destructive" data-testid="apply-profile-error">
              {error}
            </Notice>
          )
        }
        footer={
          <>
            <Button type="button" variant="ghost" disabled={apply.isPending} onClick={close}>
              Renunță
            </Button>
            <Button
              type="button"
              data-testid="apply-profile-confirm"
              disabled={apply.isPending || !chosen}
              onClick={() => void applyProfile()}
            >
              {apply.isPending ? 'Se aplică…' : 'Aplică evaluarea'}
            </Button>
          </>
        }
      >
        <div className="grid gap-4">
          <ProfileChoices
            profiles={profiles}
            selected={selected}
            disabled={apply.isPending}
            onSelect={setSelected}
          />
        </div>
      </FormDialogContent>
    </ResponsiveFormDialog>
  );
}
