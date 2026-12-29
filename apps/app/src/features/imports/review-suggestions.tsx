import {
  countOf,
  type FireExtinguisherNorm,
  fireExtinguisherNormLabels,
  fireExtinguisherNorms,
  officeActivityPath,
  suggestedValuesPath,
  type SuggestedWorkplaceFieldName,
} from '@ssm-usor/contracts';
import { Button } from '@ssm-usor/ui/components/button';
import { NativeSelect, NativeSelectOption } from '@ssm-usor/ui/components/native-select';
import { Textarea } from '@ssm-usor/ui/components/textarea';
import { Sparkles } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';

import { FieldMark } from '@/components/form-field';

import { DecisionRow } from './decision-row';
import { FieldCard, type FieldContext } from './review-fields';
import {
  anchorOf,
  type Blocker,
  flagNote,
  flagsAt,
  itemName,
  type ItemState,
  itemStates,
  officeActivityChoice,
  officeActivityStates,
  personalFlag,
  suggestedFields,
  suggestedValue,
  suggestionsConfirmed,
  suggestionSources,
  suggestionStates,
} from './review-model';
import {
  EditedTag,
  KindLine,
  LinkButton,
  PickList,
  PickOption,
  RowNote,
  SourceButton,
  SourceFileNames,
  Tag,
} from './review-parts';

type ItemsContext = FieldContext & { blockers: Blocker[] };

const suggestedLabels: Record<SuggestedWorkplaceFieldName, string> = {
  combustibleMaterials: 'Materiale combustibile',
  ignitionSources: 'Surse de aprindere',
  fireRiskEquipment: 'Echipamente și mijloace de lucru',
  specificMeasures: 'Măsuri specifice',
  extinguisherNorm: 'Norma de dotare cu stingătoare',
};

const SuggestionTag = () => (
  <Tag tone="info" icon={<Sparkles aria-hidden="true" />} testId="review-suggestion-tag">
    Sugestie din activitate
  </Tag>
);

function shown(field: SuggestedWorkplaceFieldName, value: unknown) {
  if (field !== 'extinguisherNorm') return String(value ?? '');
  return fireExtinguisherNormLabels[value as FireExtinguisherNorm]?.label ?? String(value ?? '');
}

function textProblem(raw: string) {
  const text = raw.trim();
  if (text.length < 2) return 'Scrie cel puțin 2 caractere.';
  if (text.length > 600) return 'Cel mult 600 de caractere.';
  return null;
}

function setSuggested(
  context: ItemsContext,
  state: ItemState,
  field: SuggestedWorkplaceFieldName,
  value: string | null | undefined
) {
  context.review.setItem(state.item.id, (current) => {
    const values = Object.fromEntries(
      Object.entries(current.values ?? {}).filter(([key]) => key !== field)
    );
    if (value !== undefined) values[field] = value;
    return { ...current, values };
  });
}

function SuggestedValueRow({
  state,
  field,
  context,
}: {
  state: ItemState;
  field: SuggestedWorkplaceFieldName;
  context: ItemsContext;
}) {
  const id = useId();
  const label = suggestedLabels[field];
  const optional =
    field === 'specificMeasures' ||
    (field === 'extinguisherNorm' && state.values.kind === 'mobile_site');
  const suggestion = state.item[field];
  const current = suggestedValue(state.item, context.changes, field);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const changeButton = useRef<HTMLButtonElement>(null);
  const toggleButton = useRef<HTMLButtonElement>(null);
  // The form and the empty or restore link are replaced on use, which would leave focus nowhere.
  const focusNext = useRef<'change' | 'toggle' | null>(null);
  useEffect(() => {
    const target = focusNext.current;
    if (target === null) return;
    focusNext.current = null;
    (target === 'change' ? changeButton : toggleButton).current?.focus();
  });
  const sources = suggestionSources(state.item, field);
  const flags = flagsAt(context.proposal, `workplaces.${state.index}.suggested.${field}`);
  const startEditing = () => {
    setDraft(current.kind === 'other' ? current.value : String(suggestion ?? ''));
    setProblem(null);
    setEditing(true);
  };
  const stopEditing = () => {
    focusNext.current = 'change';
    setEditing(false);
  };
  const save = () => {
    const value = draft.trim();
    const trouble = field === 'extinguisherNorm' ? null : textProblem(value);
    setProblem(trouble);
    if (trouble) return;
    setSuggested(context, state, field, value === suggestion ? undefined : value);
    stopEditing();
  };
  const toggle = (value: null | undefined) => {
    focusNext.current = 'toggle';
    setSuggested(context, state, field, value);
  };
  return (
    <div
      role="group"
      aria-labelledby={`${id}-label`}
      data-testid="review-suggested-value"
      data-state={current.kind}
      className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-1.5 rounded-[10px] border bg-background/60 px-3 py-2.5"
    >
      <div className="flex flex-wrap items-center gap-2">
        <span id={`${id}-label`} className="text-[13px] font-semibold text-muted-foreground">
          {label}
          <FieldMark mark={optional ? 'optional' : { for: 'su' }} />
        </span>
        {current.kind === 'keep' ? <SuggestionTag /> : <EditedTag />}
      </div>
      {editing ? (
        <form
          className="grid gap-1.5"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            save();
          }}
        >
          {field === 'extinguisherNorm' ? (
            <NativeSelect
              aria-labelledby={`${id}-label`}
              data-testid="review-suggested-input"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
            >
              {fireExtinguisherNorms.map((norm) => (
                <NativeSelectOption key={norm} value={norm}>
                  {fireExtinguisherNormLabels[norm].label}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          ) : (
            <Textarea
              aria-labelledby={`${id}-label`}
              data-testid="review-suggested-input"
              autoFocus
              rows={3}
              aria-invalid={Boolean(problem)}
              aria-describedby={problem ? `${id}-problem` : undefined}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
            />
          )}
          {problem && (
            <span id={`${id}-problem`} className="text-[13px] text-destructive">
              {problem}
            </span>
          )}
          <span className="flex flex-wrap gap-2">
            <Button type="submit" variant="outline">
              Folosește
            </Button>
            <Button type="button" variant="ghost" onClick={stopEditing}>
              Renunță
            </Button>
          </span>
        </form>
      ) : (
        <span className="grid grid-cols-[minmax(0,1fr)] gap-1 text-sm wrap-anywhere">
          {current.kind === 'empty' ? (
            <span className="text-muted-foreground">
              Necompletat. Se completează pe fișa punctului de lucru.
            </span>
          ) : (
            <span data-testid="review-suggested-text">
              {shown(field, current.kind === 'other' ? current.value : suggestion)}
            </span>
          )}
          {current.kind !== 'keep' && (
            <span className="text-[13px] text-muted-foreground">
              Sugestia: {shown(field, suggestion)}
            </span>
          )}
        </span>
      )}
      {flags.map((flag) => (
        <RowNote key={`${flag.path}-${flag.code}`} personal={personalFlag(flag)}>
          {flagNote(flag, context.proposal, context.changes)}
        </RowNote>
      ))}
      {!editing && (
        <span className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px] text-muted-foreground max-sm:[&>button]:min-h-11">
          <span className="flex min-w-0 items-center gap-1">
            Din <SourceFileNames sources={sources} />
          </span>
          <SourceButton
            outlined={false}
            sources={sources}
            accessibleName={`Vezi în document: ${label}`}
            onOpen={() => context.openSource(`${label}: ${shown(field, suggestion)}`, sources)}
          />
          <LinkButton
            ref={changeButton}
            onClick={startEditing}
            aria-label={`Schimbă: ${label}`}
            data-testid="review-suggested-change"
          >
            Schimbă
          </LinkButton>
          {current.kind === 'keep' ? (
            <LinkButton
              ref={toggleButton}
              onClick={() => toggle(null)}
              aria-label={`Lasă necompletat: ${label}`}
              data-testid="review-suggested-empty"
            >
              Lasă necompletat
            </LinkButton>
          ) : (
            <LinkButton
              ref={toggleButton}
              onClick={() => toggle(undefined)}
              aria-label={`Revino la sugestie: ${label}`}
              data-testid="review-suggested-restore"
            >
              Revino la sugestie
            </LinkButton>
          )}
        </span>
      )}
    </div>
  );
}

function SuggestionsRow({ state, context }: { state: ItemState; context: ItemsContext }) {
  const name = useId();
  const path = suggestedValuesPath(state.item.id);
  const fields = suggestedFields(state, context.changes);
  const confirmed = suggestionsConfirmed(state.item, context.changes);
  const emptied = fields.filter(
    (field) => suggestedValue(state.item, context.changes, field).kind === 'empty'
  );
  const allEmpty = emptied.length === fields.length;
  const confirm = () => context.review.setField(path, { option: 0 });
  const keep = () => {
    if (allEmpty) {
      context.review.setItem(state.item.id, (current) => ({
        ...current,
        values: Object.fromEntries(
          Object.entries(current.values ?? {}).filter(
            ([key]) => !emptied.includes(key as SuggestedWorkplaceFieldName)
          )
        ),
      }));
    }
    confirm();
  };
  return (
    <DecisionRow
      tone={confirmed ? 'done' : 'todo'}
      top
      wide
      id={anchorOf(path)}
      testId="review-suggestions"
      label={<span id={`${name}-label`}>{itemName('workplaces', state.values)}</span>}
    >
      <KindLine icon={<Sparkles aria-hidden="true" />} tone={confirmed ? undefined : 'warning'}>
        Păstrează doar sugestiile care se potrivesc locului. Poți completa datele marcate „pentru
        documentația SU” și după import, înainte de a o genera.
      </KindLine>
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2">
        {fields.map((field) => (
          <SuggestedValueRow key={field} state={state} field={field} context={context} />
        ))}
      </div>
      <PickList labelledBy={`${name}-label`}>
        <PickOption
          name={name}
          checked={confirmed && !allEmpty}
          onPick={keep}
          heading="Păstrează valorile de mai sus"
          testId="review-suggestions-keep"
        >
          <span className="text-muted-foreground">
            Intră pe fișa punctului de lucru așa cum le vezi.
          </span>
        </PickOption>
        <PickOption
          name={name}
          checked={confirmed && allEmpty}
          inDocuments={false}
          onPick={() => {
            context.review.setItem(state.item.id, (current) => ({
              ...current,
              values: {
                ...current.values,
                ...Object.fromEntries(fields.map((field) => [field, null])),
              },
            }));
            confirm();
          }}
          heading="Lasă-le necompletate"
          testId="review-suggestions-empty"
        >
          <span className="text-muted-foreground">
            Nu se preia nimic. Le poți completa pe fișa punctului de lucru.
          </span>
        </PickOption>
      </PickList>
    </DecisionRow>
  );
}

function OfficeActivityRow({ state, context }: { state: ItemState; context: ItemsContext }) {
  const name = useId();
  const path = officeActivityPath(state.item.id);
  const choice = officeActivityChoice(state.item, context.changes);
  const sources = suggestionSources(state.item, 'officeHasActivity');
  const points = itemStates(context.proposal, context.changes, 'workplaces')
    .filter((each) => each.included && each.values.isRegisteredOffice !== true)
    .map((each) => `«${itemName('workplaces', each.values)}»`);
  return (
    <DecisionRow
      tone={choice === null ? 'todo' : 'done'}
      top
      wide
      id={anchorOf(path)}
      testId="review-office-activity"
      label={
        <span id={`${name}-label`}>{`${itemName('workplaces', state.values)} · sediu social`}</span>
      }
    >
      <KindLine
        icon={<Sparkles aria-hidden="true" />}
        tone={choice === null ? 'warning' : undefined}
      >
        {points.length === 0
          ? 'Clientul are și alte puncte de lucru, iar documentele nu pun la sediul social niciun post, mijloc de stingere sau încăpere. Poate fi doar adresa firmei.'
          : `Documentele numesc ${points.length === 1 ? 'punctul' : 'punctele'} de lucru ${points.join(', ')} și nu pun la sediul social niciun post, mijloc de stingere sau încăpere. Poate fi doar adresa firmei.`}
      </KindLine>
      <PickList labelledBy={`${name}-label`}>
        <PickOption
          name={name}
          checked={choice === 0}
          onPick={() => context.review.setField(path, { option: 0 })}
          heading={<SuggestionTag />}
          testId="review-office-activity-none"
          action={
            <SourceButton
              sources={sources}
              onOpen={() => context.openSource('Punctele de lucru din documente', sources)}
            />
          }
        >
          La sediul social nu se desfășoară activitate
          <span className="block text-[13px] text-muted-foreground">
            Sediul nu primește fișă SU sau mijloace de stingere și nu apare în documentele SU.
          </span>
        </PickOption>
        <PickOption
          name={name}
          checked={choice === 1}
          onPick={() => context.review.setField(path, { option: 1 })}
          heading="Cu activitate"
          testId="review-office-activity-some"
        >
          La sediul social se desfășoară activitate
        </PickOption>
      </PickList>
    </DecisionRow>
  );
}

export function Suggestions({ context }: { context: ItemsContext }) {
  const offices = officeActivityStates(context.proposal, context.changes, context);
  const workplaces = suggestionStates(context.proposal, context.changes, context);
  if (offices.length === 0 && workplaces.length === 0) return null;
  const open =
    offices.filter((state) => officeActivityChoice(state.item, context.changes) === null).length +
    workplaces.filter((state) => !suggestionsConfirmed(state.item, context.changes)).length;
  return (
    <FieldCard
      title="Sugestii din activitate"
      icon={Sparkles}
      description="Niciun document nu le scrie: le-am propus din echipamentele, deșeurile și activitatea pe care le numesc documentele. Nu se preiau până nu le confirmi."
      decision
      pending={
        open === 0
          ? null
          : open === 1
            ? 'Mai ai de confirmat o sugestie'
            : `Mai ai ${countOf(open, 'lucru', 'lucruri')} de făcut`
      }
      testId="review-suggestions-card"
    >
      {offices.map((state) => (
        <OfficeActivityRow key={`office-${state.item.id}`} state={state} context={context} />
      ))}
      {workplaces.map((state) => (
        <SuggestionsRow key={state.item.id} state={state} context={context} />
      ))}
    </FieldCard>
  );
}
