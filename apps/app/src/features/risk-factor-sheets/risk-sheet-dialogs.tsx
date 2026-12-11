import {
  type RiskSheetAnswers,
  riskSheetClientQuestions,
  riskSheetLoadPreset,
  type RiskSheetQuestion,
  type RiskSheetSection,
  riskSheetSections,
  type RiskSheetSuggestion,
  type RiskSheetWorkKind,
  riskSheetWorkKindAnswers,
  riskSheetWorkKinds,
  sameRiskSheetAnswer,
} from '@ssm-usor/contracts';
import { Button } from '@ssm-usor/ui/components/button';
import {
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@ssm-usor/ui/components/dialog';
import { Label } from '@ssm-usor/ui/components/label';
import { NativeSelect, NativeSelectOption } from '@ssm-usor/ui/components/native-select';
import { Notice } from '@ssm-usor/ui/components/notice';
import { type FormEvent, useState } from 'react';

import { replayShow } from '@/app/observability/replay-masking';
import { useHoldOpen } from '@/components/close-guard';
import { FormDialog } from '@/components/form-dialog';
import { HelpLink } from '@/components/help-link';

import { RiskSheetField } from './risk-sheet-field';
import {
  draftFor,
  type DraftValue,
  draftWithSuggestion,
  mergedAnswers,
  requestOf,
  type RiskSheetDraft,
  shownQuestions,
} from './risk-sheet-form';
import { riskSheetGroups } from './risk-sheet-questions';
import { riskSheetAnswerText, suggestionBasisText, suggestionText } from './risk-sheet-summary';
import { riskSheetFailure, type RiskSheetState } from './use-risk-sheet';

const without = <T extends object>(record: T, key: keyof T): T =>
  Object.fromEntries(Object.entries(record).filter(([entry]) => entry !== key)) as T;

export type AnswerDialogOpen =
  { kind: 'group'; group: RiskSheetSection } | { kind: 'client' } | null;

export function RiskSheetAnswerDialog({
  state,
  open,
  onClose,
}: {
  state: RiskSheetState;
  open: AnswerDialogOpen;
  onClose: () => void;
}) {
  const data = state.sheet.data;
  return (
    <FormDialog open={open !== null && Boolean(data)} onClose={onClose}>
      {open && data && (
        <AnswerForm
          key={open.kind === 'group' ? open.group : 'client'}
          state={state}
          saved={data.riskSheet.answers}
          opened={open.kind === 'group' ? riskSheetSections[open.group] : data.riskSheet.unanswered}
          group={open.kind === 'group' ? open.group : null}
          suggestions={open.kind === 'client' ? data.suggestions : []}
          onClose={onClose}
        />
      )}
    </FormDialog>
  );
}

function AnswerForm({
  state,
  saved,
  opened: openedWith,
  group,
  suggestions,
  onClose,
}: {
  state: RiskSheetState;
  saved: RiskSheetAnswers;
  opened: readonly RiskSheetQuestion[];
  group: RiskSheetSection | null;
  suggestions: readonly RiskSheetSuggestion[];
  onClose: () => void;
}) {
  const [opened] = useState(openedWith);
  const [edits, setEdits] = useState<RiskSheetDraft>({});
  const [errors, setErrors] = useState<Partial<Record<RiskSheetQuestion, string>>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [refused, setRefused] = useState<{ question: RiskSheetQuestion; reason: string } | null>(
    null
  );
  const [saving, setSaving] = useState(false);
  const busy = saving || state.pending !== null;
  useHoldOpen(busy);

  const merged = mergedAnswers(saved, edits);
  const draft = draftFor(saved, edits);
  const questions = shownQuestions(opened, saved, merged);
  const info = group
    ? riskSheetGroups.find(({ key }) => key === group)!
    : {
        title: 'Răspunsurile lipsă',
        help: 'medicina-muncii.intrebari-client' as const,
      };
  const title = info.title;

  const change = (question: RiskSheetQuestion, value: DraftValue) => {
    setEdits((current) => ({ ...current, [question]: value }));
    setErrors((current) => without(current, question));
    setRefused(null);
  };

  const accept = (suggestion: RiskSheetSuggestion) => {
    // Once accepted, the saved answers hold the suggestion, which would then add nothing.
    const before = saved;
    const tried = draftWithSuggestion(edits, suggestion, before);
    // Shown under the suggestion, whichever of its questions refused it.
    setRefused(tried.refused && { question: suggestion.question, reason: tried.refused.reason });
    if (tried.refused) return;
    void settle(
      () => state.accept(suggestion.id, { rethrow: true }),
      () => setEdits((current) => draftWithSuggestion(current, suggestion, before).draft)
    );
  };

  const fillLike = (kind: RiskSheetWorkKind) => {
    const preset = riskSheetLoadPreset(kind);
    setEdits((current) => {
      const next: RiskSheetDraft = { ...current };
      for (const question of riskSheetSections.load) {
        if (question in preset) next[question] = preset[question];
        else if (!riskSheetClientQuestions.includes(question)) next[question] = null;
      }
      return next;
    });
    setErrors({});
  };

  async function settle(run: () => Promise<void>, then?: () => void) {
    setFailure(null);
    try {
      await run();
      then?.();
    } catch (cause) {
      setFailure(riskSheetFailure(cause));
    }
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    event.stopPropagation();
    const { body, errors: found } = requestOf(saved, edits);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    if (Object.keys(body).length === 0) {
      onClose();
      return;
    }
    setFailure(null);
    setSaving(true);
    try {
      await state.save(body);
      onClose();
    } catch (cause) {
      setFailure(riskSheetFailure(cause));
    } finally {
      setSaving(false);
    }
  }

  return (
    <DialogContent
      showCloseButton={!busy}
      className="sm:max-w-2xl"
      data-testid={group ? `risk-sheet-dialog-${group}` : 'risk-sheet-client-dialog'}
    >
      <form {...replayShow} onSubmit={(event) => void onSubmit(event)} aria-busy={busy} noValidate>
        <DialogHeader>
          <DialogTitle>
            {title}
            <HelpLink topic={info.help} label={`Ajutor: ${title}`} className="ml-1" />
          </DialogTitle>
          {!group && (
            <DialogDescription>
              Documentul 14 se emite după ce răspunzi la toate. Ce nu știi, întreabă clientul și
              completează mai târziu.
            </DialogDescription>
          )}
        </DialogHeader>
        <div className="mt-5 grid gap-6">
          {failure && (
            <Notice variant="destructive" data-testid="risk-sheet-dialog-error">
              {failure}
            </Notice>
          )}
          {group === 'load' && (
            <div className="grid gap-2 rounded-md bg-secondary p-3">
              <div className="text-sm leading-none">
                <Label htmlFor="risk-sheet-load-preset" className="inline">
                  Completează ca pentru
                </Label>
                <HelpLink
                  topic="medicina-muncii.ca-pentru"
                  label="Ajutor: Completează ca pentru"
                  className="ml-1"
                />
              </div>
              <NativeSelect
                id="risk-sheet-load-preset"
                data-testid="risk-sheet-load-preset"
                value=""
                disabled={busy}
                className="w-full"
                onChange={(event) => fillLike(event.target.value as RiskSheetWorkKind)}
              >
                <NativeSelectOption value="" disabled>
                  Alege…
                </NativeSelectOption>
                {riskSheetWorkKinds.map((kind) => (
                  <NativeSelectOption key={kind} value={kind}>
                    {riskSheetWorkKindAnswers[kind].loadLabel}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </div>
          )}
          {questions.length === 0 && (
            <p className="text-sm text-muted-foreground">Nu a mai rămas nicio întrebare.</p>
          )}
          {questions.map((question) => {
            const changed =
              question in edits &&
              saved[question] !== null &&
              !sameRiskSheetAnswer(merged[question], saved[question]);
            const offered = suggestions.filter((suggestion) => suggestion.question === question);
            const note = refused?.question === question ? refused.reason : null;
            return (
              <RiskSheetField
                key={question}
                question={question}
                value={draft[question]}
                disabled={busy}
                error={errors[question]}
                before={changed ? riskSheetAnswerText(question, saved[question] as never) : null}
                aside={[
                  note && (
                    <p
                      key="refused"
                      className="mt-2 text-sm text-destructive"
                      data-testid="risk-sheet-suggestion-refused"
                      role="status"
                    >
                      {note}
                    </p>
                  ),
                  ...offered.map((suggestion) => (
                    <SuggestionLine
                      key={suggestion.id}
                      suggestion={suggestion}
                      saved={saved}
                      pending={state.pending}
                      disabled={busy}
                      onAccept={() => accept(suggestion)}
                      onDismiss={() =>
                        void settle(() => state.dismiss(suggestion.id, { rethrow: true }))
                      }
                    />
                  )),
                ]}
                onChange={(value) => change(question, value)}
              />
            );
          })}
        </div>
        <DialogFooter className="mt-6">
          <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
            Renunță
          </Button>
          <Button type="submit" data-testid="risk-sheet-dialog-save" disabled={busy}>
            {saving ? 'Se salvează…' : 'Salvează'}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}

export function SuggestionLine({
  suggestion,
  saved,
  pending,
  disabled,
  onAccept,
  onDismiss,
}: {
  suggestion: RiskSheetSuggestion;
  saved: RiskSheetAnswers;
  pending: string | null;
  disabled: boolean;
  onAccept: () => void;
  onDismiss: () => void;
}) {
  return (
    <div
      data-testid="risk-sheet-suggestion"
      className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-md border border-dashed border-row-rule px-3 py-2 text-sm"
    >
      <p className="min-w-0 flex-[1_1_18rem]">
        <span className="font-medium">Sugestie: {suggestionText(suggestion, saved)}</span>
        <HelpLink topic="medicina-muncii.sugestii" label="Ajutor: Sugestii" className="ml-1" />
        <span className="mt-0.5 block text-[0.8125rem] leading-5 text-section-tab-foreground">
          {suggestionBasisText(suggestion)}
        </span>
      </p>
      <span className="flex gap-2">
        <Button
          type="button"
          variant="secondary"
          size="sm"
          data-testid="risk-sheet-suggestion-accept"
          disabled={disabled}
          onClick={onAccept}
        >
          {pending === `accept:${suggestion.id}` ? 'Se adaugă…' : 'Adaugă'}
        </Button>
        <Button
          type="button"
          variant="bordered"
          size="sm"
          data-testid="risk-sheet-suggestion-dismiss"
          disabled={disabled}
          onClick={onDismiss}
        >
          Nu se aplică
        </Button>
      </span>
    </div>
  );
}
