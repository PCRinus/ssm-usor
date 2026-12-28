import { lazy, Suspense } from 'react';

import { FormDialogContent, ResponsiveFormDialog } from '@/components/form-dialog';
import { LoadFailed } from '@/components/load-failed';

import type { AccidentCase } from '../steps/step-parts';
import type { Victim } from '../victim-input';
import { useFiamData } from './fiam-data';

const FiamForm = lazy(() => import('./fiam-dialog'));

function Loading() {
  return (
    <FormDialogContent
      data-testid="fiam-dialog-loading"
      className="sm:max-w-xl"
      title="Se încarcă…"
    >
      {null}
    </FormDialogContent>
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
      <FormDialogContent className="sm:max-w-xl" title="Datele FIAM">
        <LoadFailed
          error={data.error}
          onRetry={() => void data.refetch()}
          testId="fiam-load-failed"
        >
          Nu am putut încărca datele FIAM.
        </LoadFailed>
      </FormDialogContent>
    );
  }
  if (!data.data) return <Loading />;
  return (
    <Suspense fallback={<Loading />}>
      <FiamForm
        kind={kind}
        accident={accident}
        victim={victim}
        data={data.data}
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
    <ResponsiveFormDialog open={open} onClose={onClose}>
      {open && (
        <FiamContent
          kind={kind}
          accident={accident}
          victim={victim}
          draftExists={draftExists}
          onClose={onClose}
        />
      )}
    </ResponsiveFormDialog>
  );
}
