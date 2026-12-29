import { Button } from '@ssm-usor/ui/components/button';
import { NativeSelect, NativeSelectOption } from '@ssm-usor/ui/components/native-select';
import { Notice } from '@ssm-usor/ui/components/notice';
import { useState } from 'react';

import {
  getListRiskEvaluationsQueryKey,
  useCopyRiskFactors,
  useListRiskEvaluations,
} from '@/api/generated/api';
import { useApi } from '@/api/use-api';
import { replayShow } from '@/app/observability/replay-masking';
import {
  FormDialogCancel,
  FormDialogContent,
  ResponsiveFormDialog,
} from '@/components/form-dialog';
import { Field } from '@/components/form-field';
import { LoadFailed } from '@/components/load-failed';
import { useSavedToast } from '@/features/missing-data/saved-toast';

import { evaluationFailure } from './evaluation-failure';
import { evaluationTitle, factorCountLabel, type RiskEvaluation } from './risk-evaluation-schema';
import { useEvaluationCache } from './use-evaluation-cache';

export function CopyRiskFactorsDialog({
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
  const evaluations = useListRiskEvaluations(evaluation.clientId, {
    request,
    query: {
      queryKey: key(getListRiskEvaluationsQueryKey(evaluation.clientId)),
      enabled: open,
    },
  });
  const copy = useCopyRiskFactors({ request });
  const [source, setSource] = useState('');
  const [error, setError] = useState<string | null>(null);
  const sources = (evaluations.data?.items ?? []).filter(
    (candidate) => candidate.id !== evaluation.id && candidate.factorCount > 0
  );

  function close() {
    setSource('');
    setError(null);
    onClose();
  }

  async function copyFactors() {
    setError(null);
    try {
      const result = await copy.mutateAsync({
        clientId: evaluation.clientId,
        evaluationId: evaluation.id,
        data: { fromEvaluationId: source },
      });
      await cache.saved(result.evaluation);
      savedToast(
        `Fișa are acum ${factorCountLabel(result.evaluation.factors.length).toLowerCase()}.`
      );
      close();
    } catch (cause) {
      setError(
        evaluationFailure(
          cause,
          'Nu am putut copia factorii. Verifică conexiunea și încearcă din nou.'
        )
      );
    }
  }

  return (
    <ResponsiveFormDialog open={open} onClose={close}>
      <FormDialogContent
        data-testid="risk-factors-copy-dialog"
        className="sm:max-w-md"
        title="Copiază factorii altei fișe"
        description={
          <>
            Factorii fișei alese, cu clasele și măsurile lor, se adaugă după cei pe care{' '}
            <span className="font-medium text-foreground">{evaluationTitle(evaluation)}</span> îi
            are deja. Ajustează apoi clasele la acest loc de muncă.
          </>
        }
        dirty={source !== ''}
        saving={copy.isPending}
        footer={
          <>
            <FormDialogCancel disabled={copy.isPending} />
            <Button
              type="button"
              data-testid="risk-factors-copy-confirm"
              disabled={copy.isPending || !source}
              onClick={() => void copyFactors()}
            >
              {copy.isPending ? 'Se copiază…' : 'Copiază'}
            </Button>
          </>
        }
      >
        <div className="grid gap-4">
          {error && (
            <Notice variant="destructive" data-testid="risk-factors-copy-error">
              {error}
            </Notice>
          )}
          {evaluations.isError ? (
            <LoadFailed error={evaluations.error}>
              Nu am putut încărca fișele de evaluare a riscurilor ale clientului.
            </LoadFailed>
          ) : evaluations.data && sources.length === 0 ? (
            <Notice variant="info" data-testid="risk-factors-copy-none">
              Clientul nu are încă altă fișă de evaluare a riscurilor cu factori.
            </Notice>
          ) : (
            <Field id="risk-factors-copy-source" label="Fișa de la care copiezi" mark="required">
              <NativeSelect
                required
                id="risk-factors-copy-source"
                data-testid="risk-factors-copy-source"
                {...replayShow}
                value={source}
                disabled={copy.isPending || evaluations.isPending}
                onChange={(event) => setSource(event.target.value)}
              >
                <NativeSelectOption value="">Alege o fișă…</NativeSelectOption>
                {sources.map((candidate) => (
                  <NativeSelectOption key={candidate.id} value={candidate.id}>
                    {`${evaluationTitle(candidate)} (${factorCountLabel(candidate.factorCount).toLowerCase()})`}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </Field>
          )}
        </div>
      </FormDialogContent>
    </ResponsiveFormDialog>
  );
}
