import { plural } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import type { SignatureRequestKind } from '@ssm-usor/contracts';
import { Button } from '@ssm-usor/ui/components/button';
import { Link } from '@tanstack/react-router';
import {
  Check,
  ChevronRight,
  ClipboardCheck,
  type LucideIcon,
  NotebookPen,
  PenLine,
} from 'lucide-react';

import type { SigningItem } from '@/features/signing/signing-items';
import { intlLocaleOf, romanianDayOf, useFormatDate, useFormatNames } from '@/lib/format';
import { testTodoMessage } from '@/lib/labels';

import type { Todo, useTodos } from './todo';

const linkClass =
  'flex w-full items-center gap-3 rounded-[0.625rem] bg-card p-3 text-left transition-colors hover:bg-muted/50 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none';

export function TodoPanel({ todos, isError, refetch }: ReturnType<typeof useTodos>) {
  const { t } = useLingui();
  return (
    <section
      aria-label={t`Ce ai de făcut`}
      data-testid="home-todo"
      className="grid gap-2 rounded-xl border border-(--panel-border) bg-(--panel) p-3"
    >
      {todos.length > 0 && (
        <>
          <h2 data-replay-copy className="px-1 py-0.5 text-lg font-semibold">
            <Trans>Ce ai de făcut</Trans>
          </h2>
          <ul className="grid gap-2">
            {todos.map((todo) => (
              <li key={keyOf(todo)} data-testid="home-todo-item" data-kind={todo.kind}>
                <TodoLink todo={todo} />
              </li>
            ))}
          </ul>
        </>
      )}
      {isError ? (
        <div role="alert" className="grid gap-3 p-2">
          <p data-replay-copy>
            <Trans>Nu am putut verifica tot ce ai de făcut.</Trans>
          </p>
          <Button data-replay-copy variant="outline" className="h-11 sm:w-fit" onClick={refetch}>
            <Trans>Încearcă din nou</Trans>
          </Button>
        </div>
      ) : (
        todos.length === 0 && (
          <div data-replay-copy className="flex items-center gap-3.5 p-2">
            <Badge icon={Check} className="size-12 [&_svg]:size-6.5" />
            <div className="grid gap-0.5">
              <h2 className="text-xl font-semibold">
                <Trans>Ai terminat tot</Trans>
              </h2>
              <p className="text-[0.9375rem]">
                <Trans>Când ai ceva nou de făcut, apare aici.</Trans>
              </p>
            </div>
          </div>
        )
      )}
    </section>
  );
}

const keyOf = (todo: Todo) => {
  if (todo.kind === 'sign') return 'sign';
  return todo.kind === 'test' ? `${todo.domain}-${todo.test}` : todo.statement.id;
};

function TodoLink({ todo }: { todo: Todo }) {
  const { t, i18n } = useLingui();
  const formatDate = useFormatDate();
  const signing = useSigningText();

  if (todo.kind === 'sign') {
    return (
      <Link to="/semneaza" data-testid="home-sign" className={linkClass}>
        <TodoContent icon={PenLine} {...signing(todo.items)} />
      </Link>
    );
  }
  if (todo.kind === 'test') {
    return (
      <Link
        to="/instruiri/test/$domain/$test"
        params={{ domain: todo.domain, test: todo.test }}
        data-testid="home-test"
        className={linkClass}
      >
        <TodoContent
          icon={ClipboardCheck}
          title={i18n._(testTodoMessage(todo.domain, todo.test))}
          description={
            todo.inProgress
              ? t`L-ai început; continui de unde ai rămas.`
              : t`Zece întrebări, fără grabă`
          }
        />
      </Link>
    );
  }
  const { statement } = todo;
  const requester = statement.requestedByName;
  const day = formatDate(romanianDayOf(statement.occurredAt));
  const event =
    statement.role === 'medical_declaration'
      ? t`Evenimentul din ${day}, pentru certificatul medical`
      : t`Evenimentul din ${day}`;
  return (
    <Link
      to="/declaratii/$statementId"
      params={{ statementId: statement.id }}
      data-testid="home-statement"
      className={linkClass}
    >
      <TodoContent
        icon={NotebookPen}
        title={t`Scrie declarația`}
        description={[event, requester && t`Cerută de ${requester}`].filter(Boolean).join('. ')}
      />
    </Link>
  );
}

function TodoContent({
  icon,
  title,
  description,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
}) {
  return (
    <>
      <Badge icon={icon} className="size-10 [&_svg]:size-5" />
      <span className="grid min-w-0 flex-1 gap-0.5 wrap-anywhere">
        <span className="font-semibold">{title}</span>
        <span className="text-sm text-muted-foreground">{description}</span>
      </span>
      <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
    </>
  );
}

const Badge = ({ icon: Icon, className }: { icon: LucideIcon; className: string }) => (
  <span
    className={`grid shrink-0 place-items-center rounded-full bg-accent text-accent-foreground ${className}`}
  >
    <Icon aria-hidden="true" />
  </span>
);

function useSigningText() {
  const { t, i18n } = useLingui();
  const names = useFormatNames();
  const list = (parts: string[]) =>
    new Intl.ListFormat(intlLocaleOf(i18n.locale), { type: 'conjunction' }).format(parts);

  return (items: SigningItem[]) => {
    const employees = items.flatMap((item) =>
      item.kind === 'agreement' && item.party === 'employer' ? [item.employeeName] : []
    );
    if (employees.length === items.length) {
      return {
        title: t({
          message: plural(employees.length, {
            one: 'Semnează un act adițional',
            few: 'Semnează # acte adiționale',
            other: 'Semnează # de acte adiționale',
          }),
        }),
        description: names(employees),
      };
    }
    const agreements = items.filter((item) => item.kind === 'agreement').length;
    // A person who signs one document in two roles has a request for each.
    const documentsOf = (kind: SignatureRequestKind) =>
      new Set(
        items.flatMap((item) =>
          item.kind === 'request' && item.request.kind === kind
            ? [item.request.record?.id ?? item.request.testSheet?.id ?? item.request.id]
            : []
        )
      ).size;
    const tests = documentsOf('test_sheet');
    const trainings = documentsOf('training_record');
    const total = agreements + tests + trainings;
    const parts = list([
      ...(agreements > 0
        ? [
            t({
              message: plural(agreements, {
                one: 'un act adițional',
                few: '# acte adiționale',
                other: '# de acte adiționale',
              }),
            }),
          ]
        : []),
      ...(trainings > 0
        ? [
            t({
              message: plural(trainings, {
                one: 'o instruire',
                few: '# instruiri',
                other: '# de instruiri',
              }),
            }),
          ]
        : []),
      ...(tests > 0
        ? [
            t({
              message: plural(tests, {
                one: 'o fișă de test',
                few: '# fișe de test',
                other: '# de fișe de test',
              }),
            }),
          ]
        : []),
    ]);
    return {
      title: t({
        message: plural(total, {
          one: 'Semnează un document',
          few: 'Semnează # documente',
          other: 'Semnează # de documente',
        }),
      }),
      description: parts.charAt(0).toLocaleUpperCase(i18n.locale) + parts.slice(1),
    };
  };
}
