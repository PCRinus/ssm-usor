import { type FiamOption, fiamOptionKey, searchFiamCodes } from '@ssm-usor/contracts/fiam-codes';
import { Button } from '@ssm-usor/ui/components/button';
import { Combobox } from '@ssm-usor/ui/components/combobox';
import { Popover, PopoverContent, PopoverTrigger } from '@ssm-usor/ui/components/popover';
import { cn } from '@ssm-usor/ui/lib/utils';
import { Check, ChevronsUpDown, Search, X } from 'lucide-react';
import { type ReactNode, useMemo, useRef, useState } from 'react';

import { replayMask } from '@/app/observability/replay-masking';
import { comboboxTriggerClass } from '@/components/combobox-trigger';

// The material agents run to about 1,475 rows; a phone lists a page of matches at a time.
const shownMatches = 60;
const clearKey = ' șterge';

type PickerProps = {
  id: string;
  testId: string;
  options: readonly FiamOption[];
  placeholder: string;
  disabled?: boolean;
  describedBy?: string;
};

function OptionText({ option }: { option: FiamOption }) {
  return (
    <>
      {option.code !== null && (
        <span className="shrink-0 font-medium tabular-nums">{option.code}</span>
      )}
      <span className="min-w-0 flex-1 leading-snug">{option.label}</span>
    </>
  );
}

const rowClass =
  'flex cursor-default items-baseline gap-2 rounded-sm px-2 py-1.5 text-sm outline-none data-highlighted:bg-accent data-highlighted:text-accent-foreground';

/**
 * cmdk sets `aria-selected` to the highlighted row, so a list that has to announce what is chosen
 * runs on Base UI's combobox, inside the same popover as the app's other pickers.
 */
function CodeSearch({
  id,
  testId,
  options,
  disabled,
  describedBy,
  multiple,
  chosen,
  onPick,
  clearable,
  triggerClassName,
  children,
}: Omit<PickerProps, 'placeholder'> & {
  multiple: boolean;
  chosen: readonly string[];
  onPick: (key: string, close: () => void) => void;
  clearable: boolean;
  triggerClassName: string;
  children: ReactNode;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  // A dialog locks scrolling outside its own content, and the list is portaled out of it.
  const [insideDialog, setInsideDialog] = useState(false);
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const matches = useMemo(() => searchFiamCodes(options, search), [options, search]);
  const shown = matches.slice(0, shownMatches);
  const withClear = clearable && !search;

  function close() {
    setOpen(false);
    setSearch('');
  }

  return (
    <Popover
      modal={insideDialog}
      open={open}
      onOpenChange={(next) => {
        if (next) setInsideDialog(Boolean(trigger.current?.closest('[role="dialog"]')));
        if (next) setOpen(true);
        else close();
      }}
    >
      <PopoverTrigger asChild>
        <button
          ref={trigger}
          id={id}
          type="button"
          role="combobox"
          aria-expanded={open}
          aria-describedby={describedBy}
          data-testid={testId}
          disabled={disabled}
          className={cn(comboboxTriggerClass, triggerClassName)}
          {...replayMask}
        >
          {children}
          <ChevronsUpDown className="size-4 shrink-0 opacity-50" aria-hidden="true" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        className="w-(--radix-popover-trigger-width) min-w-72 p-0"
        align="start"
        {...replayMask}
      >
        <Combobox.Root<string, boolean>
          multiple={multiple}
          autoHighlight={!multiple}
          inline
          open
          filter={null}
          value={multiple ? [...chosen] : (chosen[0] ?? null)}
          inputValue={search}
          onInputValueChange={(next, details) => {
            if (!details.isItemPress) setSearch(next);
          }}
          onValueChange={(next, details) => {
            if (details.reason !== 'item-press') return;
            const picked = multiple
              ? ((next as string[]).find((key) => !chosen.includes(key)) ??
                chosen.find((key) => !(next as string[]).includes(key)))
              : (next as string | null);
            if (picked) onPick(picked, close);
          }}
        >
          <div className="flex h-9 items-center gap-2 border-b px-3">
            <Search className="size-4 shrink-0 opacity-50" aria-hidden="true" />
            <Combobox.Input
              data-testid={`${testId}-search`}
              aria-label="Caută după cod sau cuvinte"
              placeholder="Caută după cod sau cuvinte"
              className="h-full min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            />
          </div>
          <Combobox.List aria-label="Coduri" className="max-h-80 overflow-y-auto p-1">
            {withClear && (
              <Combobox.Item
                index={0}
                value={clearKey}
                data-testid={`${testId}-clear`}
                className={cn(rowClass, 'items-center text-muted-foreground')}
              >
                <X className="size-4" aria-hidden="true" />
                Fără cod ales
              </Combobox.Item>
            )}
            {shown.map((option, index) => {
              const key = fiamOptionKey(option);
              return (
                <Combobox.Item
                  key={key}
                  index={index + (withClear ? 1 : 0)}
                  value={key}
                  data-testid={`${testId}-option`}
                  className={rowClass}
                >
                  <OptionText option={option} />
                  <Check
                    className={cn(
                      'ml-auto size-4 shrink-0',
                      chosen.includes(key) ? '' : 'invisible'
                    )}
                    aria-hidden="true"
                  />
                </Combobox.Item>
              );
            })}
          </Combobox.List>
          {shown.length === 0 && (
            <p className="py-6 text-center text-sm">Niciun cod nu se potrivește.</p>
          )}
          {matches.length > shownMatches && (
            <p className="px-2 py-1.5 text-sm text-muted-foreground">
              Încă {matches.length - shownMatches} rezultate. Scrie mai mult ca să le restrângi.
            </p>
          )}
        </Combobox.Root>
      </PopoverContent>
    </Popover>
  );
}

export function FiamCodePicker({
  placeholder,
  value,
  onChange,
  ...props
}: PickerProps & { value: string; onChange: (value: string) => void }) {
  const selected = props.options.find((option) => fiamOptionKey(option) === value);
  return (
    <CodeSearch
      {...props}
      multiple={false}
      chosen={value ? [value] : []}
      clearable={Boolean(value)}
      onPick={(key, close) => {
        onChange(key === clearKey ? '' : key);
        close();
      }}
      triggerClassName={cn('h-auto min-h-11 py-2 text-left', !selected && 'text-muted-foreground')}
    >
      <span className="flex min-w-0 items-baseline gap-2">
        {selected ? <OptionText option={selected} /> : <span>{placeholder}</span>}
      </span>
    </CodeSearch>
  );
}

export function FiamCodesPicker({
  placeholder,
  value,
  onChange,
  ...props
}: PickerProps & { value: readonly string[]; onChange: (value: string[]) => void }) {
  const chosen = props.options.filter((option) => value.includes(fiamOptionKey(option)));

  function toggle(key: string) {
    onChange(value.includes(key) ? value.filter((each) => each !== key) : [...value, key]);
  }

  return (
    <div className="grid gap-2">
      <CodeSearch
        {...props}
        multiple
        chosen={value}
        clearable={false}
        onPick={toggle}
        triggerClassName="text-muted-foreground"
      >
        <span className="truncate">
          {chosen.length === 0
            ? placeholder
            : chosen.length === 1
              ? 'O cauză aleasă; adaugă alta'
              : `${chosen.length} cauze alese; adaugă alta`}
        </span>
      </CodeSearch>
      {chosen.length > 0 && (
        <ul className="grid gap-1" data-testid={`${props.testId}-chosen`} {...replayMask}>
          {chosen.map((option) => {
            const key = fiamOptionKey(option);
            return (
              <li
                key={key}
                className="flex items-baseline gap-2 rounded-md border border-border px-3 py-1.5 text-sm"
              >
                <OptionText option={option} />
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="max-sm:h-11"
                  disabled={props.disabled}
                  aria-label={`Scoate cauza ${option.code ?? ''} ${option.label}`}
                  onClick={() => toggle(key)}
                >
                  Scoate
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
