import { plural } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import { useCloseLabel } from '@ssm-usor/ui/components/close-label';
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from '@ssm-usor/ui/components/sheet';
import { useIsDesktop } from '@ssm-usor/ui/hooks/use-mobile';
import { Link, useLocation } from '@tanstack/react-router';
import { ArrowLeftRight, CircleUserRound, LogOut, Menu, X } from 'lucide-react';
import { useState } from 'react';

import { useSignOut } from '@/features/auth/use-sign-out';
import {
  type Participation,
  useParticipations,
} from '@/features/participation/participation-context';

import type { Place } from './places';
import { TodoCount } from './todo-count';

const entry =
  'flex min-h-12 w-full items-center gap-3 rounded-md px-3 py-1.5 text-left text-base font-medium transition-colors hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none disabled:opacity-60 data-[status=active]:bg-secondary data-[status=active]:font-semibold [&_svg]:size-5';

export function PortalMenu({
  participation,
  places,
  todoCount,
}: {
  participation: Participation;
  places: Place[];
  todoCount: number;
}) {
  const { t, i18n } = useLingui();
  const { participations } = useParticipations();
  const { signOut, busy, failed } = useSignOut();
  const close = useCloseLabel();
  const path = useLocation({ select: ({ pathname }) => pathname });
  const desktop = useIsDesktop();
  // The page it was opened on: the phone's own Back leaves that page and closes the panel with it.
  const [openedOn, setOpenedOn] = useState<string | null>(null);
  if (openedOn !== null && (openedOn !== path || desktop)) setOpenedOn(null);
  // Acasă lists right below what the number counts.
  const waiting = path === '/' ? 0 : todoCount;

  return (
    <Sheet open={openedOn !== null} onOpenChange={(open) => setOpenedOn(open ? path : null)}>
      <SheetTrigger
        data-replay-copy
        data-testid="menu"
        aria-label={
          waiting > 0
            ? t({
                message: plural(waiting, {
                  one: 'Meniu, ai un lucru de făcut',
                  few: 'Meniu, ai # lucruri de făcut',
                  other: 'Meniu, ai # de lucruri de făcut',
                }),
              })
            : t`Meniu`
        }
        className="relative grid size-11 shrink-0 place-items-center rounded-md transition-colors hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
      >
        <Menu aria-hidden="true" className="size-6" />
        {waiting > 0 && (
          <span
            data-testid="menu-count"
            className="absolute top-0 left-6.5 grid h-4.5 min-w-4.5 place-items-center rounded-full bg-accent px-1 text-xs leading-none font-bold text-accent-foreground tabular-nums ring-2 ring-card"
          >
            {waiting}
          </span>
        )}
      </SheetTrigger>
      <SheetContent
        side="left"
        showCloseButton={false}
        aria-describedby={undefined}
        data-testid="menu-panel"
        className="w-72 max-w-full justify-between gap-6 overflow-y-auto bg-card pb-[max(1.5rem,env(safe-area-inset-bottom))] pl-[env(safe-area-inset-left)]"
      >
        <div>
          <div className="flex h-15 items-center justify-between pr-2 pl-5">
            <SheetTitle data-replay-copy className="text-lg">
              <Trans>Meniu</Trans>
            </SheetTitle>
            <SheetClose
              aria-label={close}
              className="grid size-11 place-items-center rounded-md transition-colors hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
            >
              <X aria-hidden="true" className="size-5.5" />
            </SheetClose>
          </div>
          <nav aria-label={t`Locurile portalului`} className="px-2 py-1">
            <ul className="grid gap-1">
              {places.map(({ to, testId, label, icon: Icon }) => (
                <li key={to}>
                  <SheetClose asChild>
                    <Link
                      to={to}
                      activeOptions={{ exact: to === '/' }}
                      data-replay-copy
                      data-testid={`menu-${testId}`}
                      className={entry}
                    >
                      <Icon aria-hidden="true" />
                      <span className="flex-1">{i18n._(label)}</span>
                      {to === '/' && <TodoCount count={todoCount} />}
                    </Link>
                  </SheetClose>
                </li>
              ))}
            </ul>
          </nav>
        </div>
        <div className="grid gap-1 border-t px-2 pt-3">
          <div className="grid gap-0.5 px-3 pb-1.5 wrap-anywhere">
            <p className="text-[0.9375rem] font-semibold">{participation.fullName}</p>
            <p className="text-sm text-muted-foreground">{participation.clientName}</p>
          </div>
          <SheetClose asChild>
            <Link to="/contul-meu" data-replay-copy data-testid="menu-account" className={entry}>
              <CircleUserRound aria-hidden="true" />
              <Trans>Contul meu</Trans>
            </Link>
          </SheetClose>
          {participations.length > 1 && (
            <SheetClose asChild>
              <Link to="/alege" data-replay-copy data-testid="menu-switch" className={entry}>
                <ArrowLeftRight aria-hidden="true" />
                <Trans>Schimbă firma</Trans>
              </Link>
            </SheetClose>
          )}
          <button
            type="button"
            data-replay-copy
            data-testid="menu-sign-out"
            disabled={busy}
            onClick={() => void signOut()}
            className={entry}
          >
            <LogOut aria-hidden="true" />
            <Trans>Ieși din cont</Trans>
          </button>
          {failed && (
            <p data-replay-copy role="alert" className="px-3 text-sm text-destructive">
              <Trans>Nu am putut ieși din cont.</Trans>
            </p>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
