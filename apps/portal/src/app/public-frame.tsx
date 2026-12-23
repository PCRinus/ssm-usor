import { cn } from '@ssm-usor/ui/lib/utils';
import type { ReactNode } from 'react';

import { Logo } from '@/components/logo';
import { DeviceLanguagePicker } from '@/features/language/language-picker';
import { ThemePicker } from '@/features/theme/theme-picker';

import { EntryScene } from './entry-scene';

const cardWidths = { form: 'max-w-105', questions: 'max-w-130', text: 'max-w-160' };

export function PublicFrame({
  testId,
  title,
  description,
  width = 'form',
  languagePicker = <DeviceLanguagePicker />,
  children,
}: {
  testId: string;
  title: ReactNode;
  description?: ReactNode;
  width?: keyof typeof cardWidths;
  languagePicker?: ReactNode;
  children?: ReactNode;
}) {
  return (
    // overflow-clip, not overflow-hidden: <main> must not become a scroll container for the scene.
    <main
      data-testid={testId}
      data-entry-page
      className="relative isolate flex min-h-svh flex-col overflow-clip bg-(--entry-sky)"
    >
      <EntryScene />
      <div className="flex min-h-18 shrink-0 flex-wrap items-center justify-between gap-2 px-4 sm:min-h-26 sm:px-10">
        <Logo alt="SSM Ușor" className="h-9 w-auto sm:h-12" />
        <div className="flex gap-2">
          <ThemePicker />
          {languagePicker}
        </div>
      </div>
      <div className="flex flex-1 flex-col items-center justify-center px-4 pt-2 pb-20 sm:pb-40">
        <div
          className={cn(
            'grid w-full gap-5 rounded-2xl wrap-anywhere border bg-card p-5 text-card-foreground shadow-[0_6px_24px_rgb(24_52_46/0.12)] min-[24rem]:p-6 sm:p-8',
            cardWidths[width]
          )}
        >
          <div className="grid gap-2">
            <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
            {description && (
              <p className="text-[0.9375rem] leading-normal text-muted-foreground">{description}</p>
            )}
          </div>
          {children}
        </div>
      </div>
    </main>
  );
}
