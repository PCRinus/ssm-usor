import { Button } from '@ssm-usor/ui/components/button';
import { Checkbox } from '@ssm-usor/ui/components/checkbox';
import { Input } from '@ssm-usor/ui/components/input';
import { Label } from '@ssm-usor/ui/components/label';
import { NativeSelect, NativeSelectOption } from '@ssm-usor/ui/components/native-select';
import { Separator } from '@ssm-usor/ui/components/separator';
import { Textarea } from '@ssm-usor/ui/components/textarea';
import { cn } from '@ssm-usor/ui/lib/utils';
import { AlertTriangle, Check, CheckCircle2, ChevronDown, RotateCw, X } from 'lucide-react';

import type { ComplianceCheckItem } from '../checks';
import { posterRotationForFacing } from '../geometry';
import {
  type EvacuationDirection,
  type EvacuationInstructionStyle,
  type EvacuationLiftProhibitionMode,
  type EvacuationPaperFormat,
  type EvacuationPlanMeta,
  type EvacuationPlanScene,
  type EvacuationPosterLayout,
  type EvacuationSmokingRule,
  MAX_OCCUPANCY,
} from '../schema';
import { NumericDraftInput } from './NumericDraftInput';
import type { EditorView, PlanHistoryMode, SelectionRef } from './types';

const fieldLabelClass = 'text-xs font-medium text-section-tab-foreground';

interface InspectorPlanPanelProps {
  plan: EvacuationPlanScene;
  view: EditorView;
  activePinId: string | null;
  checks: readonly ComplianceCheckItem[];
  issueCount: number;
  checksOpen: boolean;
  onToggleChecksOpen: () => void;
  onSelect: (sel: SelectionRef | null) => void;
  onFocusPin: (pinId: string) => void;
  onUpdatePlan: (
    updater: (draft: EvacuationPlanScene) => void,
    recordHistory?: PlanHistoryMode
  ) => void;
}

export function InspectorPlanPanel({
  plan,
  view,
  activePinId,
  checks,
  issueCount,
  checksOpen,
  onToggleChecksOpen,
  onSelect,
  onFocusPin,
  onUpdatePlan,
}: InspectorPlanPanelProps) {
  const updateMeta = <K extends keyof EvacuationPlanMeta>(
    key: K,
    val: EvacuationPlanMeta[K],
    recordHistory?: PlanHistoryMode
  ) => {
    onUpdatePlan(
      (draft) => {
        draft.meta[key] = val;
      },
      recordHistory ?? `meta:${key}`
    );
  };

  const m = plan.meta;
  const instructionStyle: EvacuationInstructionStyle = m.instructionStyle ?? 'detailed';

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto p-3.5">
      <div>
        <button
          type="button"
          data-testid="evacuation-checks-summary"
          aria-expanded={checksOpen}
          onClick={onToggleChecksOpen}
          className={cn(
            'flex w-full items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring',
            issueCount === 0
              ? 'border-success-border bg-success text-success-foreground hover:bg-success/80'
              : 'border-warning-border bg-warning text-warning-foreground hover:bg-warning/80'
          )}
        >
          <span className="flex min-w-0 items-center gap-2">
            {issueCount === 0 ? (
              <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
            ) : (
              <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
            )}
            <span className="leading-snug">
              {issueCount === 0
                ? `Planul trece toate cele ${checks.length} verificări — OMAI 163/2007 & SR ISO 23601`
                : `${issueCount} ${issueCount === 1 ? 'verificare necesită atenție' : 'verificări necesită atenție'} — OMAI 163/2007 & SR ISO 23601`}
            </span>
          </span>
          <ChevronDown
            className={cn('size-4 shrink-0 transition-transform', checksOpen && 'rotate-180')}
            aria-hidden="true"
          />
        </button>

        {checksOpen && (
          <div className="mt-2 space-y-1.5" data-testid="evacuation-checks-list">
            {checks.map((c) => (
              <div
                key={c.id}
                className={cn(
                  'flex items-start gap-2 rounded-md border px-2.5 py-1.5 text-xs',
                  c.level === 'ok' && 'border-success-border bg-success text-success-foreground',
                  c.level === 'warn' && 'border-warning-border bg-warning text-warning-foreground',
                  c.level === 'error' &&
                    'border-destructive-border bg-destructive-soft text-destructive-foreground'
                )}
              >
                <span className="mt-0.5 shrink-0">
                  {c.level === 'ok' ? (
                    <Check className="size-3.5" aria-hidden="true" />
                  ) : c.level === 'warn' ? (
                    <AlertTriangle className="size-3.5" aria-hidden="true" />
                  ) : (
                    <X className="size-3.5" aria-hidden="true" />
                  )}
                </span>
                <span>{c.message}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-xs font-medium text-section-tab-foreground">
          <span>Puncte de afișare („Vă aflați aici”)</span>
          <span className="font-semibold text-foreground tabular-nums">
            {plan.postingPoints.length}
          </span>
        </div>
        {plan.postingPoints.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            Folosește unealta „Punct Vă aflați aici” din panoul Elemente pentru a marca peretele
            unde va fi afișat planul.
          </p>
        ) : (
          <div className="space-y-1">
            {plan.postingPoints.map((pin) => {
              const isActive = activePinId === pin.id;
              const rot = posterRotationForFacing(pin.facing);
              return (
                <div
                  key={pin.id}
                  className={cn(
                    'flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-xs transition-colors',
                    isActive
                      ? 'border-primary/40 bg-info/60 text-foreground'
                      : 'border-border bg-card text-foreground hover:bg-secondary/60'
                  )}
                >
                  <button
                    type="button"
                    className="flex min-w-0 flex-1 items-center gap-2 text-left outline-none"
                    onClick={() => {
                      onFocusPin(pin.id);
                      if (view === 'edit') onSelect({ type: 'pin', id: pin.id });
                    }}
                  >
                    <span
                      className="size-2.5 shrink-0 rounded-full bg-[#005eb8]"
                      aria-hidden="true"
                    />
                    <span className="truncate font-medium">{pin.label}</span>
                    <span className="shrink-0 text-muted-foreground tabular-nums">{rot}°</span>
                  </button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    title="Rotește cu 90°"
                    aria-label={`Rotește ${pin.label} cu 90°`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onUpdatePlan((d) => {
                        const target = d.postingPoints.find((x) => x.id === pin.id);
                        if (target) {
                          target.facing = ((target.facing + 90) % 360) as EvacuationDirection;
                        }
                      }, true);
                    }}
                  >
                    <RotateCw className="size-3.5" aria-hidden="true" />
                  </Button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <Separator />

      <div className="space-y-3">
        <div className="space-y-1.5">
          <Label htmlFor="evp-meta-format" className={fieldLabelClass}>
            Format tipar
          </Label>
          <NativeSelect
            id="evp-meta-format"
            size="sm"
            className="h-9"
            value={m.paperFormat}
            onChange={(e) =>
              updateMeta('paperFormat', e.target.value as EvacuationPaperFormat, true)
            }
          >
            <NativeSelectOption value="A3">A3 peisaj — holuri și niveluri</NativeSelectOption>
            <NativeSelectOption value="A4">
              A4 portret — camere de cazare și încăperi
            </NativeSelectOption>
            <NativeSelectOption value="A4_landscape">A4 peisaj</NativeSelectOption>
          </NativeSelect>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="evp-meta-layout" className={fieldLabelClass}>
            Model afiș
          </Label>
          <NativeSelect
            id="evp-meta-layout"
            size="sm"
            className="h-9"
            value={m.layout}
            onChange={(e) => updateMeta('layout', e.target.value as EvacuationPosterLayout, true)}
          >
            <NativeSelectOption value="romanian_3col">Cadru românesc, 3 coloane</NativeSelectOption>
            <NativeSelectOption value="iso_23601">SR ISO 23601</NativeSelectOption>
            <NativeSelectOption value="pvc_insert">Doar schița (PVC)</NativeSelectOption>
          </NativeSelect>
        </div>

        <div className="space-y-1.5">
          <span className={fieldLabelClass}>Text instrucțiuni</span>
          <div
            role="group"
            aria-label="Text instrucțiuni"
            className="grid grid-cols-2 rounded-md border border-border bg-secondary p-0.5"
          >
            {(
              [
                { id: 'detailed', label: 'Detaliat' },
                { id: 'concise', label: 'Scurt' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                aria-pressed={instructionStyle === opt.id}
                onClick={() => updateMeta('instructionStyle', opt.id, true)}
                className={cn(
                  'rounded-sm px-2.5 py-1 text-xs font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  instructionStyle === opt.id
                    ? 'bg-card font-semibold text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <Label htmlFor="evp-meta-bilingual" className="cursor-pointer text-xs font-normal">
          <Checkbox
            id="evp-meta-bilingual"
            checked={m.bilingual}
            onCheckedChange={(checked) => updateMeta('bilingual', checked === true, true)}
          />
          <span>Afiș bilingv (română și engleză)</span>
        </Label>

        <Separator />

        <div className="space-y-1.5">
          <Label htmlFor="evp-meta-company" className={fieldLabelClass}>
            Denumire firmă / obiectiv
          </Label>
          <Input
            id="evp-meta-company"
            type="text"
            className="h-9"
            value={m.companyName}
            placeholder="Ex: S.C. EXEMPLU S.R.L."
            onChange={(e) => updateMeta('companyName', e.target.value)}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="evp-meta-level" className={fieldLabelClass}>
            Nivel / încăpere
          </Label>
          <Input
            id="evp-meta-level"
            type="text"
            className="h-9"
            value={m.levelTitle}
            placeholder="Ex: PARTER, ETAJ 1, CAMERA 104"
            onChange={(e) => updateMeta('levelTitle', e.target.value)}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="evp-meta-workplace" className={fieldLabelClass}>
            Punct de lucru
          </Label>
          <Input
            id="evp-meta-workplace"
            type="text"
            className="h-9"
            value={m.workplaceName}
            placeholder="Ex: Sediu administrativ"
            onChange={(e) => updateMeta('workplaceName', e.target.value)}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="evp-meta-address" className={fieldLabelClass}>
            Adresă punct de lucru
          </Label>
          <Input
            id="evp-meta-address"
            type="text"
            className="h-9"
            value={m.workplaceAddress}
            placeholder="Ex: Str. Avram Iancu nr. 14, Cluj-Napoca"
            onChange={(e) => updateMeta('workplaceAddress', e.target.value)}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="evp-meta-assembly" className={fieldLabelClass}>
            Punct de adunare exterior
          </Label>
          <Textarea
            id="evp-meta-assembly"
            rows={2}
            className="min-h-14 resize-none text-sm md:text-sm"
            value={m.assemblyPoint}
            placeholder="Ex: Parcarea din fața clădirii"
            onChange={(e) => updateMeta('assemblyPoint', e.target.value)}
          />
        </div>

        <div className="grid grid-cols-2 items-end gap-2.5">
          <div className="space-y-1.5">
            <Label
              htmlFor="evp-meta-occupancy"
              className={cn(fieldLabelClass, 'whitespace-nowrap')}
            >
              Capacitate maximă
            </Label>
            <div className="relative">
              <NumericDraftInput
                id="evp-meta-occupancy"
                value={m.maxOccupancy}
                min={1}
                max={MAX_OCCUPANCY}
                step={1}
                allowEmpty
                snap={Math.floor}
                className="pr-11"
                onCommit={(next) => updateMeta('maxOccupancy', next, true)}
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-xs text-muted-foreground"
              >
                pers.
              </span>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="evp-meta-date" className={cn(fieldLabelClass, 'whitespace-nowrap')}>
              Data
            </Label>
            <Input
              id="evp-meta-date"
              type="text"
              className="h-9"
              value={m.date}
              placeholder="zz.ll.aaaa"
              onChange={(e) => updateMeta('date', e.target.value)}
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="evp-meta-drafted" className={fieldLabelClass}>
            Întocmit (opțional)
          </Label>
          <Input
            id="evp-meta-drafted"
            type="text"
            className="h-9"
            value={m.draftedBy}
            placeholder="Numele persoanei care a întocmit planul"
            onChange={(e) => updateMeta('draftedBy', e.target.value)}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="evp-meta-approved" className={fieldLabelClass}>
            Aprobat (reprezentant legal)
          </Label>
          <Input
            id="evp-meta-approved"
            type="text"
            className="h-9"
            value={m.approvedBy}
            placeholder="Ex: Elena Ionescu (Administrator)"
            onChange={(e) => updateMeta('approvedBy', e.target.value)}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="evp-meta-nolift" className={fieldLabelClass}>
            Interdicție folosire lift
          </Label>
          <NativeSelect
            id="evp-meta-nolift"
            size="sm"
            className="h-9"
            value={m.liftProhibition}
            onChange={(e) =>
              updateMeta('liftProhibition', e.target.value as EvacuationLiftProhibitionMode, true)
            }
          >
            <NativeSelectOption value="auto">Automat (dacă există lift pe plan)</NativeSelectOption>
            <NativeSelectOption value="always">Afișează mereu</NativeSelectOption>
            <NativeSelectOption value="never">Ascunde</NativeSelectOption>
          </NativeSelect>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="evp-meta-smoking" className={fieldLabelClass}>
            Reglementarea fumatului
          </Label>
          <NativeSelect
            id="evp-meta-smoking"
            size="sm"
            className="h-9"
            value={m.smokingRule}
            onChange={(e) =>
              updateMeta('smokingRule', e.target.value as EvacuationSmokingRule, true)
            }
          >
            <NativeSelectOption value="designated_places">
              Permis numai în locuri amenajate
            </NativeSelectOption>
            <NativeSelectOption value="forbidden_everywhere">
              Interzis în toate spațiile unității
            </NativeSelectOption>
          </NativeSelect>
        </div>
      </div>
    </div>
  );
}
