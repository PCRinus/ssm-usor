import { Alert, AlertDescription } from '@ssm-usor/ui/components/alert';
import { Button } from '@ssm-usor/ui/components/button';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@ssm-usor/ui/components/dialog';
import { cn } from '@ssm-usor/ui/lib/utils';
import { AlertTriangle, Check, FilePlus2, ImagePlus } from 'lucide-react';
import { type ChangeEvent, useMemo, useRef, useState } from 'react';

import { computeSceneBounds } from '../geometry';
import { ISO_COLORS, ROOM_STYLES } from '../symbols';
import { createStarterPlan, STARTER_TEMPLATE_LIST, type StarterTemplateId } from '../templates';

const EXAMPLE_TEMPLATE_IDS: readonly Exclude<StarterTemplateId, 'plan_gol'>[] = [
  'birou_parter',
  'pensiune_camera',
  'cafenea_comercial',
];

const CONFIRM_LABELS: Record<StarterTemplateId, string> = {
  plan_gol: 'Începe cu plan gol',
  birou_parter: 'Înlocuiește cu exemplul Birou, parter',
  pensiune_camera: 'Înlocuiește cu exemplul Pensiune',
  cafenea_comercial: 'Înlocuiește cu exemplul Cafenea',
};

function MiniPlanPreview({ templateId }: { templateId: Exclude<StarterTemplateId, 'plan_gol'> }) {
  const scene = useMemo(() => createStarterPlan(templateId), [templateId]);
  const bounds = useMemo(() => computeSceneBounds(scene), [scene]);
  const pad = 28;
  const vbX = bounds.minX - pad;
  const vbY = bounds.minY - pad;
  const vbW = bounds.width + pad * 2;
  const vbH = bounds.height + pad * 2;

  return (
    <svg
      viewBox={`${vbX} ${vbY} ${vbW} ${vbH}`}
      className="h-24 w-full rounded-md border border-border bg-card"
      aria-hidden="true"
    >
      {scene.rooms.map((r) => {
        const style = ROOM_STYLES[r.kind];
        return (
          <rect
            key={r.id}
            x={r.x}
            y={r.y}
            width={r.w}
            height={r.h}
            fill={style.fill}
            stroke={style.stroke}
            strokeWidth={6}
          />
        );
      })}
      {scene.openings.map((o) => (
        <line
          key={o.id}
          x1={o.orientation === 'h' ? o.x - o.width / 2 : o.x}
          y1={o.orientation === 'v' ? o.y - o.width / 2 : o.y}
          x2={o.orientation === 'h' ? o.x + o.width / 2 : o.x}
          y2={o.orientation === 'v' ? o.y + o.width / 2 : o.y}
          stroke={o.isExit ? ISO_COLORS.green : '#475569'}
          strokeWidth={10}
          strokeLinecap="round"
        />
      ))}
      {scene.routes.map((rt) => (
        <polyline
          key={rt.id}
          points={rt.points.map((p) => `${p.x},${p.y}`).join(' ')}
          fill="none"
          stroke={ISO_COLORS.green}
          strokeWidth={11}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray={rt.kind === 'secondary' ? '20 14' : undefined}
        />
      ))}
      {scene.postingPoints.map((pin) => (
        <circle
          key={pin.id}
          cx={pin.x}
          cy={pin.y}
          r={16}
          fill={ISO_COLORS.blue}
          stroke="#ffffff"
          strokeWidth={5}
        />
      ))}
    </svg>
  );
}

interface StartPlanDialogProps {
  open: boolean;
  mode: 'start' | 'replace';
  onOpenChange: (open: boolean) => void;
  onConfirm: (templateId: StarterTemplateId, traceDataUrl?: string | null) => void;
}

export function StartPlanDialog({ open, mode, onOpenChange, onConfirm }: StartPlanDialogProps) {
  const [selectedId, setSelectedId] = useState<StarterTemplateId>('birou_parter');
  const [pendingTrace, setPendingTrace] = useState<{ name: string; dataUrl: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const isReplace = mode === 'replace';

  const handleClose = (nextOpen: boolean) => {
    if (!nextOpen) {
      setPendingTrace(null);
    }
    onOpenChange(nextOpen);
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      if (!isReplace) {
        onConfirm('plan_gol', reader.result);
        handleClose(false);
      } else {
        setSelectedId('plan_gol');
        setPendingTrace({ name: file.name, dataUrl: reader.result });
      }
    };
    reader.readAsDataURL(file);
  };

  const handleChooseOption = (id: StarterTemplateId) => {
    if (!isReplace) {
      onConfirm(id, null);
      handleClose(false);
    } else {
      setSelectedId(id);
      if (id !== 'plan_gol') {
        setPendingTrace(null);
      }
    }
  };

  const examples = EXAMPLE_TEMPLATE_IDS.map((id) =>
    STARTER_TEMPLATE_LIST.find((t) => t.id === id)!
  );

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent
        data-testid={isReplace ? 'evacuation-new-plan-dialog' : 'evacuation-start-dialog'}
        className="sm:max-w-2xl"
      >
        <DialogHeader>
          <DialogTitle>{isReplace ? 'Plan nou' : 'Cum începi planul de evacuare?'}</DialogTitle>
          <DialogDescription>
            {isReplace
              ? 'Alege un plan gol sau un exemplu de pornire pe care să îl adaptezi clădirii tale.'
              : 'Poți începe cu o schiță goală peste poza releveului sau poți modifica direct un exemplu.'}
          </DialogDescription>
        </DialogHeader>

        <DialogBody className="space-y-4">
          {isReplace && (
            <Alert variant="warning" data-testid="evacuation-new-plan-warning">
              <AlertTriangle className="size-4" aria-hidden="true" />
              <AlertDescription>
                Schița de acum se înlocuiește. Dacă te răzgândești, apasă Anulează în bara de sus și
                o recuperezi.
              </AlertDescription>
            </Alert>
          )}

          <div
            role="button"
            tabIndex={0}
            data-testid="evacuation-option-plan-gol"
            aria-pressed={isReplace ? selectedId === 'plan_gol' : undefined}
            onClick={() => handleChooseOption('plan_gol')}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                handleChooseOption('plan_gol');
              }
            }}
            className={cn(
              'flex flex-col gap-3 rounded-lg border bg-card p-4 text-left transition-colors outline-none hover:border-foreground/40 focus-visible:ring-2 focus-visible:ring-ring sm:flex-row sm:items-center sm:justify-between',
              isReplace && selectedId === 'plan_gol'
                ? 'border-primary ring-2 ring-primary/20'
                : 'border-border'
            )}
          >
            <div className="flex items-start gap-3">
              <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-secondary text-foreground">
                <FilePlus2 className="size-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                  <span>Începe de la zero, cu un plan gol</span>
                  {isReplace && selectedId === 'plan_gol' && (
                    <Check className="size-4 text-primary" aria-hidden="true" />
                  )}
                </div>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Grilă goală pregătită pentru desenare sau pentru trasare peste poza releveului.
                </p>
                {pendingTrace && (
                  <p className="mt-1 text-xs font-medium text-success-foreground">
                    Releveu pregătit: {pendingTrace.name}
                  </p>
                )}
              </div>
            </div>

            <div className="shrink-0">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleFileChange}
              />
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={(e) => {
                  e.stopPropagation();
                  fileInputRef.current?.click();
                }}
              >
                <ImagePlus className="size-4" aria-hidden="true" />
                Alege poza releveului
              </Button>
            </div>
          </div>

          <div className="space-y-2.5">
            <p className="text-sm font-medium text-foreground">
              Sau pornește de la un exemplu și schimbă-l după clădirea ta
            </p>
            <div className="grid gap-3 sm:grid-cols-3">
              {examples.map((tpl) => {
                const isSelected = isReplace && selectedId === tpl.id;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    data-testid={`evacuation-option-${tpl.id}`}
                    aria-pressed={isReplace ? isSelected : undefined}
                    onClick={() => handleChooseOption(tpl.id)}
                    className={cn(
                      'flex flex-col gap-2.5 rounded-lg border bg-card p-3 text-left transition-colors outline-none hover:border-foreground/40 focus-visible:ring-2 focus-visible:ring-ring',
                      isSelected ? 'border-primary ring-2 ring-primary/20' : 'border-border'
                    )}
                  >
                    <MiniPlanPreview
                      templateId={tpl.id as Exclude<StarterTemplateId, 'plan_gol'>}
                    />
                    <div>
                      <div className="flex items-center justify-between gap-1 text-sm font-semibold text-foreground">
                        <span>{tpl.name}</span>
                        {isSelected && (
                          <Check className="size-4 shrink-0 text-primary" aria-hidden="true" />
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-muted-foreground">{tpl.subtitle}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </DialogBody>

        {isReplace && (
          <DialogFooter>
            <Button type="button" variant="bordered" onClick={() => handleClose(false)}>
              Renunță
            </Button>
            <Button
              type="button"
              data-testid="evacuation-new-plan-confirm"
              onClick={() => {
                onConfirm(
                  selectedId,
                  selectedId === 'plan_gol' ? (pendingTrace?.dataUrl ?? null) : null
                );
                handleClose(false);
              }}
            >
              {CONFIRM_LABELS[selectedId]}
            </Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}
