import { Button } from '@ssm-usor/ui/components/button';
import { ListChecks } from 'lucide-react';
import { useState } from 'react';

import { findCaseDocument, revisionsOf, useCaseDocuments } from '../case-documents';
import { CaseDocumentLine } from '../steps/case-document-line';
import type { AccidentCase } from '../steps/step-parts';
import type { Victim } from '../victim-input';
import { useFiamData } from './fiam-data';
import { FiamDialog } from './fiam-dialogs';
import { FiamGaps } from './fiam-gaps';

const kinds = {
  form: {
    typeKey: 'work_accident_fiam',
    name: 'FIAM',
    fill: 'Completează datele FIAM',
    unfilled:
      'Unele rubrici au rămas goale. Completează datele și generează din nou ciorna, sau completează-le de mână. Emis așa, nu se mai modifică decât printr-o ciornă nouă.',
  },
  annex: {
    typeKey: 'work_accident_fiam_annex',
    name: 'Anexa FIAM',
    fill: 'Completează datele anexei',
    unfilled:
      'Unele rubrici au rămas goale. Completează datele și generează din nou ciorna, sau completează-le de mână. Emisă așa, nu se mai modifică decât printr-o ciornă nouă.',
  },
} as const;

export function FiamDocument({
  kind,
  accident,
  victim,
  readOnly,
}: {
  kind: 'form' | 'annex';
  accident: AccidentCase;
  victim: Victim;
  readOnly: boolean;
}) {
  const [editing, setEditing] = useState<'person' | 'case' | null>(null);
  const showCaseEditor =
    kind === 'form' && accident.steps.find((step) => step.step === 'fiam')?.victimId === victim.id;
  const data = useFiamData(accident, victim.id);
  const { typeKey, name, fill, unfilled } = kinds[kind];
  const gaps = data.data?.gaps[kind] ?? [];
  const documents = useCaseDocuments(accident);
  const { draft } = revisionsOf(findCaseDocument(documents.data, typeKey, victim.id));
  const sharedDraftExists = documents.data?.documents.some(
    (document) =>
      (document.typeKey === kinds.form.typeKey || document.typeKey === kinds.annex.typeKey) &&
      revisionsOf(document).draft
  );
  return (
    <>
      <CaseDocumentLine
        accident={accident}
        typeKey={typeKey}
        name={name}
        readOnly={readOnly}
        victimId={victim.id}
        unfilledNote={unfilled}
        fillAction={
          !readOnly && (
            <>
              {showCaseEditor && (
                <Button
                  size="sm"
                  variant="secondary"
                  data-testid="fiam-case-fill"
                  className="max-sm:h-11 max-sm:w-full"
                  onClick={() => setEditing('case')}
                >
                  Datele comune FIAM
                </Button>
              )}
              <Button
                size="sm"
                variant="secondary"
                data-testid={`fiam-${kind}-fill`}
                className="max-sm:h-11 max-sm:w-full"
                onClick={() => setEditing('person')}
              >
                <ListChecks aria-hidden="true" />
                {fill}
              </Button>
            </>
          )
        }
      >
        <FiamGaps gaps={gaps} testId={`fiam-${kind}-gaps`} />
      </CaseDocumentLine>
      <FiamDialog
        kind={editing === 'case' ? 'case' : kind}
        accident={accident}
        victim={victim}
        draftExists={Boolean(editing === 'case' ? sharedDraftExists : draft)}
        open={editing !== null}
        onClose={() => setEditing(null)}
      />
    </>
  );
}
