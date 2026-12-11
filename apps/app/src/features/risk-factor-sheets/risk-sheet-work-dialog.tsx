import {
  combineRiskSheetSources,
  countOf,
  isRiskSheetQuestionAsked,
  type RiskSheetAnswers,
  type RiskSheetAnswerSource,
  type RiskSheetQuestion,
  riskSheetWorkChanges,
  riskSheetWorkExtraAnswers,
  riskSheetWorkExtras,
  riskSheetWorkKindAnswers,
  riskSheetWorkKinds,
  riskSheetWorkSources,
  unansweredRiskSheetQuestions,
} from '@ssm-usor/contracts';
import { Button } from '@ssm-usor/ui/components/button';
import { Checkbox } from '@ssm-usor/ui/components/checkbox';
import {
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@ssm-usor/ui/components/dialog';
import { Label } from '@ssm-usor/ui/components/label';
import { Notice } from '@ssm-usor/ui/components/notice';
import { cn } from '@ssm-usor/ui/lib/utils';
import { useQueries } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';

import {
  getGetRiskFactorSheetQueryKey,
  getGetRiskFactorSheetQueryOptions,
} from '@/api/generated/api';
import { useApi } from '@/api/use-api';
import { useHoldOpen } from '@/components/close-guard';
import { FormDialog } from '@/components/form-dialog';
import { HelpLink } from '@/components/help-link';
import type { JobPosition } from '@/features/job-positions/job-position-schema';

import { riskSheetGroups, riskSheetQuestionInfo } from './risk-sheet-questions';
import { joinedWithAnd, riskSheetAnswerText, riskSheetGroupSummary } from './risk-sheet-summary';
import { isChoiceEmpty, useCopyablePosts, type WorkChoice } from './risk-sheet-work';
import { riskSheetFailure, type RiskSheetState } from './use-risk-sheet';

const toggled = <T,>(list: readonly T[], item: T, on: boolean) =>
  on ? [...list, item] : list.filter((value) => value !== item);

function ChoiceRow({
  id,
  checked,
  disabled,
  label,
  description,
  onChange,
}: {
  id: string;
  checked: boolean;
  disabled: boolean;
  label: string;
  description?: string;
  onChange: (checked: boolean) => void;
}) {
  return (
    <div className="flex items-start gap-2.5">
      <Checkbox
        id={id}
        data-testid={id}
        className="mt-0.5"
        checked={checked}
        disabled={disabled}
        onCheckedChange={(next) => onChange(next === true)}
      />
      <Label htmlFor={id} className="block leading-5 font-normal">
        <span className="font-medium">{label}</span>
        {description && (
          <span className="block text-[0.8125rem] text-section-tab-foreground">{description}</span>
        )}
      </Label>
    </div>
  );
}

function ChoiceGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="grid content-start gap-3">
      <legend className="mb-3 text-sm font-semibold">{title}</legend>
      {children}
    </fieldset>
  );
}

export function WorkChoiceFields({
  choice,
  posts,
  disabled,
  described,
  onChange,
}: {
  choice: WorkChoice;
  posts: readonly JobPosition[];
  disabled: boolean;
  described: boolean;
  onChange: (choice: WorkChoice) => void;
}) {
  return (
    <div className="grid gap-6">
      <ChoiceGroup title="Ce face lucrătorul">
        {riskSheetWorkKinds.map((kind) => (
          <ChoiceRow
            key={kind}
            id={`risk-sheet-kind-${kind}`}
            checked={choice.kinds.includes(kind)}
            disabled={disabled}
            label={riskSheetWorkKindAnswers[kind].label}
            description={
              described ? (riskSheetWorkKindAnswers[kind].answers.operations ?? '') : undefined
            }
            onChange={(on) => onChange({ ...choice, kinds: toggled(choice.kinds, kind, on) })}
          />
        ))}
      </ChoiceGroup>
      <ChoiceGroup title="În plus">
        {riskSheetWorkExtras.map((extra) => (
          <ChoiceRow
            key={extra}
            id={`risk-sheet-extra-${extra}`}
            checked={choice.extras.includes(extra)}
            disabled={disabled}
            label={riskSheetWorkExtraAnswers[extra].label}
            description={described ? riskSheetWorkExtraAnswers[extra].description : undefined}
            onChange={(on) => onChange({ ...choice, extras: toggled(choice.extras, extra, on) })}
          />
        ))}
      </ChoiceGroup>
      {posts.length > 0 && (
        <ChoiceGroup title="Ca la alt post al clientului">
          {posts.map((post) => (
            <ChoiceRow
              key={post.id}
              id={`risk-sheet-post-${post.id}`}
              checked={choice.posts.includes(post.id)}
              disabled={disabled}
              label={post.name}
              onChange={(on) => onChange({ ...choice, posts: toggled(choice.posts, post.id, on) })}
            />
          ))}
        </ChoiceGroup>
      )}
    </div>
  );
}

export function RiskSheetWorkDialog({
  clientId,
  jobPositionId,
  state,
  initial,
  onClose,
}: {
  clientId: string;
  jobPositionId: string;
  state: RiskSheetState;
  initial: WorkChoice | null;
  onClose: () => void;
}) {
  const data = state.sheet.data;
  return (
    <FormDialog open={initial !== null && Boolean(data)} onClose={onClose}>
      {initial && data && (
        <WorkForm
          clientId={clientId}
          jobPositionId={jobPositionId}
          state={state}
          current={data.riskSheet.answers}
          initial={initial}
          onClose={onClose}
        />
      )}
    </FormDialog>
  );
}

function WorkForm({
  clientId,
  jobPositionId,
  state,
  current,
  initial,
  onClose,
}: {
  clientId: string;
  jobPositionId: string;
  state: RiskSheetState;
  current: RiskSheetAnswers;
  initial: WorkChoice;
  onClose: () => void;
}) {
  const { request, key, ready } = useApi();
  const posts = useCopyablePosts(clientId, jobPositionId);
  const [choice, setChoice] = useState(initial);
  const [overrides, setOverrides] = useState<Partial<Record<RiskSheetQuestion, boolean>>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  useHoldOpen(saving);

  const position = (postId: string) => {
    const at = posts.findIndex((post) => post.id === postId);
    return at < 0 ? posts.length : at;
  };
  // In the list's order, as the kinds and extras are, so the ticks' order changes no text.
  const chosenPosts = [...choice.posts].sort((a, b) => position(a) - position(b));
  const sheets = useQueries({
    queries: chosenPosts.map((postId) =>
      getGetRiskFactorSheetQueryOptions(clientId, postId, {
        request,
        query: { queryKey: key(getGetRiskFactorSheetQueryKey(clientId, postId)), enabled: ready },
      })
    ),
  });
  const loading = sheets.some((sheet) => sheet.isPending);
  const unloaded = chosenPosts.filter((_, index) => sheets[index]?.isError);
  const sources: RiskSheetAnswerSource[] = [
    ...riskSheetWorkSources(choice),
    ...sheets.flatMap((sheet) =>
      sheet.data ? [{ answers: sheet.data.riskSheet.answers, whole: true }] : []
    ),
  ];
  const { answers: combined, tooLong } = combineRiskSheetSources(sources, current);
  const { fills, changes, additions, tied, values } = riskSheetWorkChanges(
    current,
    combined,
    choice.extras
  );
  // A row that only adds loses nothing the post has; one that removes or replaces waits for a tick.
  const ticked = (question: RiskSheetQuestion) =>
    overrides[question] ?? additions.includes(question);
  // A carcinogen beside „nu este cazul” would clear it on saving, so the two never part.
  const tick = (question: RiskSheetQuestion, on: boolean) => {
    const group: RiskSheetQuestion[] = ['carcinogens', ...tied];
    if (!group.includes(question) || tied.length === 0) {
      setOverrides({ ...overrides, [question]: on });
    } else if (on) {
      setOverrides({ ...overrides, [question]: true, carcinogens: true });
    } else {
      setOverrides({
        ...overrides,
        ...Object.fromEntries(group.map((each) => [each, false])),
      });
    }
  };
  const chosen = changes.filter(ticked);
  const proposed = {
    ...current,
    ...fills,
    ...Object.fromEntries(chosen.map((question) => [question, values[question]])),
  } as RiskSheetAnswers;
  // A follow-up whose question stays unticked is no answer: the save would drop it anyway.
  const applied = Object.fromEntries(
    [...Object.keys(fills), ...chosen]
      .filter((question) => isRiskSheetQuestionAsked(question as RiskSheetQuestion, proposed))
      .map((question) => [question, proposed[question as RiskSheetQuestion]])
  ) as Partial<RiskSheetAnswers>;
  const after = { ...current, ...applied } as RiskSheetAnswers;
  const leftForClient = unansweredRiskSheetQuestions(after);
  const nothing = Object.keys(applied).length === 0;

  async function apply() {
    setFailure(null);
    setSaving(true);
    try {
      await state.save(applied, 'Fișa a fost completată.');
      onClose();
    } catch (cause) {
      setFailure(riskSheetFailure(cause));
    } finally {
      setSaving(false);
    }
  }

  return (
    <DialogContent
      showCloseButton={!saving}
      className="sm:max-w-5xl"
      data-testid="risk-sheet-work-dialog"
    >
      <DialogHeader>
        <DialogTitle>
          Completează fișa
          <HelpLink
            topic="medicina-muncii.felul-muncii"
            label="Ajutor: Completează fișa"
            className="ml-1"
          />
        </DialogTitle>
        <DialogDescription>
          Bifează tot ce face lucrătorul pe acest post; răspunsurile se adună.{' '}
          <HelpLink topic="medicina-muncii.combinare">Cum se adună</HelpLink>
        </DialogDescription>
      </DialogHeader>
      <div className="mt-5 grid gap-6 md:grid-cols-[15rem_minmax(0,1fr)] md:gap-8">
        <WorkChoiceFields
          choice={choice}
          posts={posts}
          disabled={saving}
          described={false}
          onChange={(next) => {
            setChoice(next);
            setOverrides({});
          }}
        />
        <div className="grid content-start gap-4" aria-live="polite">
          {failure && (
            <Notice variant="destructive" data-testid="risk-sheet-work-error">
              {failure}
            </Notice>
          )}
          {isChoiceEmpty(choice) ? (
            <p className="text-sm text-muted-foreground">
              Bifează ce face lucrătorul ca să vezi răspunsurile.
            </p>
          ) : loading ? (
            <p className="text-sm text-muted-foreground">Se încarcă fișa postului ales…</p>
          ) : unloaded.length > 0 ? (
            <Notice variant="destructive" data-testid="risk-sheet-work-post-error">
              Nu am putut încărca fișa{' '}
              {joinedWithAnd(
                unloaded.map(
                  (postId) => `postului ${posts.find((post) => post.id === postId)?.name ?? ''}`
                )
              )}
              . Debifează-l sau încearcă din nou.
            </Notice>
          ) : changes.length > 0 ? (
            <ChangeList
              current={current}
              combined={values}
              changes={changes}
              tied={tied}
              ticked={ticked}
              disabled={saving}
              onTick={tick}
            />
          ) : (
            <Preview answers={after} />
          )}
          {!isChoiceEmpty(choice) && !loading && unloaded.length === 0 && tooLong.length > 0 && (
            <TooLong questions={tooLong} />
          )}
          {!isChoiceEmpty(choice) && !loading && leftForClient.length > 0 && (
            <p className="text-sm" data-testid="risk-sheet-work-client">
              <span className="font-medium">Îl întrebi pe client: </span>
              {joinedWithAnd(
                leftForClient.map((question) => riskSheetQuestionInfo[question].missing)
              )}
            </p>
          )}
        </div>
      </div>
      <DialogFooter className="mt-6">
        <Button type="button" variant="outline" disabled={saving} onClick={onClose}>
          Renunță
        </Button>
        <Button
          type="button"
          data-testid="risk-sheet-work-apply"
          disabled={saving || loading || nothing || unloaded.length > 0}
          onClick={() => void apply()}
        >
          {saving
            ? 'Se salvează…'
            : chosen.length > 0
              ? `Schimbă ${countOf(chosen.length, 'răspuns', 'răspunsuri')}`
              : 'Folosește răspunsurile'}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}

function Preview({ answers }: { answers: RiskSheetAnswers }) {
  return (
    <dl className="grid text-sm" data-testid="risk-sheet-work-preview">
      {riskSheetGroups.map(({ key, title }) => {
        const { said, no } = riskSheetGroupSummary(key, answers);
        return (
          <div key={key} className="border-t border-row-rule py-2.5 first:border-t-0 first:pt-0">
            <dt className="text-section-tab-foreground">{title}</dt>
            <dd>
              {said}
              {no.length > 0 && (
                <span className="mt-0.5 block text-[0.8125rem] leading-5 text-section-tab-foreground">
                  Nu: {no.join(', ')}
                </span>
              )}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

function TooLong({ questions }: { questions: readonly RiskSheetQuestion[] }) {
  const labels = joinedWithAnd(questions.map((question) => riskSheetQuestionInfo[question].label));
  return (
    <p className="text-sm" data-testid="risk-sheet-work-too-long">
      {questions.length === 1
        ? `Nu încape: ${labels}. Ce s-ar adăuga ar depăși lungimea permisă, așa că răspunsul rămâne cum e; scurtează-l de mână ca să încapă și restul.`
        : `Nu încap: ${labels}. Ce s-ar adăuga ar depăși lungimea permisă, așa că răspunsurile rămân cum sunt; scurtează-le de mână ca să încapă și restul.`}
    </p>
  );
}

function ChangeList({
  current,
  combined,
  changes,
  tied,
  ticked,
  disabled,
  onTick,
}: {
  current: RiskSheetAnswers;
  combined: Partial<RiskSheetAnswers>;
  changes: readonly RiskSheetQuestion[];
  tied: readonly RiskSheetQuestion[];
  ticked: (question: RiskSheetQuestion) => boolean;
  disabled: boolean;
  onTick: (question: RiskSheetQuestion, on: boolean) => void;
}) {
  const text = (answers: Partial<RiskSheetAnswers>, question: RiskSheetQuestion) =>
    answers[question] === null || answers[question] === undefined
      ? 'pentru client'
      : riskSheetAnswerText(question, answers[question] as never);
  const labelOf = (question: RiskSheetQuestion) => riskSheetQuestionInfo[question].label;
  const together = (question: RiskSheetQuestion) => {
    if (tied.length === 0) return null;
    if (question === 'carcinogens') {
      return `se schimbă împreună cu ${joinedWithAnd(tied.map(labelOf))}`;
    }
    return tied.includes(question) ? `se schimbă împreună cu ${labelOf('carcinogens')}` : null;
  };
  return (
    <div className="grid gap-3" data-testid="risk-sheet-work-changes">
      <p className="text-sm font-medium">
        Postul are deja alt răspuns la {countOf(changes.length, 'întrebare', 'întrebări')}. Sunt
        bifate cele care doar adaugă; bifează și ce vrei să înlocuiești. Ce rămâne nebifat nu se
        schimbă.
      </p>
      <div className="-mx-1 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="hidden text-left text-section-tab-foreground sm:table-header-group">
            <tr>
              <th className="w-8 px-1 py-2">
                <span className="sr-only">Schimbă</span>
              </th>
              <th className="px-1 py-2 font-normal">Întrebarea</th>
              <th className="px-1 py-2 font-normal">Acum</th>
              <th className="px-1 py-2 font-normal">După</th>
            </tr>
          </thead>
          <tbody>
            {changes.map((question) => {
              const id = `risk-sheet-change-${question}`;
              const label = riskSheetQuestionInfo[question].label;
              return (
                <tr
                  key={question}
                  data-testid="risk-sheet-work-change"
                  className={cn(
                    'grid grid-cols-[2rem_minmax(0,1fr)] border-t border-row-rule align-top sm:table-row'
                  )}
                >
                  <td className="row-span-3 px-1 py-2">
                    <Checkbox
                      id={id}
                      aria-label={`Schimbă: ${label}`}
                      checked={ticked(question)}
                      disabled={disabled}
                      onCheckedChange={(checked) => onTick(question, checked === true)}
                    />
                  </td>
                  <td className="px-1 pt-2 font-medium sm:py-2">
                    {label}
                    {together(question) && (
                      <span
                        className="mt-0.5 block text-[0.8125rem] leading-5 font-normal text-section-tab-foreground"
                        data-testid="risk-sheet-work-together"
                      >
                        {together(question)}
                      </span>
                    )}
                  </td>
                  <td className="px-1 text-section-tab-foreground sm:py-2 sm:text-foreground">
                    <span className="sm:hidden">acum: </span>
                    {text(current, question)}
                  </td>
                  <td className="px-1 pb-2 sm:py-2">
                    <span className="sm:hidden">după: </span>
                    {text(combined, question)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
