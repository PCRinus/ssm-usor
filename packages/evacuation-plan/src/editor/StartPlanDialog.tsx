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
import { AlertTriangle, Check, Crop, FilePlus2, ImagePlus } from 'lucide-react';
import { type ChangeEvent, useMemo, useRef, useState } from 'react';

import { computeSceneBounds, getOpeningEndpoints, isPolygonRoom } from '../geometry';
import { ISO_COLORS, ROOM_STYLES } from '../symbols';
import { createStarterPlan, STARTER_TEMPLATE_LIST, type StarterTemplateId } from '../templates';
import { type TraceCropResult, TraceCropWorkspace } from './TraceCropDialog';
import type { TraceCropRect, TraceRotation } from './types';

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
        if (isPolygonRoom(r) && r.points) {
          return (
            <polygon
              key={r.id}
              points={r.points.map((p) => `${p.x},${p.y}`).join(' ')}
              fill={style.fill}
              stroke={style.stroke}
              strokeWidth={6}
            />
          );
        }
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
      {scene.openings.map((o) => {
        const { start, end } = getOpeningEndpoints(o);
        return (
          <line
            key={o.id}
            x1={start.x}
            y1={start.y}
            x2={end.x}
            y2={end.y}
            stroke={o.isExit ? ISO_COLORS.green : '#475569'}
            strokeWidth={10}
            strokeLinecap="round"
          />
        );
      })}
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
  onConfirm: (templateId: StarterTemplateId, trace?: TraceCropResult | null) => void;
}

interface PendingTraceState extends TraceCropResult {
  name: string;
}

interface CropDraftState {
  sessionId: number;
  name: string;
  sourceDataUrl: string;
  crop?: TraceCropRect;
  rotation?: TraceRotation;
}

export function StartPlanDialog({ open, mode, onOpenChange, onConfirm }: StartPlanDialogProps) {
  const [selectedId, setSelectedId] = useState<StarterTemplateId>('birou_parter');
  const [pendingTrace, setPendingTrace] = useState<PendingTraceState | null>(null);
  const [cropDraft, setCropDraft] = useState<CropDraftState | null>(null);
  const cropSessionRef = useRef(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const isReplace = mode === 'replace';

  const handleClose = (nextOpen: boolean) => {
    if (!nextOpen) {
      setPendingTrace(null);
      setCropDraft(null);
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
      cropSessionRef.current += 1;
      setCropDraft({
        sessionId: cropSessionRef.current,
        name: file.name,
        sourceDataUrl: reader.result,
      });
    };
    reader.readAsDataURL(file);
  };

  const handleCropComplete = (result: TraceCropResult) => {
    const name = cropDraft?.name ?? 'releveu.png';
    setCropDraft(null);
    if (!isReplace) {
      setPendingTrace(null);
      onConfirm('plan_gol', result);
    } else {
      setSelectedId('plan_gol');
      setPendingTrace({ ...result, name });
    }
  };

  const handleChooseOption = (id: StarterTemplateId) => {
    if (!isReplace) {
      setPendingTrace(null);
      setCropDraft(null);
      onConfirm(id, null);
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

  const confirmLabel =
    selectedId === 'plan_gol' && pendingTrace ? 'Pornește din releveu' : CONFIRM_LABELS[selectedId];

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent
        data-testid={isReplace ? 'evacuation-new-plan-dialog' : 'evacuation-start-dialog'}
        // Left alone, the focus ring lands on the empty plan, as if it were already chosen.
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          if (event.currentTarget instanceof HTMLElement) event.currentTarget.focus();
        }}
        className={cropDraft ? 'sm:max-w-3xl' : 'sm:max-w-2xl'}
      >
        <DialogHeader>
          <DialogTitle>
            {cropDraft
              ? 'Decupează releveul'
              : isReplace
                ? 'Plan nou'
                : 'Cum începi planul de evacuare?'}
          </DialogTitle>
          <DialogDescription>
            {cropDraft
              ? 'Păstrează doar zona cu schița spațiului, ca să o poți trasa ușor peste grilă.'
              : isReplace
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

          {cropDraft ? (
            <TraceCropWorkspace
              key={cropDraft.sessionId}
              sourceDataUrl={cropDraft.sourceDataUrl}
              initialCrop={cropDraft.crop}
              initialRotation={cropDraft.rotation}
              cancelLabel="Înapoi"
              confirmLabel={isReplace ? 'Aplică decupajul' : 'Pornește din releveu'}
              onCancel={() => setCropDraft(null)}
              onConfirm={handleCropComplete}
            />
          ) : (
            <>
              <div
                className={cn(
                  'flex flex-col gap-3 rounded-lg border bg-card p-4 transition-colors hover:border-foreground/40 sm:flex-row sm:items-center sm:justify-between',
                  isReplace && selectedId === 'plan_gol'
                    ? 'border-primary ring-2 ring-primary/20'
                    : 'border-border'
                )}
              >
                <button
                  type="button"
                  data-testid="evacuation-option-plan-gol"
                  aria-pressed={isReplace ? selectedId === 'plan_gol' : undefined}
                  onClick={() => handleChooseOption('plan_gol')}
                  className="flex min-w-0 flex-1 items-start gap-3 rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {pendingTrace ? (
                    <img
                      src={pendingTrace.dataUrl}
                      alt={`Previzualizare ${pendingTrace.name}`}
                      className="size-12 shrink-0 rounded-md border border-border bg-card object-contain p-0.5"
                    />
                  ) : (
                    <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-secondary text-foreground">
                      <FilePlus2 className="size-5" aria-hidden="true" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                      <span>
                        {pendingTrace
                          ? 'Începe din releveul selectat'
                          : 'Începe de la zero, cu un plan gol'}
                      </span>
                      {isReplace && selectedId === 'plan_gol' && (
                        <Check className="size-4 text-primary" aria-hidden="true" />
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Grilă goală pregătită pentru desenare sau pentru trasare peste poza
                      releveului.
                    </p>
                    {pendingTrace && (
                      <p
                        title={pendingTrace.name}
                        className="mt-1 truncate text-xs font-medium text-success-foreground"
                      >
                        Releveu pregătit: {pendingTrace.name}
                      </p>
                    )}
                  </div>
                </button>

                <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={handleFileChange}
                  />
                  {pendingTrace && (
                    <Button
                      type="button"
                      variant="bordered"
                      size="sm"
                      data-testid="evacuation-recrop-trace-button"
                      onClick={() => {
                        cropSessionRef.current += 1;
                        setCropDraft({
                          sessionId: cropSessionRef.current,
                          name: pendingTrace.name,
                          sourceDataUrl: pendingTrace.sourceDataUrl,
                          crop: pendingTrace.crop,
                          rotation: pendingTrace.rotation,
                        });
                      }}
                    >
                      <Crop className="size-4" aria-hidden="true" />
                      Decupează
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    data-testid="evacuation-upload-trace-button"
                    onClick={() => {
                      fileInputRef.current?.click();
                    }}
                  >
                    <ImagePlus className="size-4" aria-hidden="true" />
                    {pendingTrace ? 'Schimbă poza' : 'Alege poza releveului'}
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
            </>
          )}
        </DialogBody>

        {isReplace && !cropDraft && (
          <DialogFooter>
            <Button type="button" variant="bordered" onClick={() => handleClose(false)}>
              Renunță
            </Button>
            <Button
              type="button"
              data-testid="evacuation-new-plan-confirm"
              onClick={() => {
                const traceResult = selectedId === 'plan_gol' ? pendingTrace : null;
                setPendingTrace(null);
                setCropDraft(null);
                onConfirm(selectedId, traceResult);
              }}
            >
              {confirmLabel}
            </Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}
