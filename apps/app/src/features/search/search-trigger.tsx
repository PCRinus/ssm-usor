import { Button } from '@ssm-usor/ui/components/button';
import { cn } from '@ssm-usor/ui/lib/utils';
import { Search } from 'lucide-react';

function isApplePlatform() {
  if (typeof navigator === 'undefined') return false;
  return /mac|iphone|ipad|ipod/i.test(navigator.platform || navigator.userAgent);
}

export function SearchTrigger({
  phone,
  shortcut,
  onOpen,
  className,
}: {
  phone: boolean;
  shortcut: boolean;
  onOpen: () => void;
  className?: string;
}) {
  if (phone) {
    return (
      <Button
        type="button"
        variant="bordered"
        size="icon"
        data-testid="search-trigger"
        aria-label="Caută"
        onClick={onOpen}
        className={cn('bg-card text-muted-foreground shadow-xs', className)}
      >
        <Search aria-hidden="true" className="size-5" />
      </Button>
    );
  }

  const keys = isApplePlatform() ? '⌘K' : 'Ctrl K';

  return (
    <button
      type="button"
      data-testid="search-trigger"
      aria-keyshortcuts={shortcut ? 'Control+K Meta+K' : undefined}
      onClick={onOpen}
      className={cn(
        'group flex h-9 min-w-0 flex-1 items-center gap-2.5 rounded-lg border border-input bg-card px-3 text-left text-sm text-muted-foreground shadow-xs transition-colors hover:bg-secondary hover:text-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none sm:max-w-xs lg:max-w-sm',
        className
      )}
    >
      <Search aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1 truncate">Caută clienți, lucrători, pagini…</span>
      {shortcut && (
        <kbd
          aria-hidden="true"
          className="shrink-0 rounded border border-border bg-secondary px-1.5 py-0.5 font-sans text-[11px] leading-none font-medium text-muted-foreground group-hover:bg-card"
        >
          {keys}
        </kbd>
      )}
    </button>
  );
}
