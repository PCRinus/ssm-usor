import { DialogContent, DialogTitle } from '@ssm-usor/ui/components/dialog';
import { lazy, Suspense } from 'react';

import { FormDialog } from '@/components/form-dialog';
import { LoadFailed } from '@/components/load-failed';

import type { AccidentCase } from '../steps/step-parts';
import type { Victim } from '../victim-input';
import { useFiamData } from './fiam-data';

const FiamForm = lazy(() => import('./fiam-dialog'));
const FiamAnnexForm = lazy(() => import('./fiam-annex-dialog'));

function Loading() {
  return (
    <DialogContent data-testid="fiam-dialog-loading" className="sm:max-w-xl">
      <DialogTitle>Se încarcă…</DialogTitle>
    </DialogContent>
  );
}

function FiamContent({
  kind,
  accident,
  victim,
  draftExists,
  onClose,
}: {
  kind: 'form' | 'annex' | 'case';
  accident: AccidentCase;
  victim: Victim;
  draftExists: boolean;
  onClose: () => void;
}) {
  const data = useFiamData(accident, victim.id);
  if (data.isError) {
    return (
      <DialogContent className="sm:max-w-xl">
        <DialogTitle>Datele FIAM</DialogTitle>
        <LoadFailed
          error={data.error}
          onRetry={() => void data.refetch()}
          testId="fiam-load-failed"
        >
          Nu am putut încărca datele FIAM.
        </LoadFailed>
      </DialogContent>
    );
  }
  if (!data.data) return <Loading />;
  const Form = kind === 'annex' ? FiamAnnexForm : FiamForm;
  return (
    <Suspense fallback={<Loading />}>
      <Form
        accident={accident}
        victim={victim}
        data={data.data}
        caseOnly={kind === 'case'}
        draftExists={draftExists}
        onClose={onClose}
      />
    </Suspense>
  );
}

export function FiamDialog({
  kind,
  accident,
  victim,
  draftExists,
  open,
  onClose,
}: {
  kind: 'form' | 'annex' | 'case';
  accident: AccidentCase;
  victim: Victim;
  draftExists: boolean;
  open: boolean;
  onClose: () => void;
}) {
  return (
    <FormDialog open={open} onClose={onClose}>
      {open && (
        <FiamContent
          kind={kind}
          accident={accident}
          victim={victim}
          draftExists={draftExists}
          onClose={onClose}
        />
      )}
    </FormDialog>
  );
}
