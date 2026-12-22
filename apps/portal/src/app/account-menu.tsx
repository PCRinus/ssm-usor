import { Trans, useLingui } from '@lingui/react/macro';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@ssm-usor/ui/components/dropdown-menu';
import { Link } from '@tanstack/react-router';
import { ArrowLeftRight, ChevronDown, CircleUserRound, LogOut } from 'lucide-react';

import { useSignOut } from '@/features/auth/use-sign-out';
import {
  type Participation,
  useParticipations,
} from '@/features/participation/participation-context';
import { initialsOf } from '@/lib/format';

export function AccountMenu({ participation }: { participation: Participation }) {
  const { t } = useLingui();
  const { participations } = useParticipations();
  const { signOut, busy, failed } = useSignOut();

  return (
    <div className="flex min-w-0 items-center gap-3">
      {failed && (
        <p
          data-replay-copy
          role="alert"
          data-testid="account-menu-error"
          className="text-sm text-destructive"
        >
          <Trans>Nu am putut ieși din cont.</Trans>
        </p>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger
          data-testid="account-menu"
          aria-label={t`Contul tău: ${participation.fullName}, ${participation.clientName}`}
          className="flex min-w-0 items-center gap-2.5 rounded-full py-1 pr-2.5 pl-1 text-left transition-colors hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none data-[state=open]:bg-muted"
        >
          {/* A name that does not fit beside the places wraps to a second line, out of sight. */}
          <span className="flex h-9 min-w-9 flex-wrap justify-end gap-x-2.5 overflow-hidden">
            <span
              aria-hidden="true"
              className="grid size-9 shrink-0 place-items-center rounded-full bg-secondary text-[0.8125rem] font-semibold"
            >
              {initialsOf(participation.fullName)}
            </span>
            <span className="flex h-9 items-center text-[0.9375rem] font-semibold whitespace-nowrap">
              {participation.fullName}
            </span>
          </span>
          <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          sideOffset={8}
          className="w-64 rounded-[0.875rem] p-1.5 *:h-12 *:gap-3 *:rounded-md *:px-4 *:text-base *:font-medium"
        >
          {participations.length > 1 && (
            <DropdownMenuItem asChild data-testid="account-menu-switch">
              <Link data-replay-copy to="/alege">
                <ArrowLeftRight aria-hidden="true" className="size-5 text-foreground" />
                <Trans>Schimbă firma</Trans>
              </Link>
            </DropdownMenuItem>
          )}
          <DropdownMenuItem asChild data-testid="account-menu-account">
            <Link data-replay-copy to="/contul-meu">
              <CircleUserRound aria-hidden="true" className="size-5 text-foreground" />
              <Trans>Contul meu</Trans>
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem
            data-replay-copy
            data-testid="account-menu-sign-out"
            disabled={busy}
            onSelect={() => void signOut()}
          >
            <LogOut aria-hidden="true" className="size-5 text-foreground" />
            <Trans>Ieși din cont</Trans>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
