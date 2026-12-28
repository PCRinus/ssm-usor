import { Checkbox } from '@ssm-usor/ui/components/checkbox';
import { Input } from '@ssm-usor/ui/components/input';
import { Skeleton } from '@ssm-usor/ui/components/skeleton';
import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';

import { replayShow } from '@/app/observability/replay-masking';
import { openedHere } from '@/app/opener';
import { LoadFailed } from '@/components/load-failed';
import { normalizeSearch } from '@/lib/normalize-search';

import { byGroup, groupLabels } from './instruction-schema';
import type { useModuleChoices } from './use-module-choices';

export function ModuleSearch({
  testId,
  value,
  onChange,
}: {
  testId: (suffix: string) => string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <Input
      data-testid={testId('pick-search')}
      {...replayShow}
      type="search"
      placeholder="Caută după titlu…"
      value={value}
      onChange={(event) => onChange(event.target.value)}
      aria-label="Caută o instrucțiune"
    />
  );
}

export function ModuleChecklist({
  modules,
  query,
  selected,
  disabled,
  testId,
  empty,
  onToggle,
}: {
  modules: ReturnType<typeof useModuleChoices>;
  query: string;
  selected: ReadonlySet<string>;
  disabled: boolean;
  testId: (suffix: string) => string;
  empty: ReactNode;
  onToggle: (moduleId: string, checked: boolean) => void;
}) {
  if (modules.isPending) return <Skeleton className="h-32 w-full" />;
  if (modules.isError) {
    return <LoadFailed error={modules.error}>Nu am putut încărca biblioteca.</LoadFailed>;
  }
  if (modules.data.items.length === 0) return empty;

  const needle = normalizeSearch(query.trim());
  const items = modules.data.items.filter(
    (module) => !needle || normalizeSearch(module.title).includes(needle)
  );
  return (
    <div className="grid gap-4">
      {byGroup(items).map(({ group, items: grouped }) => (
        <fieldset key={group} className="grid min-w-0 gap-2">
          <legend className="mb-1 text-[13px] font-semibold text-section-tab-foreground">
            {groupLabels[group]}
          </legend>
          {grouped.map((module) => (
            <label
              key={module.id}
              className="flex cursor-pointer items-center gap-3 rounded-md border px-3 py-2 text-sm hover:bg-muted/50"
            >
              <Checkbox
                data-testid={testId('pick-option')}
                checked={selected.has(module.id)}
                onCheckedChange={(checked) => onToggle(module.id, checked === true)}
                disabled={disabled}
              />
              <span className="min-w-0 flex-1 wrap-anywhere">{module.title}</span>
              <Link
                to="/instructiuni/$moduleId"
                state={openedHere}
                params={{ moduleId: module.id }}
                target="_blank"
                rel="noreferrer"
                className="text-xs text-muted-foreground hover:underline"
                onClick={(event) => event.stopPropagation()}
              >
                Vezi
              </Link>
            </label>
          ))}
        </fieldset>
      ))}
      {items.length === 0 && (
        <p className="text-sm text-muted-foreground">Nicio instrucțiune nu se potrivește.</p>
      )}
    </div>
  );
}
