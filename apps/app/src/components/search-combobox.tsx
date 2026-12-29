import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from '@ssm-usor/ui/components/command';
import { Popover, PopoverContent, PopoverTrigger } from '@ssm-usor/ui/components/popover';
import { cn } from '@ssm-usor/ui/lib/utils';
import { Check, ChevronsUpDown, Plus, X } from 'lucide-react';
import { type ReactNode, useRef, useState } from 'react';

import { replayMask, replayShow } from '@/app/observability/replay-masking';

import { comboboxTriggerClass } from './combobox-trigger';

export interface ComboboxItem {
  value: string;
  label: string;
  description?: string;
  // Text the filter sees; defaults to "<value> <label> <description>".
  search?: string;
}

// The filter receives each item's search text and the query and returns a rank (0 hides the
// item).
export function SearchCombobox({
  id,
  testId,
  items,
  section,
  value,
  onChange,
  onBlur,
  filter,
  placeholder,
  searchPlaceholder,
  emptyMessage,
  clearLabel,
  unknownValue,
  renderUnknown,
  unknownLabel = 'Folosește',
  action,
  disabled,
  required,
  invalid,
  describedBy,
  descriptionClassName,
  descriptionInTrigger = true,
  note,
  personal = false,
}: {
  id: string;
  testId: string;
  items: readonly ComboboxItem[];
  section?: { heading: string; items: readonly ComboboxItem[] };
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  filter: (itemValue: string, search: string) => number;
  placeholder: string;
  searchPlaceholder: string;
  emptyMessage: string;
  clearLabel: string;
  // Lets a query that matches no item be used as the value, for example a code
  // outside the list. Returns the candidate value or null.
  unknownValue?: (search: string) => string | null;
  renderUnknown?: (candidate: string) => ReactNode;
  // The verb in front of the candidate: "Folosește „X”", "Adaugă postul „X”".
  unknownLabel?: string;
  // A row under the list that stays whatever is typed, for what the list cannot offer: adding
  // a new item. It receives the text typed so far.
  // The label may follow the text ("Folosește „X”"), and the row can wait for enough of it.
  action?: {
    label: string | ((search: string) => string);
    testId: string;
    onSelect: (search: string) => void;
    disabled?: (search: string) => boolean;
  };
  disabled?: boolean;
  required?: boolean;
  invalid?: boolean;
  describedBy?: string;
  descriptionClassName?: string;
  // Off where the description helps to choose but would read as part of the chosen value.
  descriptionInTrigger?: boolean;
  // A row above the items until something is typed, for an entry that cannot be chosen yet and
  // says where to complete it.
  note?: ReactNode;
  personal?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  // A dialog swallows wheel and touch scrolling outside its own content, and this popover is
  // portaled out of it. A modal popover takes that lock over, so its list scrolls again.
  const trigger = useRef<HTMLButtonElement>(null);
  const [insideDialog, setInsideDialog] = useState(false);
  const selected = [...items, ...(section?.items ?? [])].find((item) => item.value === value);
  const shownDescription = descriptionInTrigger
    ? selected
      ? selected.description
      : renderUnknown?.(value)
    : undefined;
  const candidate = unknownValue?.(search) ?? null;
  const labelReplay = personal ? replayMask : {};

  function choose(next: string) {
    onChange(next);
    setOpen(false);
    setSearch('');
  }

  function renderItem(item: ComboboxItem) {
    return (
      <CommandItem
        key={item.value}
        value={item.search ?? `${item.value} ${item.label} ${item.description ?? ''}`}
        onSelect={() => choose(item.value)}
      >
        <span
          className={cn(
            'font-medium tabular-nums',
            item.description ? 'shrink-0' : 'min-w-0 flex-1'
          )}
          {...labelReplay}
        >
          {item.label}
        </span>
        {item.description && (
          <span className={cn('min-w-0 flex-1 leading-snug', descriptionClassName)}>
            {item.description}
          </span>
        )}
        <Check
          className={cn('ml-auto size-4 shrink-0', item.value === value ? '' : 'invisible')}
          aria-hidden="true"
        />
      </CommandItem>
    );
  }

  return (
    <Popover
      modal={insideDialog}
      open={open}
      onOpenChange={(next) => {
        if (next) setInsideDialog(Boolean(trigger.current?.closest('[role="dialog"]')));
        setOpen(next);
        if (!next) {
          setSearch('');
          onBlur?.();
        }
      }}
    >
      <PopoverTrigger asChild>
        <button
          ref={trigger}
          id={id}
          type="button"
          role="combobox"
          aria-required={required || undefined}
          aria-expanded={open}
          aria-invalid={invalid}
          aria-describedby={describedBy}
          data-testid={testId}
          disabled={disabled}
          className={cn(comboboxTriggerClass, !value && 'text-muted-foreground')}
        >
          {value ? (
            <span className="flex min-w-0 items-baseline gap-2">
              <span
                className={cn(
                  'font-medium tabular-nums',
                  descriptionInTrigger && (selected?.description || renderUnknown)
                    ? 'shrink-0'
                    : 'truncate'
                )}
                {...labelReplay}
              >
                {selected?.label ?? value}
              </span>
              {shownDescription && (
                <span className="truncate text-muted-foreground">{shownDescription}</span>
              )}
            </span>
          ) : (
            <span className="truncate">{placeholder}</span>
          )}
          <ChevronsUpDown className="size-4 shrink-0 opacity-50" aria-hidden="true" />
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-(--radix-popover-trigger-width) min-w-72 p-0" align="start">
        <Command filter={filter}>
          <CommandInput
            data-testid={`${testId}-search`}
            placeholder={searchPlaceholder}
            value={search}
            onValueChange={setSearch}
            {...(personal ? replayMask : replayShow)}
          />
          <CommandList className="max-h-72">
            <CommandEmpty>{emptyMessage}</CommandEmpty>
            <CommandGroup>
              {value && (
                <CommandItem
                  value="   șterge"
                  data-testid={`${testId}-clear`}
                  onSelect={() => choose('')}
                  className="text-muted-foreground"
                >
                  <X aria-hidden="true" />
                  {clearLabel}
                </CommandItem>
              )}
              {note && !search && (
                <div
                  data-testid={`${testId}-note`}
                  className="px-2 py-1.5 text-sm text-muted-foreground"
                >
                  {note}
                </div>
              )}
              {candidate && (
                <CommandItem value={candidate} onSelect={() => choose(candidate)}>
                  <span className="font-medium">
                    {unknownLabel} „
                    <span className="tabular-nums" {...labelReplay}>
                      {candidate}
                    </span>
                    ”
                  </span>
                  <span className="text-muted-foreground">{renderUnknown?.(candidate)}</span>
                </CommandItem>
              )}
              {items.map(renderItem)}
            </CommandGroup>
            {section && section.items.length > 0 && (
              <CommandGroup heading={section.heading}>{section.items.map(renderItem)}</CommandGroup>
            )}
            {action && (
              <>
                <CommandSeparator alwaysRender />
                <CommandGroup forceMount>
                  <CommandItem
                    forceMount
                    value="   adaugă"
                    data-testid={action.testId}
                    disabled={action.disabled?.(search.trim())}
                    onSelect={() => {
                      const typed = search.trim();
                      setOpen(false);
                      setSearch('');
                      action.onSelect(typed);
                    }}
                  >
                    <Plus aria-hidden="true" />
                    <span {...labelReplay}>
                      {typeof action.label === 'string'
                        ? action.label
                        : action.label(search.trim())}
                    </span>
                  </CommandItem>
                </CommandGroup>
              </>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
