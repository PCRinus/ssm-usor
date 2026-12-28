import { clientConflictReasons, countOf, type InstructionDomain } from '@ssm-usor/contracts';
import { toast } from '@ssm-usor/ui/lib/toast';
import { useState } from 'react';

import {
  getJobPositionRiskEvaluation,
  listPositionInstructions,
  useApplyEvaluationProfile,
  useApplyPositionInstructions,
  useCreateRiskEvaluation,
  useDecideProtectiveEquipment,
} from '@/api/generated/api';
import { apiErrorReason } from '@/api/http';
import { useApi } from '@/api/use-api';
import { isProfileArchived } from '@/features/evaluation-profiles/profile-schema';
import { useProfileCache } from '@/features/evaluation-profiles/use-profile-cache';
import { useSavedToast } from '@/features/missing-data/saved-toast';
import { failureReason } from '@/features/risk-evaluations/evaluation-failure';
import { commonFailure } from '@/lib/api-errors';

import { runBulk } from './bulk-run';
import { type JobPositionRow, positionNoun } from './job-position-list';

export type BulkAction = 'equipment' | InstructionDomain | 'evaluation';

const namesShown = 3;

function failedNames(rows: readonly JobPositionRow[]) {
  const names = rows.slice(0, namesShown).map(({ position }) => position.name);
  const more = rows.length - names.length;
  return more > 0 ? `${names.join(', ')} și încă ${more}` : names.join(', ');
}

const isClientArchived = (cause: unknown) =>
  apiErrorReason(cause) === clientConflictReasons.clientArchived;

const isModuleRefused = (cause: unknown) => {
  const reason = apiErrorReason(cause);
  return reason === 'instruction_module_archived' || reason === 'instruction_module_other_domain';
};

// One request per post through the routes a single post uses. A failed post does not undo the
// others, so the summary names what is left to do and `onFinished` gets those posts.
export function useBulkPositionActions(
  clientId: string,
  onFinished: (failedIds: string[]) => void
) {
  const { request, queryClient } = useApi();
  const savedToast = useSavedToast();
  const profileCache = useProfileCache();
  const decide = useDecideProtectiveEquipment({ request });
  const apply = useApplyPositionInstructions({ request });
  const create = useCreateRiskEvaluation({ request });
  const applyProfile = useApplyEvaluationProfile({ request });
  const [running, setRunning] = useState<BulkAction | null>(null);

  // Returns why nothing more could be tried, for the dialog that asked to say it.
  async function run(
    action: BulkAction,
    rows: readonly JobPositionRow[],
    change: (row: JobPositionRow) => Promise<unknown>,
    success: (done: number) => string,
    refused: (cause: unknown) => string | null = () => null
  ): Promise<string | null> {
    setRunning(action);
    const outcome = await runBulk(
      rows,
      change,
      (cause) => isClientArchived(cause) || refused(cause) !== null
    );
    await queryClient.invalidateQueries({
      predicate: ({ queryKey }) => {
        const path = String(queryKey[0]);
        return (
          path.startsWith(`/clients/${clientId}/job-positions`) ||
          path.startsWith(`/clients/${clientId}/risk-evaluations`) ||
          path.startsWith('/instruction-modules')
        );
      },
    });
    setRunning(null);
    const stopped = outcome.stopped ? refused(outcome.stopped.cause) : null;
    if (stopped) return stopped;
    onFinished(outcome.failed.map(({ item }) => item.position.id));
    const [first] = outcome.failed;
    if (!first) {
      savedToast(success(outcome.done.length));
      return null;
    }
    const why = isClientArchived(first.cause)
      ? 'Clientul este arhivat; posturile lui de lucru nu se mai schimbă.'
      : (commonFailure(first.cause) ?? 'Au rămas alese; încearcă din nou.');
    toast.error(
      `Am salvat ${outcome.done.length} din ${positionNoun(rows.length)}. Nu am reușit la: ${failedNames(outcome.failed.map(({ item }) => item))}. ${why}`
    );
    return null;
  }

  return {
    running,

    markNoEquipment: (rows: readonly JobPositionRow[]) =>
      run(
        'equipment',
        rows,
        ({ position }) =>
          decide.mutateAsync({
            clientId,
            jobPositionId: position.id,
            data: { needsProtectiveEquipment: false },
          }),
        (done) =>
          done === 1
            ? 'Am notat că postul nu necesită echipament.'
            : `Am notat că ${positionNoun(done)} nu necesită echipament.`
      ),

    addInstructions: (
      rows: readonly JobPositionRow[],
      domain: InstructionDomain,
      picked: readonly string[]
    ) =>
      run(
        domain,
        rows,
        // The route replaces the post's whole set, so what it applies already goes back with the
        // picks.
        async ({ position }) => {
          const current = await listPositionInstructions(
            clientId,
            position.id,
            { domain },
            request
          );
          const moduleIds = [
            ...new Set([...current.items.map((item) => item.moduleId), ...picked]),
          ];
          await apply.mutateAsync({
            clientId,
            jobPositionId: position.id,
            data: { domain, moduleIds },
          });
        },
        (done) =>
          `Instrucțiunile ${domain === 'su' ? 'SU' : 'SSM'} alese sunt acum la ${positionNoun(done)}.`,
        (cause) =>
          isModuleRefused(cause)
            ? 'O instrucțiune aleasă a fost arhivată sau mutată între timp. Alege din nou.'
            : null
      ),

    addEvaluation: async (rows: readonly JobPositionRow[], profileId: string) => {
      const stopped = await run(
        'evaluation',
        rows,
        async ({ position, evaluation }) => {
          let evaluationId = evaluation?.id;
          if (!evaluationId) {
            try {
              const started = await create.mutateAsync({
                clientId,
                data: { kind: 'job_position', jobPositionId: position.id },
              });
              evaluationId = started.evaluation.id;
            } catch (cause) {
              // Someone else started it meanwhile.
              if (failureReason(cause) !== 'risk_evaluation_exists') throw cause;
              const found = await getJobPositionRiskEvaluation(clientId, position.id, request);
              evaluationId = found.evaluation?.id;
              if (!evaluationId) throw cause;
            }
          }
          await applyProfile.mutateAsync({ clientId, evaluationId, data: { profileId } });
        },
        (done) =>
          `Am aplicat evaluarea la ${countOf(done, 'post', 'posturi')}. Ajustează clasele unde e cazul.`,
        (cause) =>
          isProfileArchived(cause)
            ? 'Evaluarea aleasă a fost arhivată între timp. Alege altă evaluare.'
            : null
      );
      await profileCache.applied(profileId);
      return stopped;
    },
  };
}
