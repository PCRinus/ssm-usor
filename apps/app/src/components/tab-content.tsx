import { cn } from '@ssm-usor/ui/lib/utils';
import type { ComponentProps } from 'react';

import { whiteBlock } from './page-spacing';

// A tab whose content is one list or table holds it in a single white block; any other tab sets
// its sections on the page, each its own title over its own block.
export function TabContent({
  block = false,
  className,
  children,
  ...props
}: ComponentProps<'div'> & { block?: boolean }) {
  return (
    <div data-slot="tab-content" className={cn('min-h-48 pt-6', className)} {...props}>
      {block ? (
        <div data-slot="tab-block" className={cn(whiteBlock, 'overflow-clip')}>
          {children}
        </div>
      ) : (
        children
      )}
    </div>
  );
}
