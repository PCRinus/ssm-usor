import { cn } from '@ssm-usor/ui/lib/utils';

// `todo` is amber text with a chevron; an archived client has nothing left to do.
export type CellState = 'todo' | 'done' | 'complete' | 'none';

export const cellLinkClass = (state: CellState, readOnly: boolean) =>
  cn(
    'inline-flex items-center gap-0.5 whitespace-nowrap hover:underline',
    state === 'todo' &&
      (readOnly ? 'text-muted-foreground' : 'font-medium text-warning-foreground'),
    state === 'complete' && 'text-success-foreground',
    state === 'none' && 'text-muted-foreground'
  );
