import { minimumWorkAccidentCommissionSize } from '@ssm-usor/contracts';
import { Button } from '@ssm-usor/ui/components/button';
import { Users } from 'lucide-react';
import { useState } from 'react';

import { replayMask } from '@/app/observability/replay-masking';

import { CommissionDialog } from './commission-dialog';
import { memberName, memberTitle, useOrganizationMembers } from './commission-members';
import type { AccidentCase } from './steps/step-parts';

export function CommissionBlock({
  accident,
  readOnly,
}: {
  accident: AccidentCase;
  readOnly: boolean;
}) {
  const people = useOrganizationMembers().data?.items ?? [];
  const [editing, setEditing] = useState(false);
  const members = [...accident.commission].sort(
    (a, b) => Number(b.role === 'chair') - Number(a.role === 'chair') || a.sortOrder - b.sortOrder
  );
  const tooSmall = accident.commissionWarnings.includes('commission_too_small');
  return (
    <div data-testid="work-accident-commission" className="grid gap-2 text-sm">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Users aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1 font-medium">Comisia de cercetare</span>
      </div>
      {members.length === 0 ? (
        <p className="text-muted-foreground" data-testid="work-accident-commission-empty">
          Nicio persoană numită încă.
        </p>
      ) : (
        <ul className="grid gap-0.5" {...replayMask}>
          {members.map((member) => {
            const title = memberTitle(member, people);
            return (
              <li key={member.id} data-testid="work-accident-commission-member">
                {memberName(member, people)}
                {title && <span className="text-muted-foreground">, {title}</span>}
                {member.role === 'chair' && (
                  <span className="text-muted-foreground"> · președinte</span>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {tooSmall && members.length > 0 && (
        <p data-testid="work-accident-commission-too-small" className="text-warning-foreground">
          Comisia are mai puțin de {minimumWorkAccidentCommissionSize} persoane, cât cere art. 116
          alin. (3).
        </p>
      )}
      {!readOnly && (
        <div>
          <Button
            size="sm"
            variant="secondary"
            data-testid="work-accident-commission-edit"
            className="max-sm:w-full"
            onClick={() => setEditing(true)}
          >
            <Users aria-hidden="true" />
            {members.length === 0 ? 'Numește comisia' : 'Modifică comisia'}
          </Button>
        </div>
      )}
      <CommissionDialog
        accident={accident}
        people={people}
        open={editing}
        onClose={() => setEditing(false)}
      />
    </div>
  );
}
