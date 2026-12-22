import { useLingui } from '@lingui/react/macro';
import { cn } from '@ssm-usor/ui/lib/utils';
import type { ReactNode } from 'react';

import { rowClass, RowContent, rowLayout } from './rows';
import type { DocumentOpening } from './use-preview';

export function OpeningFailure({
  opening,
  className,
}: {
  opening: DocumentOpening;
  className?: string;
}) {
  const { t } = useLingui();
  const failure =
    opening.kind === 'drawn'
      ? opening.failure
      : opening.link.error
        ? t`Nu am putut pregăti documentul. Apasă ca să încerci din nou.`
        : null;
  if (!failure) return null;
  return (
    <p
      data-replay-copy
      role="alert"
      data-testid="document-error"
      className={cn('text-sm text-destructive', className)}
    >
      {failure}
    </p>
  );
}

export function OpeningTrigger({
  opening,
  testId,
  label,
  className,
  children,
}: {
  opening: DocumentOpening;
  testId?: string;
  // For a trigger whose own text does not tell it from the others on the page.
  label?: string;
  className?: string;
  children: ReactNode;
}) {
  if (opening.kind === 'link' && opening.link.href) {
    const { href, target, onClick } = opening.link;
    return (
      <a
        href={href}
        target={target}
        onClick={(event) => void onClick(event)}
        data-testid={testId}
        aria-label={label}
        className={className}
      >
        {children}
      </a>
    );
  }
  return (
    <button
      type="button"
      disabled={opening.kind === 'link' ? !opening.link.error : opening.busy}
      onClick={() => (opening.kind === 'link' ? void opening.link.refetch() : opening.open())}
      data-testid={testId}
      aria-label={label}
      className={className}
    >
      {children}
    </button>
  );
}

export function DocumentRow({
  opening,
  testId,
  children,
  ...content
}: Omit<Parameters<typeof RowContent>[0], 'busy' | 'trailing'> & {
  // Null while the document cannot be opened yet: the row then says why.
  opening: DocumentOpening | null;
  testId?: string;
  children?: ReactNode;
}) {
  const body = (
    <RowContent
      {...content}
      busy={opening?.kind === 'drawn' && opening.busy}
      trailing={opening ? undefined : null}
    />
  );
  return (
    <li>
      {opening ? (
        <>
          <OpeningTrigger opening={opening} testId={testId} className={rowClass}>
            {body}
          </OpeningTrigger>
          <OpeningFailure opening={opening} className="px-4 pb-3" />
        </>
      ) : (
        <div data-testid={testId} className={rowLayout}>
          {body}
        </div>
      )}
      {children}
    </li>
  );
}
