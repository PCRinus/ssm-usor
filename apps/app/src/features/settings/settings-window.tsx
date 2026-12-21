import { Dialog, DialogContent, DialogTitle } from '@ssm-usor/ui/components/dialog';
import { cn } from '@ssm-usor/ui/lib/utils';
import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';

import { WayBackBar } from '@/features/missing-data/way-back-bar';

import { type SettingsSection, settingsSectionLink } from './settings-search';
import { settingsGroups, settingsSectionCopy } from './settings-sections';

// A toast shows above the window, and a click on its button is not a click outside.
const onToast = (event: Event) =>
  event.target instanceof Element && event.target.closest('[data-sonner-toaster]') !== null;

// The menu entry that opened the window is gone by the time it closes.
function focusPageIfLost() {
  if (document.activeElement && document.activeElement !== document.body) return;
  document.getElementById('main-content')?.focus({ preventScroll: true });
}

export function SettingsWindow({
  section,
  sections,
  onClose,
  children,
}: {
  section: SettingsSection;
  sections: readonly SettingsSection[];
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent
        data-testid="settings-window"
        aria-describedby={undefined}
        onPointerDownOutside={(event) =>
          onToast(event.detail.originalEvent) && event.preventDefault()
        }
        // Left alone, the focus goes to the first field and a stray key edits the name.
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          if (event.currentTarget instanceof HTMLElement) event.currentTarget.focus();
        }}
        onCloseAutoFocus={() => queueMicrotask(focusPageIfLost)}
        className="grid h-[min(46.25rem,calc(100svh-2rem))] grid-cols-[14.5rem_minmax(0,1fr)] gap-0 overflow-hidden rounded-xl p-0 sm:max-w-[min(65rem,calc(100%-2rem))]"
      >
        <div className="grid content-start gap-4 overflow-y-auto border-r bg-card px-3 py-5">
          <DialogTitle className="px-2 leading-snug">Setări</DialogTitle>
          <nav aria-label="Secțiunile setărilor" className="grid gap-4">
            {settingsGroups.map((group) => (
              <div key={group.id} className="grid gap-0.5">
                <h3
                  id={`settings-group-${group.id}`}
                  className="flex h-6 items-center px-2 text-xs font-medium text-muted-foreground"
                >
                  {group.label}
                </h3>
                <ul aria-labelledby={`settings-group-${group.id}`} className="grid gap-0.5">
                  {group.sections
                    .filter((key) => sections.includes(key))
                    .map((key) => {
                      const { label, icon: Icon } = settingsSectionCopy[key];
                      return (
                        <li key={key}>
                          <Link
                            {...settingsSectionLink(key)}
                            data-testid="settings-section"
                            aria-current={key === section ? 'page' : undefined}
                            className={cn(
                              'flex h-9 items-center gap-2 rounded-md px-2 text-sm outline-none hover:bg-secondary focus-visible:ring-[3px] focus-visible:ring-ring/50',
                              key === section && 'bg-secondary font-medium'
                            )}
                          >
                            <Icon className="size-4 shrink-0" aria-hidden="true" />
                            {label}
                          </Link>
                        </li>
                      );
                    })}
                </ul>
              </div>
            ))}
          </nav>
        </div>
        <div className="flex min-h-0 min-w-0 flex-col">
          <WayBackBar inWindow />
          <div className="overflow-y-auto px-8 pt-6 pb-8">{children}</div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
