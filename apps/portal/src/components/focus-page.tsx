import { Trans, useLingui } from '@lingui/react/macro';
import { useCanGoBack, useRouter } from '@tanstack/react-router';
import { Check, X } from 'lucide-react';
import { type ReactNode, useEffect, useRef } from 'react';

type Progress = {
  at: number;
  of: number;
  /** Instead of „Pasul 2 din 3”. */
  label?: string;
};

/**
 * A screen with one thing to do, on a route with `staticData.focusPage`, which leaves out the
 * portal's own header. `screen` names what is shown: when it changes, the new heading takes focus.
 */
export function FocusPage({
  testId,
  title,
  progress,
  screen,
  children,
}: {
  testId: string;
  title: string;
  progress?: Progress;
  screen: string;
  children: ReactNode;
}) {
  const main = useRef<HTMLElement>(null);
  const shown = useRef(screen);

  useEffect(() => {
    if (shown.current === screen) return;
    shown.current = screen;
    window.scrollTo(0, 0);
    // A screen that starts with a field to fill in, such as the code, has already focused it.
    if (main.current?.contains(document.activeElement)) return;
    main.current?.querySelector<HTMLElement>('h1')?.focus({ preventScroll: true });
  }, [screen]);

  return (
    <>
      <FocusHeader title={title} progress={progress} />
      <main
        ref={main}
        key={screen}
        data-testid={testId}
        className="mx-auto w-full max-w-[40rem] pt-6 pr-[max(1.25rem,env(safe-area-inset-right))] pb-8 pl-[max(1.25rem,env(safe-area-inset-left))] sm:pt-12 sm:pb-14"
      >
        <div className="grid gap-5">{children}</div>
      </main>
    </>
  );
}

function FocusHeader({ title, progress }: { title: string; progress?: Progress }) {
  const { t } = useLingui();
  const router = useRouter();
  const canGoBack = useCanGoBack();

  function leave() {
    if (canGoBack) router.history.back();
    else void router.navigate({ to: '/' });
  }

  return (
    <header className="border-b bg-card pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)]">
      <div className="flex min-h-14 items-center gap-1 px-2">
        <button
          type="button"
          data-testid="focus-close"
          aria-label={t`Închide`}
          onClick={leave}
          className="grid size-11 shrink-0 place-items-center rounded-md transition-colors hover:bg-secondary focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          <X aria-hidden="true" className="size-5.5" />
        </button>
        <p data-replay-copy className="min-w-0 flex-1 py-1 leading-snug font-semibold">
          {title}
        </p>
        <p
          data-replay-copy
          data-testid="focus-step"
          aria-live="polite"
          className="shrink-0 pr-3 text-sm text-muted-foreground tabular-nums"
        >
          {progress &&
            (progress.label ?? (
              <Trans>
                Pasul {progress.at} din {progress.of}
              </Trans>
            ))}
        </p>
      </div>
      {progress && (
        <div aria-hidden="true" className="h-1 bg-secondary">
          <div
            className="h-full bg-accent transition-[width] motion-reduce:transition-none"
            style={{ width: `${(100 * progress.at) / progress.of}%` }}
          />
        </div>
      )}
    </header>
  );
}

export function StepHeading({
  title,
  description,
  replayCopy = true,
}: {
  title: ReactNode;
  description?: ReactNode;
  // Off where the title or the description holds a name or anything else about a person.
  replayCopy?: boolean;
}) {
  return (
    <div className="grid gap-1.5">
      <h1
        tabIndex={-1}
        data-replay-copy={replayCopy || undefined}
        className="text-[1.625rem] leading-tight font-semibold tracking-tight wrap-anywhere outline-none"
      >
        {title}
      </h1>
      {description && <p data-replay-copy={replayCopy || undefined}>{description}</p>}
    </div>
  );
}

export function SuccessBadge() {
  return (
    <span
      aria-hidden="true"
      className="mt-4 grid size-16 place-items-center rounded-full bg-accent text-accent-foreground"
    >
      <Check className="size-8.5" />
    </span>
  );
}
