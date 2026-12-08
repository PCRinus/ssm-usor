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
      'Ciorna a fost generată când formularului îi lipseau unele date, iar rubricile lor au rămas goale. Dacă le-ai completat între timp, alege „Generează din nou” din meniul documentului. Altfel le poți completa de mână, în editor sau pe hârtie. Dacă îl emiți așa, nu se mai modifică decât printr-o ciornă nouă.',
  },
  annex: {
    typeKey: 'work_accident_fiam_annex',
    name: 'Anexa FIAM',
    fill: 'Completează datele anexei',
    unfilled:
      'Ciorna a fost generată când anexei îi lipseau unele date, iar rubricile lor au rămas goale. Dacă le-ai completat între timp, alege „Generează din nou” din meniul documentului. Altfel le poți completa de mână, în editor sau pe hârtie. Dacă o emiți așa, nu se mai modifică decât printr-o ciornă nouă.',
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
  const [editing, setEditing] = useState(false);
  const data = useFiamData(accident, victim.id);
  const { typeKey, name, fill, unfilled } = kinds[kind];
  const gaps = data.data?.gaps[kind] ?? [];
  const documents = useCaseDocuments(accident);
  const { draft } = revisionsOf(findCaseDocument(documents.data, typeKey, victim.id));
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
            <Button
              size="sm"
              variant="secondary"
              data-testid={`fiam-${kind}-fill`}
              className="max-sm:h-11 max-sm:w-full"
              onClick={() => setEditing(true)}
            >
              <ListChecks aria-hidden="true" />
              {fill}
            </Button>
          )
        }
      >
        <FiamGaps gaps={gaps} testId={`fiam-${kind}-gaps`} />
      </CaseDocumentLine>
      <FiamDialog
        kind={kind}
        accident={accident}
        victim={victim}
        draftExists={Boolean(draft)}
        open={editing}
        onClose={() => setEditing(false)}
      />
    </>
  );
}
