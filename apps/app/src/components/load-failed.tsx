import { Button } from '@ssm-usor/ui/components/button';
import { Notice } from '@ssm-usor/ui/components/notice';
import type { ReactNode } from 'react';

import { commonFailure } from '@/lib/api-errors';

export function LoadFailed({
  children,
  error,
  onRetry,
  busy,
  testId,
  retryTestId,
  size,
  className,
  retryClassName,
}: {
  children: ReactNode;
  // Given where the cause words the notice: a refusal every page words the same, such as an
  // expired session, replaces the page's own line.
  error?: unknown;
  // Left out where trying again cannot help.
  onRetry?: () => void;
  busy?: boolean;
  testId?: string;
  retryTestId?: string;
  size?: 'sm';
  className?: string;
  retryClassName?: string;
}) {
  return (
    <Notice
      variant="destructive"
      data-testid={testId}
      className={className}
      action={
        onRetry && (
          <Button
            type="button"
            variant="outline"
            size={size}
            className={retryClassName}
            data-testid={retryTestId}
            disabled={busy}
            onClick={onRetry}
          >
            Încearcă din nou
          </Button>
        )
      }
    >
      {(error !== undefined && commonFailure(error)) || children}
    </Notice>
  );
}
