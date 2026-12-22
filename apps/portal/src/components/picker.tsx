import { useCloseLabel } from '@ssm-usor/ui/components/close-label';
import { Popover, PopoverContent, PopoverTrigger } from '@ssm-usor/ui/components/popover';
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from '@ssm-usor/ui/components/sheet';
import { useIsPhone } from '@ssm-usor/ui/hooks/use-mobile';
import { Check, ChevronDown, type LucideIcon, X } from 'lucide-react';
import { type ReactNode, useState } from 'react';

import { rowClass, RowContent } from './rows';

const pillClass =
  'inline-flex h-11 shrink-0 items-center gap-2 rounded-full border bg-card px-3 text-[0.9375rem] font-medium transition-colors hover:bg-secondary focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:outline-none data-[state=open]:bg-secondary';

export interface PickerOption<Value extends string> {
  value: Value;
  label: string;
  lang?: string;
  description?: string;
  icon?: LucideIcon;
}

export function Picker<Value extends string>({
  rowTitle,
  testId,
  label,
  title,
  subtitle,
  options,
  value,
  onChoose,
  children,
}: {
  // Makes the button a row with this title and the chosen option, in place of the children.
  rowTitle?: string;
  testId: string;
  label: string;
  title: string;
  subtitle?: ReactNode;
  options: PickerOption<Value>[];
  value: Value;
  onChoose: (value: Value) => void;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const phone = useIsPhone();
  const close = useCloseLabel();
  const trigger = (
    <button
      type="button"
      data-replay-copy
      data-testid={testId}
      aria-label={label}
      className={rowTitle ? rowClass : pillClass}
    >
      {rowTitle ? (
        <RowContent
          replayCopy
          title={rowTitle}
          value={
            <span data-replay-copy>{options.find((option) => option.value === value)?.label}</span>
          }
        />
      ) : (
        <>
          {children}
          <ChevronDown aria-hidden="true" className="size-4 text-muted-foreground" />
        </>
      )}
    </button>
  );
  const list = (
    <div role="group" aria-label={title} className="grid gap-1">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          data-replay-copy
          lang={option.lang}
          aria-pressed={option.value === value}
          data-testid={`${testId}-${option.value}`}
          onClick={() => {
            setOpen(false);
            if (option.value !== value) onChoose(option.value);
          }}
          className="flex min-h-14 w-full items-center gap-3 rounded-md px-4 py-1.5 text-left text-[1.0625rem] font-medium transition-colors hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:outline-none aria-pressed:bg-secondary aria-pressed:font-semibold"
        >
          {option.icon && <option.icon aria-hidden="true" className="size-5" />}
          <span className="grid flex-1">
            {option.label}
            {option.description && (
              <span className="text-sm font-normal text-muted-foreground">
                {option.description}
              </span>
            )}
          </span>
          {option.value === value && <Check aria-hidden="true" className="size-5" />}
        </button>
      ))}
    </div>
  );

  if (!phone) {
    return (
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>{trigger}</PopoverTrigger>
        <PopoverContent
          align="end"
          sideOffset={8}
          aria-label={title}
          className="w-auto min-w-55 rounded-[0.875rem] p-1.5"
        >
          {list}
        </PopoverContent>
      </Popover>
    );
  }
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>{trigger}</SheetTrigger>
      <SheetContent
        side="bottom"
        showCloseButton={false}
        {...(!subtitle && { 'aria-describedby': undefined })}
        className="max-h-svh gap-4 overflow-y-auto rounded-t-[1.25rem] bg-card px-3 pt-5 pb-[calc(env(safe-area-inset-bottom)+1.5rem)]"
      >
        <div className="flex items-center pl-4">
          <div className="grid flex-1 gap-0.5">
            <SheetTitle data-replay-copy className="text-lg">
              {title}
            </SheetTitle>
            {subtitle && (
              <SheetDescription data-replay-copy className="text-[0.9375rem]">
                {subtitle}
              </SheetDescription>
            )}
          </div>
          <SheetClose
            aria-label={close}
            className="grid size-11 place-items-center rounded-lg transition-colors hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:outline-none"
          >
            <X aria-hidden="true" className="size-5" />
          </SheetClose>
        </div>
        {list}
      </SheetContent>
    </Sheet>
  );
}
