import { useLingui } from '@lingui/react/macro';
import { trainingDomains } from '@ssm-usor/contracts';
import { Link } from '@tanstack/react-router';

import { ListCell, ListRow, ListTable, rowTriggerClass } from '@/components/list-table';
import { StateText, type Tone } from '@/components/rows';
import { employeeNameOf } from '@/features/signing/signing-items';
import { trainingStateTones } from '@/features/training/use-training-status-row';
import { useFormatDate } from '@/lib/format';
import { trainingStateMessages } from '@/lib/labels';

import { byAttention, type Worker } from './worker-attention';

type Cell = { text: string; tone?: Tone; spoken?: string };

export function EmployeesTable({ workers }: { workers: Worker[] }) {
  const { t } = useLingui();
  const trainingCell = useTrainingCell();
  const testsCell = useTestsCell();
  // Without the signatures, which have no column: a worker on top for one would show no reason.
  const { toSolve, upToDate } = byAttention(workers, []);
  return (
    <ListTable
      testId="employees-table"
      columns={[
        { title: t`Nume` },
        { title: t`Post`, className: 'w-44' },
        { title: t`Punct de lucru`, className: 'w-38' },
        { title: t`SSM`, className: 'w-38' },
        { title: t`SU`, className: 'w-38' },
        { title: t`Teste`, className: 'w-28' },
      ]}
    >
      {[...toSolve, ...upToDate].map(({ worker }) => (
        <ListRow key={worker.id} testId="employee-row">
          <ListCell wraps>
            <Link
              to="/angajati/$employeeId"
              params={{ employeeId: worker.id }}
              className={rowTriggerClass}
            >
              {employeeNameOf(worker)}
            </Link>
          </ListCell>
          <ListCell wraps>{worker.position}</ListCell>
          <ListCell wraps>{worker.workplace}</ListCell>
          <ListCell>
            <CellText cell={trainingCell(worker.training.ssm)} />
          </ListCell>
          <ListCell>
            <CellText cell={trainingCell(worker.training.su)} />
          </ListCell>
          <ListCell>
            <CellText cell={testsCell(worker.tests)} />
          </ListCell>
        </ListRow>
      ))}
    </ListTable>
  );
}

function CellText({ cell }: { cell: Cell | null }) {
  if (!cell?.tone) return cell?.text;
  return (
    <>
      {cell.spoken && (
        <span data-replay-copy className="sr-only">
          {cell.spoken}{' '}
        </span>
      )}
      <StateText text={cell.text} tone={cell.tone} className="text-[0.9375rem]" />
    </>
  );
}

function useTrainingCell() {
  const { i18n } = useLingui();
  const formatDate = useFormatDate();
  return ({ state, dueOn }: Worker['training']['ssm']): Cell | null => {
    if (!state) return null;
    return {
      text:
        dueOn && (state === 'current' || state === 'due')
          ? formatDate(dueOn)
          : i18n._(trainingStateMessages[state]),
      ...(state !== 'current' && { tone: trainingStateTones[state] }),
      // A due day differs from the others by colour alone.
      ...(state === 'due' && { spoken: i18n._(trainingStateMessages.due) }),
    };
  };
}

function useTestsCell() {
  const { t } = useLingui();
  return (tests: Worker['tests']): Cell | null => {
    const domains = trainingDomains.map((domain) => tests[domain]);
    if (domains.some(({ awaitingTest }) => awaitingTest !== null)) {
      return { text: t`De susținut`, tone: 'warning' };
    }
    // Nothing awaits after a test from paper that could not be verified, but it is no pass either.
    if (domains.some(({ state }) => state === null || state === 'unverified')) return null;
    return { text: domains.some(({ state }) => state === 'passed') ? t`La zi` : t`Fără test` };
  };
}
