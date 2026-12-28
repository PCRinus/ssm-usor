import {
  type MissingSheetData,
  missingSheetDataLabels,
  type TrainingDomain,
  trainingDomainLabels,
} from '@ssm-usor/contracts';
import { Button } from '@ssm-usor/ui/components/button';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@ssm-usor/ui/components/dialog';
import { Notice } from '@ssm-usor/ui/components/notice';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';

import { openedFromRecord, openedHere } from '@/app/opener';
import { TodoLine } from '@/components/todo-line';
import { useAuth } from '@/features/auth/auth-context';
import { MissingDataList } from '@/features/missing-data/missing-data-list';
import {
  missingCountLabel,
  trainingSheetMissingData,
  trainingSheetMissingGroups,
} from '@/features/missing-data/missing-rows';
import { useStartWayBack } from '@/features/missing-data/way-back';

import { useTrainingSheets } from './use-training-sheets';

const directActionLabels: Record<MissingSheetData, string> = {
  'employee.commute_route': 'Completează traseul',
  'employee.workplace': 'Alege punctul de lucru',
};

export function TrainingSheetReadiness({
  clientId,
  employeeId,
  domain,
  readOnly = false,
}: {
  clientId: string;
  employeeId: string;
  domain: TrainingDomain;
  readOnly?: boolean;
}) {
  const { session } = useAuth();
  const readiness = useTrainingSheets(clientId, employeeId);
  const [open, setOpen] = useState(false);
  const startWayBack = useStartWayBack();
  const sheet = readiness.data?.[domain];
  const label = trainingDomainLabels[domain];

  if (readiness.isError) {
    return (
      <Notice variant="destructive" data-testid={`training-sheet-${domain}-error`}>
        Nu am putut verifica dacă fișa se poate întocmi. Reîncarcă pagina.
      </Notice>
    );
  }
  if (!sheet || sheet.ready) return null;

  const rememberWayBack = () =>
    startWayBack({
      userId: session?.user.id ?? '',
      clientId,
      to: 'training-sheet',
      employeeId,
      domain,
    });

  if (sheet.missing.length === 1) {
    const single = sheet.missing[0]!;
    return (
      <TodoLine
        data-testid={`training-sheet-${domain}-missing`}
        action={
          !readOnly && (
            <Button
              asChild
              variant="secondary"
              size="sm"
              className="max-sm:w-full"
              data-testid={`training-sheet-${domain}-missing-action`}
            >
              <Link
                to="/clienti/$clientId/angajati/$employeeId/editare"
                params={{ clientId, employeeId }}
                search={{ focus: trainingSheetMissingData[single].focus }}
                state={openedFromRecord(`/clienti/${clientId}/angajati/${employeeId}`)}
                onClick={rememberWayBack}
              >
                {directActionLabels[single]}
              </Link>
            </Button>
          )
        }
      >
        Fișa {label} nu se poate întocmi încă: lipsește {missingSheetDataLabels[single]}.
      </TodoLine>
    );
  }

  if (readOnly) {
    return (
      <TodoLine data-testid={`training-sheet-${domain}-missing`}>
        Fișa {label} nu se poate întocmi încă: {missingCountLabel(sheet.missing.length)}.
      </TodoLine>
    );
  }

  const groups = trainingSheetMissingGroups({ missing: sheet.missing, clientId, employeeId });
  return (
    <>
      <TodoLine
        data-testid={`training-sheet-${domain}-missing`}
        action={
          <Button
            variant="secondary"
            size="sm"
            className="max-sm:w-full"
            data-testid={`training-sheet-${domain}-missing-open`}
            onClick={() => setOpen(true)}
          >
            Vezi ce lipsește
          </Button>
        }
      >
        Fișa {label} nu se poate întocmi încă: {missingCountLabel(sheet.missing.length)}.
      </TodoLine>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent data-testid="training-sheet-missing-dialog" className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Ce lipsește pentru fișa {label}</DialogTitle>
            <DialogDescription>
              Fiecare rând te duce la câmpul de completat. După salvare te poți întoarce aici.
            </DialogDescription>
          </DialogHeader>
          <DialogBody className="mt-4">
            <MissingDataList
              groups={groups}
              testId="training-sheet-missing"
              linkState={(target) =>
                target.to === '/clienti/$clientId/angajati/$employeeId/editare'
                  ? openedFromRecord(`/clienti/${clientId}/angajati/${employeeId}`)
                  : openedHere
              }
              onFollow={() => {
                rememberWayBack();
                setOpen(false);
              }}
            />
          </DialogBody>
        </DialogContent>
      </Dialog>
    </>
  );
}
