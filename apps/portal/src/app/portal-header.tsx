import { useLingui } from '@lingui/react/macro';
import { cn } from '@ssm-usor/ui/lib/utils';
import { Link } from '@tanstack/react-router';

import { Logo } from '@/components/logo';
import { pageColumn } from '@/components/page';
import { useTodos } from '@/features/home/todo';
import { ParticipantLanguagePicker } from '@/features/language/language-picker';
import type { Participation } from '@/features/participation/participation-context';
import { ThemePicker } from '@/features/theme/theme-picker';

import { AccountMenu } from './account-menu';
import { placesOf } from './places';
import { PortalMenu } from './portal-menu';
import { TodoCount } from './todo-count';

export function PortalHeader({ participation }: { participation: Participation }) {
  const { t, i18n } = useLingui();
  const places = placesOf(participation);
  const { todos, isPending, isError } = useTodos(participation);
  const todoCount = isPending || isError ? 0 : todos.length;
  return (
    // A phone on its side is too short to give a strip of it to the header.
    <header className="sticky top-0 z-30 border-b bg-card [@media(max-height:30rem)]:static">
      <div className={cn(pageColumn, 'flex h-15 items-center gap-2 lg:h-16 lg:gap-8')}>
        <div className="-ml-3 lg:hidden">
          <PortalMenu participation={participation} places={places} todoCount={todoCount} />
        </div>
        <Link
          to="/"
          aria-label={t`SSM Ușor, acasă`}
          className="flex h-11 shrink-0 items-center rounded-md focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          <Logo alt="" className="h-9 w-auto" />
        </Link>
        <nav
          aria-label={t`Locurile portalului`}
          data-testid="places"
          className="hidden self-stretch lg:block"
        >
          <ul className="flex h-full gap-6">
            {places.map(({ to, testId, label, icon: Icon }) => (
              <li key={to}>
                <Link
                  to={to}
                  activeOptions={{ exact: to === '/' }}
                  data-replay-copy
                  data-testid={`place-${testId}`}
                  className="flex h-full items-center gap-2 text-[0.9375rem] font-medium whitespace-nowrap text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none focus-visible:ring-inset data-[status=active]:text-foreground data-[status=active]:shadow-[inset_0_-2px_0_var(--primary)]"
                >
                  <Icon aria-hidden="true" className="size-4.5" />
                  {i18n._(label)}
                  {to === '/' && <TodoCount count={todoCount} />}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className="ml-auto flex min-w-0 items-center gap-3">
          <ThemePicker />
          <div className="hidden min-w-0 items-center gap-3 lg:flex">
            <ParticipantLanguagePicker participation={participation} />
            <AccountMenu participation={participation} />
          </div>
        </div>
      </div>
    </header>
  );
}
