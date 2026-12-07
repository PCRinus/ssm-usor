import type { DeadlineTone } from './work-accident-format';

export const deadlineToneText: Record<DeadlineTone, string> = {
  done: 'text-success-foreground',
  late: 'font-medium text-destructive-foreground',
  todo: 'text-warning-foreground',
  plain: 'text-muted-foreground',
  quiet: 'text-muted-foreground',
};
