import {
  assemblyPointPath,
  countOf,
  type CountyCode,
  countyNames,
  fireEquipmentCountPath,
  fireEquipmentKindLabels,
  fireEquipmentKinds,
  type FireExtinguisherNorm,
  fireExtinguisherNormLabels,
  fireExtinguisherNorms,
  fireExtinguishingAgentLabels,
  fireExtinguishingAgents,
  fireInstallationKindLabels,
  fireInstallationKinds,
  foldText,
  importWorkplaceTarget,
  responsiblePersonRoles,
  type StaffCategory,
  substancesStatePath,
  type WorkplaceKind,
  workplaceKindLabels,
  workplaceKinds,
} from '@ssm-usor/contracts';
import { Badge } from '@ssm-usor/ui/components/badge';
import { Button } from '@ssm-usor/ui/components/button';
import { NativeSelect, NativeSelectOption } from '@ssm-usor/ui/components/native-select';
import { cn } from '@ssm-usor/ui/lib/utils';
import { Link } from '@tanstack/react-router';
import {
  ArrowRight,
  BadgeCheck,
  BriefcaseBusiness,
  Clock,
  Copy,
  DoorOpen,
  FlaskConical,
  HardHat,
  Hash,
  ListChecks,
  type LucideIcon,
  MapPin,
  Package,
  ShieldCheck,
  Split,
  UserRound,
  UsersRound,
} from 'lucide-react';
import { type ReactNode, useId, useState } from 'react';

import { replayMask } from '@/app/observability/replay-masking';
import { ResponsiveFormDialog } from '@/components/form-dialog';
import { Masked } from '@/components/replay';
import { WorkplaceDialog, type WorkplaceDraft } from '@/features/clients/workplace-dialog';
import { emptyWorkplaceForm, type WorkplaceFormValues } from '@/features/clients/workplace-schema';
import { warningBadge } from '@/features/documents/pack-styles';
import { missingEssentialsLabel } from '@/features/fire-safety-means/substances-schema';
import {
  JobPositionDialog,
  type JobPositionDraft,
} from '@/features/job-positions/job-position-dialog';
import {
  emptyJobPositionForm,
  type JobPositionFormValues,
  staffCategoryShortLabels,
} from '@/features/job-positions/job-position-schema';
import { allocationLabels } from '@/features/protective-equipment/equipment-schema';

import { DecisionRow } from './decision-row';
import { type Agreement, Includable, SwitchRow } from './include-switch';
import { type ItemDialogField, ItemEditDialog } from './item-edit-dialog';
import { FactRow, FieldCard, type FieldContext } from './review-fields';
import {
  allocationLabel,
  anchorOf,
  askedCounts,
  assemblyPointDecision,
  assemblyPointStates,
  type Blocker,
  chosenCountOption,
  countName,
  countWorkplaceName,
  durationBlockerNote,
  employeeRoleLabel,
  type FieldState,
  type FireEquipmentCount,
  flagNote,
  flagsAt,
  formatFieldValue,
  inactiveOffices,
  itemAlternatives,
  itemFieldLabel,
  itemInferenceNote,
  type ItemList,
  itemName,
  itemsOf,
  itemSources,
  itemSpellingLabel,
  itemSpellings,
  type ItemState,
  itemStates,
  meansTaken,
  nameSpellings,
  personalFlag,
  personalLists,
  roleLabel,
  sameValue,
  secondRegisteredOfficeNote,
  substancesAnswer,
  substancesStateLabels,
  suggestedFields,
  suggestionStates,
  unprovenRoles,
  workplaceIdOf,
} from './review-model';
import {
  EditButton,
  EditedTag,
  KindLine,
  LinkButton,
  PickList,
  PickOption,
  ReviewCard,
  RowNote,
  SourceButton,
  SourceFileNames,
  SpellingChoice,
  Tag,
} from './review-parts';
import { Suggestions } from './review-suggestions';
import { type LabelledSource, type Source } from './review-types';

type ItemsContext = FieldContext & { blockers: Blocker[] };

const text = (value: unknown) =>
  value === null || value === undefined || value === '' ? null : String(value);

function referenceName(
  context: ItemsContext,
  list: 'workplaces' | 'jobPositions',
  value: unknown
): string | null {
  if (value && typeof value === 'object') {
    const reference = value as { name: string | null; id: string | null };
    if (reference.id) {
      const match = itemStates(context.proposal, context.changes, list).find(
        (state) => state.item.id === reference.id
      );
      if (match) return itemName(list, match.values);
    }
    return reference.name;
  }
  if (typeof value === 'string') {
    const match = itemStates(context.proposal, context.changes, list).find(
      (state) => state.item.id === value
    );
    return match ? itemName(list, match.values) : null;
  }
  return null;
}

const referenceId = workplaceIdOf;

function ReferenceValue({
  context,
  list,
  value,
  fallback,
}: {
  context: ItemsContext;
  list: 'workplaces' | 'jobPositions';
  value: unknown;
  fallback: string;
}) {
  const name = referenceName(context, list, value) ?? fallback;
  const id = referenceId(value);
  const target =
    id && itemStates(context.proposal, context.changes, list).find((state) => state.item.id === id);
  if (!target) return name;
  return (
    <Button
      asChild
      variant="outline"
      size="sm"
      className="h-auto min-h-8 max-w-full justify-start whitespace-normal text-left max-sm:min-h-11"
    >
      <Link
        to="/clienti/import/$importId/$section"
        params={{
          importId: context.importId,
          section: list === 'workplaces' ? 'workplaces' : 'job-positions',
        }}
        hash={anchorOf(`${list}.${target.item.id}`)}
        data-testid="import-reference-link"
      >
        <span className="min-w-0 wrap-anywhere">{name}</span>
        <ArrowRight aria-hidden="true" className="size-3.5" />
      </Link>
    </Button>
  );
}

function ReviewDatum({
  icon: Icon,
  label,
  children,
  className,
}: {
  icon: LucideIcon;
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('grid min-w-0 max-w-full content-start gap-1 sm:max-w-md', className)}>
      <dt className="flex items-center gap-2 text-xs text-muted-foreground">
        <Icon aria-hidden="true" className="size-4 shrink-0" />
        {label}
      </dt>
      <dd className="flex min-h-8 min-w-0 items-center pl-6 text-sm font-medium wrap-anywhere text-foreground max-sm:min-h-11">
        {children}
      </dd>
    </div>
  );
}

const blank = (value: unknown) => (value === '' || value === undefined ? null : value);

function changedValues(
  state: ItemState,
  next: Record<string, unknown>,
  previous?: Record<string, unknown>
) {
  const original = state.item as Record<string, unknown>;
  const spelling = (state.item.spelling ?? {}) as Record<string, string>;
  const values: Record<string, unknown> = {};
  for (const [key, raw] of Object.entries(next)) {
    const value = blank(raw);
    const before = blank(
      key === 'workplace' || key === 'jobPosition' ? referenceId(original[key]) : original[key]
    );
    const same = Array.isArray(value)
      ? JSON.stringify(value) === JSON.stringify(before)
      : value === before || (value !== null && before !== null && sameValue(value, before));
    // Choosing the first option still needs an explicit value on confirmation.
    const chosen =
      key !== 'assemblyPoint' &&
      (itemAlternatives(state.item)[key] ||
        (state.list === 'fireEquipment' && key === 'workplace')) &&
      Object.hasOwn(previous ?? {}, key);
    if (chosen || !same || (value !== before && value === spelling[key])) values[key] = value;
  }
  return values;
}

function alternativeLabel(field: string, value: string | number) {
  if (field === 'staffCategory') return staffCategoryShortLabels[value as StaffCategory] ?? value;
  if (field === 'kind') return workplaceKindLabels[value as WorkplaceKind] ?? value;
  if (field === 'extinguisherNorm')
    return fireExtinguisherNormLabels[value as FireExtinguisherNorm]?.label ?? value;
  if (field === 'trainingIntervalMonths') return countOf(Number(value), 'lună', 'luni');
  if (field === 'floorAreaM2') return `${value} m²`;
  return value;
}

function ItemChoices({ state, context }: { state: ItemState; context: ItemsContext }) {
  const group = useId();
  const fields = Object.entries(itemAlternatives(state.item)).filter(
    ([field]) =>
      field !== 'assemblyPoint' &&
      (!context.existingClient ||
        Object.hasOwn(context.changes.items[state.item.id]?.values ?? {}, field) ||
        context.blockers.some(
          (blocker) => blocker.path === `${state.list}.${state.index}.${field}`
        ))
  );
  const sources = (state.item.fieldSources ?? {}) as Record<string, Source[]>;
  return fields.map(([field, alternatives]) => {
    const selected = context.changes.items[state.item.id]?.values?.[field];
    const options = [
      {
        value: state.item[field] as string | number,
        sources: sources[field] ?? state.item.sources,
      },
      ...alternatives,
    ];
    return (
      <div key={field} className="mt-1 grid gap-1.5">
        <KindLine icon={<Split aria-hidden="true" />}>
          Documentele diferă. Alege {itemFieldLabel(field)}.
        </KindLine>
        <PickList label={itemFieldLabel(field)}>
          {options.map((option) => (
            <PickOption
              key={option.value}
              name={group + field}
              checked={selected === option.value}
              onPick={() =>
                context.review.setItem(state.item.id, (current) => ({
                  ...current,
                  values: { ...current.values, [field]: option.value },
                }))
              }
              heading={<SourceFileNames sources={option.sources} />}
              action={
                <SourceButton
                  sources={option.sources}
                  onOpen={() => context.openSource(itemFieldLabel(field), option.sources)}
                />
              }
            >
              <Masked>{alternativeLabel(field, option.value)}</Masked>
            </PickOption>
          ))}
        </PickList>
      </div>
    );
  });
}

function NameChoice({ state, context }: { state: ItemState; context: ItemsContext }) {
  const name = useId();
  const spellings = nameSpellings(context.proposal, state);
  if (spellings.length === 0) return null;
  return (
    <div className="mt-1 grid gap-1.5" data-testid="review-name-spellings">
      <KindLine icon={<Split aria-hidden="true" />}>
        Documentele scriu numele în {countOf(spellings.length, 'fel', 'feluri')}. Păstrează-l pe cel
        corect.
      </KindLine>
      <PickList label="Numele">
        {spellings.map((spelling, index) => (
          <PickOption
            key={spelling.value}
            name={name}
            checked={state.values.fullName === spelling.value}
            onPick={() =>
              context.review.setItem(state.item.id, (current) => {
                const values = Object.fromEntries(
                  Object.entries(current.values ?? {}).filter(([key]) => key !== 'fullName')
                );
                if (index > 0) values.fullName = spelling.value;
                return { ...current, values };
              })
            }
            heading={<SourceFileNames sources={spelling.sources} />}
            action={
              <SourceButton
                sources={spelling.sources}
                onOpen={() => context.openSource(spelling.value, spelling.sources)}
              />
            }
          >
            <Masked>{spelling.value}</Masked>
          </PickOption>
        ))}
      </PickList>
    </div>
  );
}

const switchIdOf = (state: ItemState) => `include-${state.list}-${state.item.id}`;

function setIncluded(context: ItemsContext, state: ItemState, included: boolean) {
  context.review.setItem(state.item.id, (current) => ({
    ...current,
    included: included === state.proposed ? undefined : included,
  }));
}

function ItemRow({
  state,
  context,
  title,
  details,
  sources = itemSources(state),
  onEdit,
  agreement,
  excludable = true,
  ordinal,
  inactive = false,
  decidedElsewhere = [],
}: {
  state: ItemState;
  context: ItemsContext;
  title: string;
  details: ReactNode[];
  sources?: LabelledSource[];
  onEdit?: () => void;
  agreement: Agreement;
  excludable?: boolean;
  ordinal?: number;
  // Fields with a decision row of their own, whose spelling pair goes with it.
  decidedElsewhere?: string[];
  inactive?: boolean;
}) {
  const prefix = `${state.list}.${state.index}`;
  const personal = personalLists.has(state.list);
  const blockers = context.blockers.filter(
    (blocker) => blocker.path === prefix || blocker.path.startsWith(`${prefix}.`)
  );
  const roles = (state.values.roles as string[] | undefined) ?? [];
  const flags = flagsAt(context.proposal, prefix).filter((flag) => {
    const [, , field, role, at] = flag.path.split('.');
    if (flag.code === 'value_not_allowed' && field === 'alternatives') {
      if (inactive || !role) return false;
      const selected =
        role === 'assemblyPoint'
          ? context.changes.fields[assemblyPointPath(state.item.id)]?.option === Number(at) + 1
          : context.changes.items[state.item.id]?.values?.[role] ===
            itemAlternatives(state.item)[role]?.[Number(at)]?.value;
      if (!selected) return false;
    }
    // A suggested value's passages are flagged on its own row, in the suggestions card.
    return (
      field !== 'suggested' &&
      !['missing', 'unknown_reference', 'name_spelled_differently'].includes(flag.code) &&
      (field !== 'roles' || roles.includes(role ?? ''))
    );
  });
  const numberedTitle = (
    <span className="inline-flex min-w-0 items-start gap-2">
      {ordinal !== undefined && (
        <span
          aria-hidden="true"
          data-testid="equipment-item-number"
          className="grid size-5 shrink-0 place-items-center rounded-md bg-secondary text-xs font-semibold tabular-nums"
        >
          {ordinal}
        </span>
      )}
      <span className="min-w-0 text-sm font-medium wrap-anywhere" {...(personal && replayMask)}>
        {title}
      </span>
    </span>
  );
  const row = (toggle?: ReactNode) => (
    <SwitchRow
      title={
        <>
          {numberedTitle}
          {state.edited && <EditedTag />}
        </>
      }
      toggle={toggle}
      details={
        <>
          {!inactive && <ItemChoices state={state} context={context} />}
          {blockers
            .filter(
              (blocker) => blocker.code !== 'choice' && blocker.path !== `${prefix}.existingId`
            )
            .map((blocker) => {
              const field = blocker.path.split('.')[2];
              return (
                <RowNote key={`${blocker.path}-${blocker.code}`} tone="danger">
                  {state.list === 'protectiveEquipment' && field === 'durationMonths'
                    ? durationBlockerNote(blocker.code, state.values)
                    : state.list === 'workplaces' && field === 'isRegisteredOffice'
                      ? secondRegisteredOfficeNote
                      : blocker.code === 'unknown_reference'
                        ? `Alege ${itemFieldLabel(field ?? 'workplace')}.`
                        : blocker.code === 'invalid'
                          ? `Corectează ${field ? itemFieldLabel(field) : 'datele'}.`
                          : `Lipsește ${field ? itemFieldLabel(field) : 'o dată obligatorie'}.`}
                </RowNote>
              );
            })}
          {state.item.otherCompanyName && (
            <Tag tone="info" className="w-fit">
              De la {state.item.otherCompanyName}
            </Tag>
          )}
          {details.filter(Boolean).map((detail, index) => (
            <div key={index} className="min-w-0 text-[13px] text-muted-foreground wrap-anywhere">
              {detail}
            </div>
          ))}
          {itemSpellings(state, context.changes)
            .filter(({ field }) => !decidedElsewhere.includes(field))
            .map(({ field, value, written, keptWritten }) => (
              <div key={field} className="mt-1 grid gap-1">
                <span className="text-[13px] font-medium">{itemSpellingLabel(field)}</span>
                <SpellingChoice
                  personal={personal}
                  label={itemSpellingLabel(field)}
                  corrected={value}
                  written={written}
                  keptWritten={keptWritten}
                  onPick={(keep) =>
                    context.review.setItem(state.item.id, (current) => {
                      const values = Object.fromEntries(
                        Object.entries(current.values ?? {}).filter(([key]) => key !== field)
                      );
                      if (keep) values[field] = written;
                      return { ...current, values };
                    })
                  }
                />
              </div>
            ))}
          <NameChoice state={state} context={context} />
          {flags.map((flag) => (
            <RowNote key={`${flag.path}-${flag.code}`} personal={personalFlag(flag)}>
              {flagNote(flag, context.proposal, context.changes)}
            </RowNote>
          ))}
        </>
      }
      actions={
        <>
          <SourceButton
            sources={sources}
            onOpen={() => context.openSource(title, sources, state.item.otherCompanyName)}
          />
          {onEdit && <EditButton onClick={onEdit} />}
        </>
      }
    />
  );
  return (
    <li
      id={anchorOf(`${state.list}.${state.item.id}`)}
      aria-label={title}
      data-testid="review-item"
      data-included={state.included}
      className={ordinal === undefined ? 'scroll-mt-32 py-3' : 'scroll-mt-32 py-6 sm:py-8'}
    >
      {excludable ? (
        <Includable
          id={switchIdOf(state)}
          name={title}
          personal={personal}
          included={state.included}
          proposed={state.proposed}
          agreement={agreement}
          testId="review-include-item"
          onChange={(included) => setIncluded(context, state, included)}
          collapsed={
            ordinal === undefined
              ? undefined
              : (toggle) => <SwitchRow title={numberedTitle} toggle={toggle} />
          }
        >
          {row}
        </Includable>
      ) : (
        row()
      )}
    </li>
  );
}

function OtherCompanyBox(props: {
  states: ItemState[];
  context: ItemsContext;
  agreement: Agreement;
}) {
  return (
    <OptionalBox
      {...props}
      title="Posibil de la alt client"
      description="Apar doar în pasaje copiate din documentele altei firme. Le preluăm numai dacă le incluzi."
      icon={<Copy className="mt-0.5 size-4" aria-hidden="true" />}
      testId="review-other-company"
    />
  );
}

function OptionalBox({
  states,
  context,
  agreement,
  title,
  description,
  icon,
  testId,
  detail,
}: {
  states: ItemState[];
  context: ItemsContext;
  agreement: Agreement;
  title: string;
  description: string;
  icon: ReactNode;
  testId: string;
  detail?: (state: ItemState) => string;
}) {
  if (states.length === 0) return null;
  return (
    <div
      role="group"
      aria-label={title}
      data-testid={testId}
      className="mt-2 grid gap-2 rounded-lg border border-dashed bg-muted/30 px-4 py-3"
    >
      <div className="grid grid-cols-[1rem_minmax(0,1fr)] gap-x-2.5 gap-y-0.5">
        {icon}
        <span className="text-sm font-medium">{title}</span>
        <span className="col-start-2 text-[13px] text-muted-foreground">{description}</span>
      </div>
      <ul className="grid divide-y divide-border/70">
        {states.map((state) => {
          const name = itemName(state.list, state.values);
          const line = state.item.otherCompanyName
            ? `De la ${state.item.otherCompanyName}`
            : detail?.(state);
          return (
            <li
              key={state.item.id}
              id={anchorOf(`${state.list}.${state.item.id}`)}
              data-testid="review-optional-item"
              className="py-2.5"
            >
              <Includable
                id={switchIdOf(state)}
                name={name}
                included={state.included}
                proposed={state.proposed}
                agreement={agreement}
                testId="review-include-item"
                onChange={(included) => setIncluded(context, state, included)}
              >
                {(toggle) => (
                  <SwitchRow
                    title={
                      <span
                        className="text-sm font-medium wrap-anywhere"
                        {...(personalLists.has(state.list) && replayMask)}
                      >
                        {name}
                      </span>
                    }
                    toggle={toggle}
                    details={
                      line && (
                        <span className="text-[13px] text-muted-foreground wrap-anywhere">
                          {line}
                        </span>
                      )
                    }
                    actions={
                      <SourceButton
                        sources={itemSources(state)}
                        onOpen={() =>
                          context.openSource(name, itemSources(state), state.item.otherCompanyName)
                        }
                      />
                    }
                  />
                )}
              </Includable>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// An entry the documents leave out joins the list once included, so it can be edited there.
const listed = (state: ItemState) => state.proposed || state.included;

const includedCount = (count: number, agreement: Agreement) =>
  count === 0
    ? agreement === 'feminine'
      ? 'niciuna inclusă'
      : 'niciunul inclus'
    : count === 1
      ? agreement === 'feminine'
        ? 'una inclusă'
        : 'unul inclus'
      : `${count} incluse`;

function ListCard({
  title,
  list,
  context,
  agreement,
  render,
  empty,
  untickedBox,
  numbered = false,
  states = itemStates(context.proposal, context.changes, list),
}: {
  title: (count: number) => string;
  list: ItemList;
  context: ItemsContext;
  agreement: Agreement;
  render: (state: ItemState, ordinal: number) => ReactNode;
  empty: string;
  untickedBox?: (states: ItemState[]) => ReactNode;
  numbered?: boolean;
  states?: ItemState[];
}) {
  const rows = states.filter(listed);
  const aside = states.filter((state) => !listed(state));
  const kept = rows.filter((state) => state.included).length;
  const List = numbered ? 'ol' : 'ul';
  return (
    <ReviewCard
      title={`${title(rows.length)}${kept < rows.length ? `, ${includedCount(kept, agreement)}` : ''}`}
      testId={`review-list-${list}`}
    >
      {rows.length === 0 ? (
        <p className="py-2 text-sm text-muted-foreground">{empty}</p>
      ) : (
        <List
          className="divide-y"
          role={numbered ? 'list' : undefined}
          aria-label={numbered ? 'Articole de echipament' : undefined}
        >
          {rows.map((state, index) => render(state, index + 1))}
        </List>
      )}
      {untickedBox?.(aside.filter((state) => state.untickedReason !== 'other_company'))}
      <OtherCompanyBox
        states={aside.filter((state) => state.untickedReason === 'other_company')}
        context={context}
        agreement={agreement}
      />
    </ReviewCard>
  );
}

const quoteAside = (sources: Source[], openSource: () => void) => {
  const first = sources[0];
  if (!first) return null;
  return (
    <figure className="col-span-full min-w-0 rounded-lg border border-info-border/70 bg-info/60">
      <figcaption className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3 p-4 max-sm:[&>button]:h-11 max-sm:[&>button]:w-full">
        <div className="grid min-w-0 flex-1 basis-48 gap-1">
          <h3 className="text-base leading-snug font-semibold text-foreground">Din document</h3>
          <p className="text-sm leading-5 wrap-anywhere text-muted-foreground">
            <Masked>{first.file.split('/').at(-1)}</Masked>
          </p>
        </div>
        <SourceButton sources={sources} onOpen={openSource} />
      </figcaption>
      {first.quote && (
        <blockquote className="mx-4 mb-4 rounded-r-md border-l-2 border-info-border bg-card/70 px-3 py-2.5 text-sm leading-6 whitespace-pre-wrap wrap-anywhere text-foreground">
          {first.quote}
        </blockquote>
      )}
    </figure>
  );
};

const plural = (count: number, one: string, many: string) =>
  count === 1 ? `Un ${one}` : countOf(count, one, many);

const fireTexts = [
  ['assemblyPoint', 'Punctul de adunare'],
  ['combustibleMaterials', 'Materiale combustibile'],
  ['ignitionSources', 'Surse de aprindere'],
  ['fireRiskEquipment', 'Echipamente și mijloace de lucru'],
  ['specificMeasures', 'Măsuri specifice'],
] as const;

const fireTextFields = fireTexts.map(([field]) => field);

function oneOf<T extends string>(values: readonly T[], value: unknown): T | '' {
  return values.includes(value as T) ? (value as T) : '';
}

function fireSheetDetails(values: Record<string, unknown>, spelled: Set<string>): string[] {
  const norm = values.extinguisherNorm as FireExtinguisherNorm | null | undefined;
  const space = [
    values.kind ? (workplaceKindLabels[values.kind as WorkplaceKind] ?? String(values.kind)) : null,
    values.floorAreaM2 != null ? `Suprafața utilă ${String(values.floorAreaM2)} m²` : null,
    norm && !spelled.has('extinguisherNorm')
      ? `Norma de dotare: ${fireExtinguisherNormLabels[norm]?.label ?? String(norm)}`
      : null,
  ].filter(Boolean);
  return [
    space.join(' · '),
    ...fireTexts.flatMap(([field, label]) =>
      text(values[field]) && !spelled.has(field) ? [`${label}: ${String(values[field])}`] : []
    ),
  ].filter(Boolean);
}

function workplaceSources(item: ItemState['item']): Source[] {
  const bySource = new Map<string, Source>();
  const fieldSources = (item.fieldSources ?? {}) as Record<string, Source[]>;
  for (const source of [...item.sources, ...Object.values(fieldSources).flat()]) {
    bySource.set(`${source.file}\u0000${source.quote}`, source);
  }
  return [...bySource.values()];
}

function setAssemblyPoint(
  context: ItemsContext,
  state: ItemState,
  value: string | null | undefined
) {
  context.review.setItem(state.item.id, (current) => {
    const values = Object.fromEntries(
      Object.entries(current.values ?? {}).filter(([key]) => key !== 'assemblyPoint')
    );
    if (value !== undefined) values.assemblyPoint = value;
    return { ...current, values };
  });
}

function AssemblyPointRow({ state, context }: { state: ItemState; context: ItemsContext }) {
  const path = assemblyPointPath(state.item.id);
  const read = String(state.item.assemblyPoint);
  const fieldSources = (state.item.fieldSources ?? {}) as Record<string, Source[]>;
  const written = (state.item.spelling as Record<string, string> | undefined)?.assemblyPoint;
  const current = context.changes.items[state.item.id]?.values ?? {};
  const keptWritten = written !== undefined && current.assemblyPoint === written;
  const decision = assemblyPointDecision(state.item, context.changes);
  const marked = context.changes.fields[path] !== undefined;
  const writeInstead = (value: string | null) => {
    setAssemblyPoint(context, state, value);
    if (marked) context.review.setField(path, null);
  };
  return (
    <FactRow
      id={anchorOf(path)}
      label={itemName('workplaces', state.values)}
      noun="punctul de adunare"
      note="Păstrează-l doar dacă e cel real."
      options={[
        {
          option: 0,
          value: read,
          sources: fieldSources.assemblyPoint ?? state.item.sources,
        },
        ...(itemAlternatives(state.item).assemblyPoint ?? []).map(({ value, sources }, index) => ({
          option: index + 1,
          value: String(value),
          sources,
        })),
      ]}
      decision={decision}
      onKeep={(option) => {
        if ('assemblyPoint' in current && (!keptWritten || option !== 0))
          setAssemblyPoint(context, state, undefined);
        context.review.setField(path, { option });
      }}
      onWrite={writeInstead}
      onEmpty={() => writeInstead(null)}
      onUndecide={() => {
        if ('assemblyPoint' in current && !keptWritten) setAssemblyPoint(context, state, undefined);
        if (marked) context.review.setField(path, null);
      }}
      emptyNote="Nu se preia. Completează-l pe fișa punctului de lucru înainte de a genera documentația SU."
      openSource={context.openSource}
      below={
        written !== undefined &&
        (decision === null || (decision.kind === 'keep' && decision.option === 0)) && (
          <SpellingChoice
            label="Punctul de adunare"
            corrected={read}
            written={written}
            keptWritten={keptWritten}
            onPick={(keep) => setAssemblyPoint(context, state, keep ? written : undefined)}
          />
        )
      }
    />
  );
}

function AssemblyPoints({ context }: { context: ItemsContext }) {
  const states = assemblyPointStates(context.proposal, context.changes, context);
  if (states.length === 0) return null;
  const open = states.filter(
    (state) => assemblyPointDecision(state.item, context.changes) === null
  ).length;
  return (
    <FieldCard
      title="Punctul de adunare"
      icon={MapPin}
      description="Apare pe ce se afișează la fiecare punct de lucru, iar dosarele îl preiau des neschimbat de la alt client. Nu se preia până nu alegi."
      decision
      pending={
        open === 0
          ? null
          : open === 1
            ? 'Mai ai de confirmat punctul de adunare'
            : `Mai ai ${countOf(open, 'lucru', 'lucruri')} de făcut`
      }
      testId="review-assembly-points"
    >
      {states.map((state) => (
        <AssemblyPointRow key={state.item.id} state={state} context={context} />
      ))}
    </FieldCard>
  );
}

function WorkplaceDestination({ state, context }: { state: ItemState; context: ItemsContext }) {
  const { existingWorkplaces: sites, changes, review } = context;
  const chosen = changes.items[state.item.id]?.existingId;
  const target = importWorkplaceTarget(state.values, sites, chosen, state.item.sources);
  const office =
    state.values.isRegisteredOffice === true && sites.some((site) => site.isRegisteredOffice);
  const name = itemName('workplaces', state.values);
  return (
    <div className="grid min-w-0 max-w-lg gap-1.5">
      <label htmlFor={`destination-${state.item.id}`} className="font-medium text-foreground">
        Destinație la client
      </label>
      <NativeSelect
        id={`destination-${state.item.id}`}
        aria-label={`Destinație pentru ${name}`}
        aria-invalid={target === undefined}
        value={target === undefined ? '' : (target ?? 'new')}
        onChange={(event) => {
          const id = event.target.value;
          review.setItem(state.item.id, (current) => ({
            ...current,
            existingId: id === 'new' ? null : id,
          }));
        }}
      >
        <NativeSelectOption value="" disabled>
          Alege punctul de lucru
        </NativeSelectOption>
        {sites.map((site) => (
          <NativeSelectOption key={site.id} value={site.id}>
            {[
              site.name,
              site.isRegisteredOffice ? 'sediu social' : null,
              site.addressLine,
              site.locality,
              site.countyCode,
            ]
              .filter(Boolean)
              .join(' · ')}
          </NativeSelectOption>
        ))}
        {!office && (
          <NativeSelectOption value="new">Adaugă un punct de lucru nou</NativeSelectOption>
        )}
      </NativeSelect>
      {target === undefined && (
        <RowNote tone="danger">
          {office
            ? 'Clientul are deja un sediu social. Verifică dacă este același sediu sau modifică datele propuse.'
            : 'Alege unde se preiau datele și dotările. Dacă punctul de lucru lipsește din lista clientului, adaugă unul nou.'}
        </RowNote>
      )}
    </div>
  );
}

export function WorkplacesSection({ context }: { context: ItemsContext }) {
  const [editing, setEditing] = useState<ItemState | null>(null);
  const { proposal, changes } = context;
  const asked = new Set(
    assemblyPointStates(proposal, changes, context).map((state) => state.item.id)
  );
  const suggestedHere = new Map(
    suggestionStates(proposal, changes, context).map((state) => [
      state.item.id,
      suggestedFields(state, changes),
    ])
  );
  const inactive = inactiveOffices(proposal, changes, context);
  const meansAt = new Set(
    (['fireEquipment', 'fireInstallations'] as const).flatMap((list) =>
      itemStates(proposal, changes, list)
        .filter((state) => state.included)
        .map((state) => workplaceIdOf(state.values.workplace))
    )
  );
  const draft: WorkplaceDraft | null = editing
    ? {
        values: {
          ...emptyWorkplaceForm,
          name: String(editing.values.name ?? ''),
          isRegisteredOffice: Boolean(editing.values.isRegisteredOffice),
          countyCode: String(editing.values.countyCode ?? ''),
          locality: String(editing.values.locality ?? ''),
          addressLine: String(editing.values.addressLine ?? ''),
          activity: String(editing.values.activity ?? ''),
          kind: oneOf(workplaceKinds, editing.values.kind) || 'fixed_space',
          floorAreaM2: editing.values.floorAreaM2 == null ? '' : String(editing.values.floorAreaM2),
          extinguisherNorm: oneOf(fireExtinguisherNorms, editing.values.extinguisherNorm),
          ...Object.fromEntries(
            fireTextFields.map((field) => [field, String(editing.values[field] ?? '')])
          ),
        },
        onSave: (values: WorkplaceFormValues) =>
          context.review.setItem(editing.item.id, (current) => ({
            ...current,
            values: changedValues(
              editing,
              {
                name: values.name.trim(),
                isRegisteredOffice: values.isRegisteredOffice,
                countyCode: values.countyCode || null,
                locality: values.locality.trim() || null,
                addressLine: values.addressLine.trim() || null,
                activity: values.activity.trim() || null,
                kind:
                  editing.values.kind == null && values.kind === 'fixed_space' ? null : values.kind,
                floorAreaM2: /^[0-9]+$/.test(values.floorAreaM2)
                  ? Number(values.floorAreaM2)
                  : null,
                extinguisherNorm: values.extinguisherNorm || null,
                ...Object.fromEntries(
                  fireTextFields.map((field) => [field, values[field].trim() || null])
                ),
              },
              current.values
            ) as Record<string, string | number | boolean | null>,
          })),
        aside: quoteAside(editing.item.sources, () =>
          context.openSource(String(editing.values.name), workplaceSources(editing.item))
        ),
      }
    : null;
  return (
    <>
      <ListCard
        title={(count) => plural(count, 'punct de lucru', 'puncte de lucru')}
        list="workplaces"
        context={context}
        agreement="masculine"
        empty="Documentele nu numesc niciun punct de lucru."
        render={(state) => {
          const address = [
            text(state.values.addressLine),
            text(state.values.locality),
            state.values.countyCode
              ? `jud. ${countyNames[state.values.countyCode as CountyCode] ?? state.values.countyCode}`
              : null,
          ]
            .filter(Boolean)
            .join(', ');
          const rooms = (state.values.rooms as string[] | undefined) ?? [];
          const decidedElsewhere = [
            ...(asked.has(state.item.id) ? ['assemblyPoint'] : []),
            ...(suggestedHere.get(state.item.id) ?? []),
          ];
          return (
            <ItemRow
              key={state.item.id}
              state={state}
              context={context}
              title={`${itemName('workplaces', state.values)}${state.values.isRegisteredOffice ? ' · sediu social' : ''}`}
              details={[
                <dl className="my-2 grid gap-x-8 gap-y-3 sm:flex sm:flex-wrap sm:items-start">
                  <ReviewDatum icon={MapPin} label="Adresă">
                    {address || 'Fără adresă în documente'}
                  </ReviewDatum>
                  {rooms.length > 0 && (
                    <ReviewDatum icon={DoorOpen} label="Încăperi">
                      <ul className="flex flex-wrap gap-1.5">
                        {rooms.map((room, index) => (
                          <li
                            key={`${room}-${index}`}
                            className="rounded-md bg-secondary px-2 py-1"
                          >
                            {room}
                          </li>
                        ))}
                      </ul>
                    </ReviewDatum>
                  )}
                </dl>,
                context.existingClient &&
                  state.included &&
                  (context.existingWorkplaces.length > 0 ||
                    changes.items[state.item.id]?.existingId !== undefined) && (
                    <WorkplaceDestination state={state} context={context} />
                  ),
                ...(inactive.has(state.item.id)
                  ? [
                      'Fără activitate la sediul social: nu primește nici fișă SU, nici mijloace de stingere.',
                      meansAt.has(state.item.id) && (
                        <span data-testid="review-office-means-left-out">
                          Mijloacele de apărare trecute la sediu nu se preiau: acolo nu se
                          desfășoară activitate.
                        </span>
                      ),
                    ]
                  : fireSheetDetails(
                      state.values,
                      new Set([
                        ...itemSpellings(state, context.changes).map(({ field }) => field),
                        ...decidedElsewhere,
                      ])
                    )),
              ]}
              sources={workplaceSources(state.item)}
              agreement="masculine"
              onEdit={() => setEditing(state)}
              inactive={inactive.has(state.item.id)}
              decidedElsewhere={decidedElsewhere}
            />
          );
        }}
      />
      <AssemblyPoints context={context} />
      <Suggestions context={context} />
      <WorkplaceDialog clientId="" editing={null} draft={draft} onClose={() => setEditing(null)} />
    </>
  );
}

export function JobPositionsSection({ context }: { context: ItemsContext }) {
  const [editing, setEditing] = useState<ItemState | null>(null);
  const draft: JobPositionDraft | null = editing
    ? {
        values: {
          ...emptyJobPositionForm,
          name: String(editing.values.name ?? ''),
          staffCategory: (editing.values.staffCategory as StaffCategory | null) ?? '',
          workZone: String(editing.values.workZone ?? ''),
          activities: String(editing.values.activities ?? ''),
          trainingIntervalMonths:
            editing.values.trainingIntervalMonths === null ||
            editing.values.trainingIntervalMonths === undefined
              ? ''
              : String(editing.values.trainingIntervalMonths),
        },
        onSave: (values: JobPositionFormValues) =>
          context.review.setItem(editing.item.id, (current) => ({
            ...current,
            values: {
              ...(current.values?.needsProtectiveEquipment === undefined
                ? {}
                : { needsProtectiveEquipment: current.values.needsProtectiveEquipment }),
              ...(changedValues(
                editing,
                {
                  name: values.name.trim(),
                  staffCategory: values.staffCategory,
                  workZone: values.workZone.trim() || null,
                  activities: values.activities.trim() || null,
                  trainingIntervalMonths: values.trainingIntervalMonths
                    ? Number(values.trainingIntervalMonths)
                    : null,
                },
                current.values
              ) as Record<string, string | number | null>),
            },
          })),
        aside: quoteAside(editing.item.sources, () =>
          context.openSource(String(editing.values.name), itemSources(editing))
        ),
      }
    : null;
  return (
    <>
      <ListCard
        title={(count) => plural(count, 'post', 'posturi')}
        list="jobPositions"
        context={context}
        agreement="masculine"
        empty="Documentele nu numesc niciun post de lucru."
        untickedBox={(states) => (
          <>
            <OptionalBox
              states={states.filter((state) => state.untickedReason === 'instruction_only')}
              context={context}
              agreement="masculine"
              title="Posturi menționate doar în instrucțiuni"
              description="Verifică dacă firma are aceste posturi. Include doar posturile care există la client."
              icon={<BriefcaseBusiness className="mt-0.5 size-4" aria-hidden="true" />}
              testId="review-instruction-only"
            />
            <OptionalBox
              states={states.filter((state) => state.untickedReason === 'management_only')}
              context={context}
              agreement="masculine"
              title="Doar dacă lucrează în firmă cu contract de muncă"
              description="Doar conducerea firmei, fără altă meserie. Un administrator numit prin mandat nu e lucrător și nu are nevoie de post, evaluare sau instruire. Include postul dacă cine îl ocupă are contract de muncă."
              icon={<UserRound className="mt-0.5 size-4" aria-hidden="true" />}
              testId="review-management-only"
              detail={(state) => text(state.values.activities) ?? ''}
            />
          </>
        )}
        render={(state) => (
          <ItemRow
            key={state.item.id}
            state={state}
            context={context}
            title={itemName('jobPositions', state.values)}
            details={[
              <dl className="my-2 grid gap-x-8 gap-y-3 sm:flex sm:flex-wrap sm:items-start">
                <ReviewDatum icon={UsersRound} label="Categorie de personal">
                  {state.values.staffCategory
                    ? staffCategoryShortLabels[state.values.staffCategory as StaffCategory]
                    : 'Categoria de personal lipsește'}
                  {context.changes.items[state.item.id]?.values?.staffCategory === undefined &&
                    itemInferenceNote(state, 'staffCategory') && (
                      <RowNote>{itemInferenceNote(state, 'staffCategory')}</RowNote>
                    )}
                </ReviewDatum>
                {text(state.values.workZone) && (
                  <ReviewDatum icon={MapPin} label="Zona de lucru">
                    {text(state.values.workZone)}
                  </ReviewDatum>
                )}
                {state.values.trainingIntervalMonths != null && (
                  <ReviewDatum icon={Clock} label="Interval de instruire">
                    {state.values.trainingIntervalMonths === 1
                      ? 'Lunar'
                      : `La ${countOf(Number(state.values.trainingIntervalMonths), 'lună', 'luni')}`}
                  </ReviewDatum>
                )}
                {text(state.values.activities) && (
                  <ReviewDatum
                    icon={ListChecks}
                    label="Activități"
                    className="basis-full sm:max-w-none"
                  >
                    <span className="max-w-prose whitespace-pre-line">
                      {text(state.values.activities)}
                    </span>
                  </ReviewDatum>
                )}
              </dl>,
              <EquipmentDecision key="equipment" state={state} context={context} />,
            ]}
            agreement="masculine"
            onEdit={() => setEditing(state)}
          />
        )}
      />
      <JobPositionDialog
        clientId=""
        editing={null}
        draft={draft}
        onClose={() => setEditing(null)}
      />
    </>
  );
}

// Only "needs none" is the documents' to decide: the entries decide that a post needs some.
function EquipmentDecision({ state, context }: { state: ItemState; context: ItemsContext }) {
  if (state.item.needsProtectiveEquipment !== false) return null;
  const undecided = state.values.needsProtectiveEquipment === null;
  const inferred = undecided ? null : itemInferenceNote(state, 'needsProtectiveEquipment');
  const decide = (needsProtectiveEquipment: false | null) =>
    context.review.setItem(state.item.id, (current) => {
      const values = { ...current.values };
      if (needsProtectiveEquipment === null) values.needsProtectiveEquipment = null;
      else delete values.needsProtectiveEquipment;
      return { ...current, values };
    });
  return (
    <span className="flex flex-wrap items-baseline gap-x-2" data-testid="review-equipment-decision">
      {undecided
        ? 'Echipamentul de protecție rămâne de stabilit'
        : 'Nu necesită echipament de protecție'}
      <LinkButton className="text-[13px]" onClick={() => decide(undecided ? false : null)}>
        {undecided ? 'Postul nu necesită echipament' : 'Lasă de stabilit'}
      </LinkButton>
      {inferred && (
        <span
          className="basis-full text-[13px] text-muted-foreground"
          data-testid="review-inferred"
        >
          {inferred}
        </span>
      )}
    </span>
  );
}

function referenceOptions(context: ItemsContext, list: 'workplaces' | 'jobPositions') {
  return itemStates(context.proposal, context.changes, list)
    .filter((state) => state.included)
    .map((state) => ({ value: state.item.id, label: itemName(list, state.values) }));
}

function useItemDialog(context: ItemsContext) {
  const [editing, setEditing] = useState<{ state: ItemState; fields: ItemDialogField[] } | null>(
    null
  );
  const dialog = (
    <ResponsiveFormDialog open={editing !== null} onClose={() => setEditing(null)}>
      {editing && (
        <ItemEditDialog
          title={
            <>
              Modifică:{' '}
              <span {...(personalLists.has(editing.state.list) && replayMask)}>
                {itemName(editing.state.list, editing.state.values)}
              </span>
            </>
          }
          personal={personalLists.has(editing.state.list)}
          fields={editing.fields}
          values={editing.state.values}
          aside={quoteAside(editing.state.item.sources, () =>
            context.openSource(
              itemName(editing.state.list, editing.state.values),
              itemSources(editing.state)
            )
          )}
          onClose={() => setEditing(null)}
          onSave={(next) =>
            context.review.setItem(editing.state.item.id, (current) => ({
              ...current,
              values: changedValues(editing.state, next, current.values) as Record<
                string,
                string | number | boolean | null | string[]
              >,
            }))
          }
        />
      )}
    </ResponsiveFormDialog>
  );
  return {
    open: (state: ItemState, fields: ItemDialogField[]) => setEditing({ state, fields }),
    dialog,
  };
}

export function ResponsibleSection({ context }: { context: ItemsContext }) {
  const { open, dialog } = useItemDialog(context);
  const workplaces = referenceOptions(context, 'workplaces');
  const personFields: ItemDialogField[] = [
    { name: 'fullName', label: 'Nume', kind: 'text', required: true },
    { name: 'jobTitle', label: 'Funcția', kind: 'text', required: true },
    {
      name: 'roles',
      label: 'Roluri',
      kind: 'roles',
      confirmationHint: ({ roles }) =>
        Array.isArray(roles) && roles.includes('workers_representative')
          ? 'Pentru a confirma importul, reprezentantul lucrătorilor trebuie să figureze și ca lucrător al clientului.'
          : undefined,
      options: responsiblePersonRoles.map((role) => ({ value: role, label: roleLabel(role) })),
    },
    {
      name: 'workplace',
      label: 'Punctul de lucru',
      kind: 'reference',
      options: [{ value: '', label: 'Toate punctele de lucru' }, ...workplaces],
    },
  ];
  const employeeFields: ItemDialogField[] = [
    { name: 'lastName', label: 'Nume', kind: 'text', required: true },
    { name: 'firstName', label: 'Prenume', kind: 'text', required: true },
    { name: 'jobTitle', label: 'Funcția', kind: 'text', required: true },
    { name: 'hiredAt', label: 'Data angajării', kind: 'date', required: true },
    { name: 'cnp', label: 'CNP', kind: 'text', document: { for: 'medicalCopy' } },
    { name: 'birthDate', label: 'Data nașterii', kind: 'date' },
  ];
  const employees = itemStates(context.proposal, context.changes, 'employees');
  const isLegalRepresentative = (state: ItemState) =>
    state.untickedReason === 'legal_representative';
  const employeeRow = (state: ItemState) => (
    <ItemRow
      key={state.item.id}
      state={state}
      context={context}
      title={itemName('employees', state.values)}
      details={[
        [employeeRoleLabel(state.values.role), text(state.values.jobTitle)]
          .filter(Boolean)
          .join(' · '),
        state.values.hiredAt
          ? `Angajat din ${String(state.values.hiredAt).split('-').reverse().join('.')}`
          : null,
      ]}
      agreement="masculine"
      excludable={!state.proposed}
      onEdit={() => open(state, employeeFields)}
    />
  );
  const left = employees.filter((state) => !state.included);
  return (
    <>
      <ListCard
        title={(count) => (count === 1 ? 'O persoană' : countOf(count, 'persoană', 'persoane'))}
        list="responsiblePersons"
        context={context}
        agreement="feminine"
        empty="Documentele nu numesc niciun responsabil."
        render={(state) => {
          const roles = (state.values.roles as string[] | undefined) ?? [];
          const unproven = unprovenRoles(context.proposal, state);
          return (
            <ItemRow
              key={state.item.id}
              state={state}
              context={context}
              title={itemName('responsiblePersons', state.values)}
              details={[
                <dl className="my-2 grid gap-x-8 gap-y-3 sm:flex sm:flex-wrap sm:items-start">
                  <ReviewDatum icon={BriefcaseBusiness} label="Funcție">
                    {text(state.values.jobTitle) ?? 'Funcția lipsește'}
                  </ReviewDatum>
                  <ReviewDatum icon={BadgeCheck} label="Responsabilități">
                    {roles
                      .map((role) =>
                        unproven.has(role) ? `${roleLabel(role)} (pasaj negăsit)` : roleLabel(role)
                      )
                      .join(', ') || 'Rolurile lipsesc'}
                  </ReviewDatum>
                  <ReviewDatum icon={MapPin} label="Punct de lucru">
                    <ReferenceValue
                      context={context}
                      list="workplaces"
                      value={state.values.workplace}
                      fallback={
                        referenceId(state.values.workplace)
                          ? 'Punct de lucru neidentificat'
                          : 'Toate punctele de lucru'
                      }
                    />
                  </ReviewDatum>
                </dl>,
              ]}
              agreement="feminine"
              onEdit={() => open(state, personFields)}
            />
          );
        }}
      />
      {employees.length > 0 && (
        <ReviewCard
          title="Devin lucrători"
          description="Doar cei pe care un rol îi cere lucrători. Ceilalți lucrători îi imporți după, din fișele de instruire."
          testId="review-list-employees"
        >
          {employees.some((state) => state.included) && (
            <ul className="divide-y">
              {employees.filter((state) => state.included).map(employeeRow)}
            </ul>
          )}
          <OptionalBox
            states={left.filter(isLegalRepresentative)}
            context={context}
            agreement="masculine"
            title="Doar dacă lucrează în firmă"
            description="Reprezentantul legal devine lucrător numai dacă face parte din personalul firmei. Include-l dacă e așa; îi vei scrie apoi data angajării."
            icon={<UserRound className="mt-0.5 size-4" aria-hidden="true" />}
            testId="review-legal-representative"
            detail={(state) =>
              [employeeRoleLabel(state.values.role), text(state.values.jobTitle)]
                .filter(Boolean)
                .join(' · ')
            }
          />
          <OtherCompanyBox
            states={left.filter((state) => !isLegalRepresentative(state))}
            context={context}
            agreement="masculine"
          />
        </ReviewCard>
      )}
      {dialog}
    </>
  );
}

const piecesLabel = (count: number) => (count === 1 ? 'o bucată' : countOf(count, '', 'bucăți'));

function countRooms(context: ItemsContext, equipmentIds: string[]) {
  return equipmentIds
    .flatMap((id) => {
      const item = itemsOf(context.proposal, 'fireEquipment').find((each) => each.id === id);
      const room = text(item?.room);
      return item && room ? [`${room} ${Number(item.count ?? 1)}`] : [];
    })
    .join(', ');
}

function FireEquipmentCountRow({
  count,
  context,
}: {
  count: FireEquipmentCount;
  context: ItemsContext;
}) {
  const name = useId();
  const path = fireEquipmentCountPath(count.id);
  const chosen = chosenCountOption(count, context.changes);
  const label = countName(count);
  const where = countWorkplaceName(context.proposal, context.changes, count);
  return (
    <DecisionRow
      tone={chosen === null ? 'todo' : 'done'}
      top
      wide
      id={anchorOf(path)}
      testId="review-count-choice"
      label={<span id={`${name}-label`}>{label}</span>}
    >
      <KindLine icon={<Split aria-hidden="true" />} tone={chosen === null ? 'warning' : undefined}>
        {count.workplace.id === null
          ? `${
              count.workplace.name
                ? `Documentele pun aceste mijloace la „${count.workplace.name}”, care nu e printre locurile de muncă citite, și`
                : 'Documentele nu spun la ce loc de muncă sunt aceste mijloace și'
            } dau ${countOf(count.options.length, 'număr diferit', 'numere diferite')}. Alege-l pe cel de acum, apoi, mai jos, locul de muncă al fiecărui mijloc.`
          : `${where ? `La ${where}, documentele` : 'Documentele'} dau ${countOf(count.options.length, 'număr diferit', 'numere diferite')}. Alege-l pe cel de acum.`}
      </KindLine>
      <PickList labelledBy={`${name}-label`}>
        {count.options.map((option, index) => {
          const pieces = piecesLabel(option.total);
          const rooms = countRooms(context, option.equipmentIds);
          return (
            <PickOption
              key={index}
              name={name}
              checked={chosen === index}
              onPick={() => context.review.setField(path, { option: index })}
              heading={<SourceFileNames sources={option.sources} />}
              testId="review-count-option"
              action={
                <SourceButton
                  sources={option.sources}
                  onOpen={() => context.openSource(`${label}: ${pieces}`, option.sources)}
                />
              }
            >
              {pieces}
              {rooms && <span className="text-muted-foreground"> · {rooms}</span>}
            </PickOption>
          );
        })}
      </PickList>
    </DecisionRow>
  );
}

function equipmentCheck(state: ItemState, context: ItemsContext) {
  const prefix = `fireEquipment.${state.index}.`;
  const choice = context.blockers.find((b) => b.code === 'choice' && b.path.startsWith(prefix));
  if (!choice) return null;
  if (choice.path === prefix + 'count')
    return (
      <RowNote tone="danger">
        <SourceFileNames sources={state.item.sources} />
        Risc de numărare dublă. Păstrează rândurile dintr-un singur document sau corectează tipul
        ori punctul de lucru.
      </RowNote>
    );
  const workplace = workplaceIdOf(state.values.workplace);
  return (
    <div className="grid justify-items-start gap-2">
      <RowNote tone="danger">
        Același număr apare și la alt punct de lucru. Verifică dacă sunt mijloace diferite. Dacă se
        repetă, oprește rândul în plus.
      </RowNote>
      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={() =>
          context.review.setItem(state.item.id, (current) => ({
            ...current,
            values: { ...current.values, workplace },
          }))
        }
      >
        Confirmă punctul de lucru
      </Button>
    </div>
  );
}

function FireEquipmentCounts({
  context,
  inactive,
}: {
  context: ItemsContext;
  inactive: Set<string>;
}) {
  const counts = askedCounts(context.proposal, context.changes, inactive);
  if (counts.length === 0) return null;
  const open = counts.filter((count) => chosenCountOption(count, context.changes) === null);
  return (
    <FieldCard
      title="Câte mijloace de stingere sunt"
      icon={Split}
      description="Documentele numără altfel aceleași mijloace. Se preiau doar cele din documentul ales."
      decision
      pending={
        open.length === 0
          ? null
          : open.length === 1
            ? 'Mai ai de ales numărul de bucăți'
            : `Mai ai ${countOf(open.length, 'lucru', 'lucruri')} de făcut`
      }
      testId="review-counts"
    >
      {counts.map((count) => (
        <FireEquipmentCountRow key={count.id} count={count} context={context} />
      ))}
    </FieldCard>
  );
}

export function FireMeansSection({ context }: { context: ItemsContext }) {
  const { open, dialog } = useItemDialog(context);
  const workplaces = referenceOptions(context, 'workplaces');
  const extinguisherHint: ItemDialogField['confirmationHint'] = ({ kind }) =>
    kind === 'extinguisher' ? 'Se cere la confirmarea importului.' : 'Lasă câmpul gol.';
  const equipmentFields: ItemDialogField[] = [
    {
      name: 'kind',
      label: 'Felul',
      kind: 'select',
      required: true,
      options: fireEquipmentKinds.map((kind) => ({
        value: kind,
        label: fireEquipmentKindLabels[kind],
      })),
    },
    {
      name: 'agent',
      label: 'Agentul de stingere',
      confirmationHint: extinguisherHint,
      kind: 'select',
      options: [
        { value: '', label: 'Nespecificat' },
        ...fireExtinguishingAgents.map((agent) => ({
          value: agent,
          label: fireExtinguishingAgentLabels[agent],
        })),
      ],
    },
    {
      name: 'capacity',
      label: 'Capacitatea (kg sau l)',
      kind: 'number',
      confirmationHint: extinguisherHint,
    },
    { name: 'count', label: 'Bucăți', kind: 'number' },
    { name: 'room', label: 'Încăperea', kind: 'text' },
    { name: 'wheeled', label: 'Pe roți', kind: 'checkbox' },
    {
      name: 'workplace',
      label: 'Punctul de lucru',
      kind: 'reference',
      required: true,
      options: workplaces,
    },
  ];
  const installationFields: ItemDialogField[] = [
    {
      name: 'kind',
      label: 'Felul',
      kind: 'select',
      required: true,
      options: fireInstallationKinds.map((kind) => ({
        value: kind,
        label: fireInstallationKindLabels[kind],
      })),
    },
    {
      name: 'description',
      label: 'Descriere',
      kind: 'text',
      confirmationHint: ({ kind }) =>
        kind === 'other' ? 'Obligatorie la confirmarea importului.' : undefined,
    },
    {
      name: 'workplace',
      label: 'Punctul de lucru',
      kind: 'reference',
      required: true,
      options: workplaces,
    },
  ];
  const inactive = inactiveOffices(context.proposal, context.changes, context);
  return (
    <>
      <FireEquipmentCounts context={context} inactive={inactive} />
      <ListCard
        title={(count) =>
          count === 1
            ? 'Un mijloc de stingere'
            : countOf(count, 'mijloc de stingere', 'mijloace de stingere')
        }
        list="fireEquipment"
        states={meansTaken(context.proposal, context.changes, 'fireEquipment', inactive)}
        context={context}
        agreement="masculine"
        empty="Documentele nu numesc mijloace de stingere."
        render={(state) => (
          <ItemRow
            key={state.item.id}
            state={state}
            context={context}
            title={`${itemName('fireEquipment', state.values)}${state.values.count && Number(state.values.count) > 1 ? ` · ${countOf(Number(state.values.count), 'bucată', 'bucăți')}` : ''}`}
            details={[
              [
                referenceName(context, 'workplaces', state.values.workplace),
                text(state.values.room),
              ]
                .filter(Boolean)
                .join(' · '),
              equipmentCheck(state, context),
              state.values.count == null && (
                <span data-testid="review-count-not-given">
                  Documentul nu dă numărul, așa că preluăm o bucată. Schimbă-l dacă sunt mai multe.
                </span>
              ),
            ]}
            agreement="masculine"
            onEdit={() => open(state, equipmentFields)}
          />
        )}
      />
      <ListCard
        title={(count) =>
          count === 1 ? 'O instalație' : countOf(count, 'instalație', 'instalații')
        }
        list="fireInstallations"
        states={meansTaken(context.proposal, context.changes, 'fireInstallations', inactive)}
        context={context}
        agreement="feminine"
        empty="Documentele nu numesc instalații de apărare împotriva incendiilor."
        render={(state) => (
          <ItemRow
            key={state.item.id}
            state={state}
            context={context}
            title={itemName('fireInstallations', state.values)}
            details={[
              text(state.values.description),
              referenceName(context, 'workplaces', state.values.workplace),
            ]}
            agreement="feminine"
            onEdit={() => open(state, installationFields)}
          />
        )}
      />
      <SubstancesGroup context={context} />
      {dialog}
    </>
  );
}

const substanceAnswers = ['listed', 'none'] as const;

function pickAnswer(context: ItemsContext, state: FieldState, answer: string | null) {
  const path = substancesStatePath;
  const index = answer === null ? -1 : state.options.findIndex((each) => each.value === answer);
  const proposed = state.own.length === 1 ? state.options[state.own[0]!]!.value : null;
  if (answer === proposed && answer !== null) context.review.setField(path, null);
  else if (index >= 0) context.review.setField(path, { option: index });
  else if (answer === null && state.options.length === 0) context.review.setField(path, null);
  else context.review.setField(path, { value: answer });
}

function SubstancesAnswerRow({ state, context }: { state: FieldState; context: ItemsContext }) {
  const name = useId();
  const choosing = state.status === 'choice';
  const picked = choosing ? undefined : state.value;
  const unanswered = state.options.length === 0;
  return (
    <DecisionRow
      tone={choosing ? 'todo' : 'done'}
      top
      wide
      id={anchorOf(substancesStatePath)}
      testId="review-substances-answer"
      label={<span id={`${name}-label`}>Utilizează substanțe periculoase?</span>}
    >
      {choosing && (
        <KindLine icon={<Split aria-hidden="true" />} tone="warning">
          Documentele numesc substanțe, dar spun și că nu se utilizează. Alege ce e valabil acum.
        </KindLine>
      )}
      <PickList labelledBy={`${name}-label`}>
        {substanceAnswers.map((answer) => {
          const option = state.options.find((each) => each.value === answer);
          return (
            <PickOption
              key={answer}
              name={name}
              checked={picked === answer}
              onPick={() => pickAnswer(context, state, answer)}
              heading={
                option ? <SourceFileNames sources={option.sources} /> : 'Nu apare în documente'
              }
              testId={`review-substances-${answer}`}
              action={
                option && (
                  <SourceButton
                    sources={option.sources}
                    onOpen={() => context.openSource(substancesStateLabels[answer], option.sources)}
                  />
                )
              }
            >
              {substancesStateLabels[answer]}
              {option?.otherCompanyName && (
                <span className="text-muted-foreground"> · De la {option.otherCompanyName}</span>
              )}
            </PickOption>
          );
        })}
        <PickOption
          name={name}
          checked={!choosing && picked === null}
          inDocuments={false}
          onPick={() => pickAnswer(context, state, null)}
          heading="Nedecis"
          testId="review-substances-undecided"
        >
          <span className="text-muted-foreground">
            Răspunzi pe pagina clientului. Până atunci documentele SU nu se pot genera.
          </span>
        </PickOption>
      </PickList>
      {unanswered && (
        <RowNote testId="review-substances-silent">
          Documentele nu spun dacă clientul utilizează substanțe periculoase, așa că nu am propus un
          răspuns.
        </RowNote>
      )}
    </DecisionRow>
  );
}

function KeptSubstancesAnswerRow({ state, context }: { state: FieldState; context: ItemsContext }) {
  const name = useId();
  const change = context.changes.fields[substancesStatePath];
  const replaced = state.comparison === 'replaced';
  const keep = () => context.review.setField(substancesStatePath, null);
  const listed = context.existingSubstances.length > 0;
  return (
    <DecisionRow
      tone="done"
      top
      wide
      id={anchorOf(substancesStatePath)}
      testId="review-substances-answer"
      label={<span id={`${name}-label`}>Utilizează substanțe periculoase?</span>}
    >
      {(state.comparison === 'same' && state.status !== 'choice') || state.own.length === 0 ? (
        <>
          <span className="font-medium">
            {formatFieldValue(substancesStatePath, state.existing)}
          </span>
          <RowNote>{state.value === null ? 'Doar în aplicație' : 'La fel în documente'}</RowNote>
        </>
      ) : (
        <PickList labelledBy={`${name}-label`}>
          <PickOption
            name={name}
            checked={!replaced}
            onPick={keep}
            heading="În aplicație"
            testId="review-keep-app"
          >
            {formatFieldValue(substancesStatePath, state.existing)}
          </PickOption>
          {state.own.map((index) => {
            const option = state.options[index]!;
            if (sameValue(option.value, state.existing)) return null;
            return (
              <PickOption
                key={index}
                name={name}
                checked={replaced && change?.option === index}
                onPick={() =>
                  context.review.setField(substancesStatePath, { option: index, replace: true })
                }
                heading="În documente"
                testId="review-use-documents"
                action={
                  <SourceButton
                    sources={option.sources}
                    onOpen={() =>
                      context.openSource(
                        formatFieldValue(substancesStatePath, option.value),
                        option.sources
                      )
                    }
                  />
                }
              >
                {formatFieldValue(substancesStatePath, option.value)}
              </PickOption>
            );
          })}
        </PickList>
      )}
      {replaced && state.value === 'none' && listed && (
        <RowNote tone="danger">
          Clientul are substanțe în listă. Ca să declari că nu se utilizează, șterge-le întâi de pe
          pagina clientului.
        </RowNote>
      )}
    </DecisionRow>
  );
}

const incompleteLabel = missingEssentialsLabel({ classification: null, quantity: null });

function SubstancesGroup({ context }: { context: ItemsContext }) {
  const { open, dialog } = useItemDialog(context);
  const state = context.states[substancesStatePath];
  const states = itemStates(context.proposal, context.changes, 'substances');
  if (!state) return null;
  const kept = context.existingClient && state.existing !== null;
  const answer = substancesAnswer(state);
  const shown = answer === 'listed' || answer === undefined;
  const listed = new Set(context.existingSubstances.map(foldText));
  const fields: ItemDialogField[] = [
    { name: 'name', label: 'Denumirea', kind: 'text', required: true },
  ];
  return (
    <FieldCard
      title="Substanțe periculoase"
      icon={FlaskConical}
      description="Se preia doar denumirea. Completează clasificarea și cantitatea pe pagina clientului înainte de a genera documentația SU."
      decision
      pending={state.status === 'choice' && !kept ? 'Mai ai de ales răspunsul' : null}
      testId="review-substances"
    >
      {kept ? (
        <KeptSubstancesAnswerRow state={state} context={context} />
      ) : (
        <SubstancesAnswerRow state={state} context={context} />
      )}
      {states.length > 0 &&
        (shown ? (
          <ul
            className="divide-y border-t border-border/70 px-4 sm:px-5"
            aria-label="Substanțele numite în documente"
            data-testid="review-list-substances"
          >
            {states.map((item) => {
              const known = listed.has(foldText(String(item.values.name ?? '')));
              return (
                <ItemRow
                  key={item.item.id}
                  state={item}
                  context={context}
                  title={itemName('substances', item.values)}
                  agreement="feminine"
                  details={[
                    known ? (
                      <span data-testid="review-substance-known">
                        Clientul o are deja în listă, așa că nu se adaugă din nou.
                      </span>
                    ) : (
                      <span className="flex flex-wrap items-center gap-2">
                        <Badge
                          variant="outline"
                          className={warningBadge}
                          data-testid="review-substance-incomplete"
                        >
                          Incompletă
                        </Badge>
                        {incompleteLabel}
                      </span>
                    ),
                  ]}
                  onEdit={() => open(item, fields)}
                />
              );
            })}
          </ul>
        ) : (
          <p
            className="border-t border-border/70 px-4 py-3 text-[13px] text-muted-foreground sm:px-5"
            data-testid="review-substances-not-taken"
          >
            {states.length === 1
              ? 'Documentele numesc o substanță. Se preia doar dacă alegi că se utilizează.'
              : `Documentele numesc ${countOf(states.length, 'substanță', 'substanțe')}. Se preiau doar dacă alegi că se utilizează.`}
          </p>
        ))}
      {dialog}
    </FieldCard>
  );
}

export function EquipmentSection({ context }: { context: ItemsContext }) {
  const { open, dialog } = useItemDialog(context);
  const positions = referenceOptions(context, 'jobPositions');
  const fields: ItemDialogField[] = [
    { name: 'item', label: 'Articolul', kind: 'text', required: true },
    { name: 'risk', label: 'Riscul', kind: 'text', required: true },
    { name: 'jobPosition', label: 'Postul', kind: 'reference', required: true, options: positions },
    { name: 'quantity', label: 'Cantitatea', kind: 'number' },
    {
      name: 'durationMonths',
      label: 'Durata (luni)',
      kind: 'number',
      confirmationHint: ({ allocation }) =>
        allocation === 'consumable'
          ? 'Lasă durata necompletată pentru articolele de consum.'
          : 'Obligatorie la confirmarea importului.',
    },
    {
      name: 'allocation',
      label: 'Alocarea',
      kind: 'select',
      options: [
        { value: '', label: 'Nespecificată' },
        ...Object.entries(allocationLabels).map(([value, label]) => ({ value, label })),
      ],
    },
  ];
  return (
    <>
      <ListCard
        title={(count) => (count === 1 ? 'Un articol' : countOf(count, 'articol', 'articole'))}
        list="protectiveEquipment"
        numbered
        context={context}
        agreement="masculine"
        empty="Documentele nu numesc echipament de protecție."
        untickedBox={(states) => (
          <OptionalBox
            states={states}
            context={context}
            agreement="masculine"
            title="Pentru posturi pe care nu le preiei"
            description="Se preiau odată cu postul lor. Include un articol doar ca să-l muți pe alt post."
            icon={<HardHat className="mt-0.5 size-4" aria-hidden="true" />}
            testId="review-position-left-out"
            detail={(state) =>
              `Postul ${referenceName(context, 'jobPositions', state.values.jobPosition) ?? ''}`
            }
          />
        )}
        render={(state, ordinal) => (
          <ItemRow
            key={state.item.id}
            state={state}
            context={context}
            title={itemName('protectiveEquipment', state.values)}
            ordinal={ordinal}
            details={[
              <dl className="my-2 grid gap-x-8 gap-y-3 sm:flex sm:flex-wrap sm:items-start">
                <ReviewDatum icon={BriefcaseBusiness} label="Post">
                  <ReferenceValue
                    context={context}
                    list="jobPositions"
                    value={state.values.jobPosition}
                    fallback="Postul lipsește"
                  />
                </ReviewDatum>
                <ReviewDatum icon={ShieldCheck} label="Risc acoperit">
                  {text(state.values.risk) ?? 'Riscul lipsește'}
                </ReviewDatum>
                <ReviewDatum icon={Package} label="Alocare">
                  {state.values.allocation
                    ? allocationLabel(String(state.values.allocation))
                    : 'Nespecificată'}
                </ReviewDatum>
                {state.values.quantity != null && (
                  <ReviewDatum icon={Hash} label="Cantitate">
                    {String(state.values.quantity)} buc.
                  </ReviewDatum>
                )}
                {state.values.durationMonths != null && (
                  <ReviewDatum icon={Clock} label="Durată">
                    {countOf(Number(state.values.durationMonths), 'lună', 'luni')}
                  </ReviewDatum>
                )}
              </dl>,
            ]}
            agreement="masculine"
            onEdit={() => open(state, fields)}
          />
        )}
      />
      {dialog}
    </>
  );
}
