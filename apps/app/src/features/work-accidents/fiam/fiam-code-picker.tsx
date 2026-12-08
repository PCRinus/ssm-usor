import { type FiamOption, fiamOptionKey, searchFiamCodes } from '@ssm-usor/contracts/fiam-codes';
import { Button } from '@ssm-usor/ui/components/button';
import { Combobox } from '@ssm-usor/ui/components/combobox';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@ssm-usor/ui/components/command';
import { Popover, PopoverContent, PopoverTrigger } from '@ssm-usor/ui/components/popover';
import { cn } from '@ssm-usor/ui/lib/utils';
import { Check, ChevronsUpDown, Search, X } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';

import { replayMask } from '@/app/observability/replay-masking';
import { comboboxTriggerClass } from '@/components/combobox-trigger';

// The material agents run to about 1,475 rows; a phone lists a page of matches at a time.
const shownMatches = 60;

type PickerProps = {
  id: string;
  testId: string;
  options: readonly FiamOption[];
  placeholder: string;
  disabled?: boolean;
  describedBy?: string;
};

function useSearch(options: readonly FiamOption[]) {
  const [search, setSearch] = useState('');
  const matches = useMemo(() => searchFiamCodes(options, search), [options, search]);
  return { search, setSearch, matches, shown: matches.slice(0, shownMatches) };
}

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

function MoreMatches({ total }: { total: number }) {
  if (total <= shownMatches) return null;
  return (
    <p className="px-2 py-1.5 text-sm text-muted-foreground">
      Încă {total - shownMatches} rezultate. Scrie mai mult ca să le restrângi.
    </p>
  );
}

export function FiamCodePicker({
  id,
  testId,
  options,
  placeholder,
  value,
  onChange,
  disabled,
  describedBy,
}: PickerProps & { value: string; onChange: (value: string) => void }) {
  const trigger = useRef<HTMLButtonElement>(null);
  // A dialog locks scrolling outside its own content, and the list is portaled out of it.
  const [insideDialog, setInsideDialog] = useState(false);
  const [open, setOpen] = useState(false);
  const { search, setSearch, matches, shown } = useSearch(options);
  const selected = options.find((option) => fiamOptionKey(option) === value);

  function choose(next: string) {
    onChange(next);
    setOpen(false);
    setSearch('');
  }

  return (
    <Popover
      modal={insideDialog}
      open={open}
      onOpenChange={(next) => {
        if (next) setInsideDialog(Boolean(trigger.current?.closest('[role="dialog"]')));
        setOpen(next);
        if (!next) setSearch('');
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
          className={cn(
            comboboxTriggerClass,
            'h-auto min-h-11 py-2 text-left',
            !selected && 'text-muted-foreground'
          )}
          {...replayMask}
        >
          <span className="flex min-w-0 items-baseline gap-2">
            {selected ? <OptionText option={selected} /> : <span>{placeholder}</span>}
          </span>
          <ChevronsUpDown className="size-4 shrink-0 opacity-50" aria-hidden="true" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        className="w-(--radix-popover-trigger-width) min-w-72 p-0"
        align="start"
        {...replayMask}
      >
        <Command shouldFilter={false}>
          <CommandInput
            data-testid={`${testId}-search`}
            placeholder="Caută după cod sau cuvinte"
            value={search}
            onValueChange={setSearch}
          />
          <CommandList className="max-h-80">
            <CommandEmpty>Niciun cod nu se potrivește.</CommandEmpty>
            <CommandGroup>
              {value && !search && (
                <CommandItem
                  value=" șterge"
                  data-testid={`${testId}-clear`}
                  onSelect={() => choose('')}
                  className="text-muted-foreground"
                >
                  <X aria-hidden="true" />
                  Fără cod ales
                </CommandItem>
              )}
              {shown.map((option) => {
                const key = fiamOptionKey(option);
                return (
                  <CommandItem
                    key={key}
                    value={key}
                    data-testid={`${testId}-option`}
                    onSelect={() => choose(key)}
                    className="items-baseline"
                  >
                    <OptionText option={option} />
                    <Check
                      className={cn('ml-auto size-4 shrink-0', key === value ? '' : 'invisible')}
                      aria-hidden="true"
                    />
                  </CommandItem>
                );
              })}
            </CommandGroup>
            <MoreMatches total={matches.length} />
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

export function FiamCodesPicker({
  id,
  testId,
  options,
  placeholder,
  value,
  onChange,
  disabled,
  describedBy,
}: PickerProps & { value: readonly string[]; onChange: (value: string[]) => void }) {
  const trigger = useRef<HTMLButtonElement>(null);
  const [insideDialog, setInsideDialog] = useState(false);
  const [open, setOpen] = useState(false);
  const { search, setSearch, matches, shown } = useSearch(options);
  const chosen = options.filter((option) => value.includes(fiamOptionKey(option)));

  function toggle(key: string) {
    onChange(value.includes(key) ? value.filter((each) => each !== key) : [...value, key]);
  }

  return (
    <div className="grid gap-2">
      <Popover
        modal={insideDialog}
        open={open}
        onOpenChange={(next) => {
          if (next) setInsideDialog(Boolean(trigger.current?.closest('[role="dialog"]')));
          setOpen(next);
          if (!next) setSearch('');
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
            className={cn(comboboxTriggerClass, 'text-muted-foreground')}
          >
            <span className="truncate">
              {chosen.length === 0
                ? placeholder
                : chosen.length === 1
                  ? 'O cauză aleasă; adaugă alta'
                  : `${chosen.length} cauze alese; adaugă alta`}
            </span>
            <ChevronsUpDown className="size-4 shrink-0 opacity-50" aria-hidden="true" />
          </button>
        </PopoverTrigger>
        <PopoverContent
          className="w-(--radix-popover-trigger-width) min-w-72 p-0"
          align="start"
          {...replayMask}
        >
          <Combobox.Root<string, true>
            multiple
            inline
            open
            filter={null}
            value={value}
            inputValue={search}
            onInputValueChange={(next, details) => {
              if (!details.isItemPress) setSearch(next);
            }}
            onValueChange={(next, details) => {
              if (details.reason === 'item-press') onChange(next);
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
            <Combobox.List aria-label="Cauze" className="max-h-80 overflow-y-auto p-1">
              {shown.map((option, index) => {
                const key = fiamOptionKey(option);
                return (
                  <Combobox.Item
                    key={key}
                    index={index}
                    value={key}
                    data-testid={`${testId}-option`}
                    className="flex cursor-default items-baseline gap-2 rounded-sm px-2 py-1.5 text-sm outline-none data-highlighted:bg-accent data-highlighted:text-accent-foreground"
                  >
                    <OptionText option={option} />
                    <Check
                      className={cn(
                        'ml-auto size-4 shrink-0',
                        value.includes(key) ? '' : 'invisible'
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
            <MoreMatches total={matches.length} />
          </Combobox.Root>
        </PopoverContent>
      </Popover>
      {chosen.length > 0 && (
        <ul className="grid gap-1" data-testid={`${testId}-chosen`} {...replayMask}>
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
                  disabled={disabled}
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
