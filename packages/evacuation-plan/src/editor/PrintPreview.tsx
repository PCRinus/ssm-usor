import { NativeSelect, NativeSelectOption } from '@ssm-usor/ui/components/native-select';
import { cn } from '@ssm-usor/ui/lib/utils';
import { useEffect, useMemo, useRef, useState } from 'react';

import { posterRotationForFacing } from '../geometry';
import { buildPosterPages } from '../poster';
import { PosterPreviewSvg } from '../PosterPreviewSvg';
import { describePrintSize, evaluatePrintSizePage } from '../print-size';
import type {
  EvacuationInstructionStyle,
  EvacuationPaperFormat,
  EvacuationPlanScene,
  EvacuationPosterLayout,
} from '../schema';

interface PrintPreviewProps {
  plan: EvacuationPlanScene;
  activePinId: string | null;
  onSelectPin: (pinId: string) => void;
  onChangeLayout: (layout: EvacuationPosterLayout) => void;
  onChangeFormat: (format: EvacuationPaperFormat) => void;
  onChangeBilingual: (bilingual: boolean) => void;
  onChangeInstructionStyle: (style: EvacuationInstructionStyle) => void;
  maxPostingPointsForExport?: number;
  colophonText?: string | null;
}

type PreviewZoomMode = 'fit' | 'actual';

const ACTUAL_WIDTH_PX: Record<EvacuationPaperFormat, number> = {
  A3: 1120,
  A4: 740,
  A4_landscape: 920,
};

export function PrintPreview({
  plan,
  activePinId,
  onSelectPin,
  onChangeLayout,
  onChangeFormat,
  onChangeBilingual,
  onChangeInstructionStyle,
  maxPostingPointsForExport,
  colophonText,
}: PrintPreviewProps) {
  const [zoomMode, setZoomMode] = useState<PreviewZoomMode>('fit');
  const stageBoxRef = useRef<HTMLDivElement | null>(null);
  const [boxSize, setBoxSize] = useState<{ w: number; h: number } | null>(null);

  useEffect(() => {
    const el = stageBoxRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const update = () => {
      setBoxSize({ w: el.clientWidth, h: el.clientHeight });
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const activePin =
    plan.postingPoints.find((p) => p.id === activePinId) ?? plan.postingPoints[0] ?? null;
  const effectivePinId = activePin?.id ?? null;

  const page = useMemo(() => {
    const pages = buildPosterPages(plan, {
      postingPointId: effectivePinId ?? undefined,
      colophonText,
    });
    return pages[0];
  }, [plan, effectivePinId, colophonText]);

  const printWarnings = useMemo(
    () =>
      page ? describePrintSize([evaluatePrintSizePage(page)]).filter((c) => c.level !== 'ok') : [],
    [page]
  );

  const instructionStyle: EvacuationInstructionStyle = plan.meta.instructionStyle ?? 'detailed';

  const fittedStyle = useMemo(() => {
    if (!page) return undefined;
    const ratio = page.widthMm / page.heightMm;
    if (zoomMode === 'actual') {
      const w = ACTUAL_WIDTH_PX[page.paperFormat];
      return { width: `${w}px`, height: `${Math.round(w / ratio)}px` };
    }
    if (boxSize && boxSize.w > 60 && boxSize.h > 60) {
      const pad = 28;
      const availW = Math.max(200, boxSize.w - pad);
      const availH = Math.max(160, boxSize.h - pad);
      const w = Math.min(availW, availH * ratio);
      const h = w / ratio;
      return { width: `${Math.floor(w)}px`, height: `${Math.floor(h)}px` };
    }
    return undefined;
  }, [boxSize, page, zoomMode]);

  const segBtnClass = (active: boolean) =>
    cn(
      'rounded-sm px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring',
      active
        ? 'bg-card font-semibold text-foreground shadow-xs'
        : 'text-muted-foreground hover:text-foreground'
    );

  return (
    <main
      className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-background"
      aria-label="Previzualizare tipar"
    >
      <div
        data-testid="evacuation-preview-bar"
        className="flex min-h-[52px] shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border bg-card px-3.5 py-2"
      >
        <div className="flex flex-wrap items-center gap-1.5">
          {plan.postingPoints.length === 0 ? (
            <span className="text-xs text-muted-foreground">
              Niciun punct „Vă aflați aici” plasat (plan nerotit).
            </span>
          ) : (
            plan.postingPoints.map((pin) => {
              const isSelected = pin.id === effectivePinId;
              return (
                <button
                  key={pin.id}
                  type="button"
                  data-testid={`evacuation-preview-pin-${pin.id}`}
                  aria-pressed={isSelected}
                  onClick={() => onSelectPin(pin.id)}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    isSelected
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-border bg-background text-foreground hover:bg-secondary'
                  )}
                >
                  <span className="max-w-[160px] truncate">{pin.label}</span>
                  <span className="opacity-80 tabular-nums">
                    ({posterRotationForFacing(pin.facing)}°)
                  </span>
                </button>
              );
            })
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="w-[234px]">
            <NativeSelect
              size="sm"
              aria-label="Model afiș"
              value={plan.meta.layout}
              onChange={(e) => onChangeLayout(e.target.value as EvacuationPosterLayout)}
            >
              <NativeSelectOption value="romanian_3col">
                Cadru românesc, 3 coloane
              </NativeSelectOption>
              <NativeSelectOption value="iso_23601">SR ISO 23601</NativeSelectOption>
              <NativeSelectOption value="pvc_insert">Doar schița (PVC)</NativeSelectOption>
            </NativeSelect>
          </div>

          <div className="w-[124px]">
            <NativeSelect
              size="sm"
              aria-label="Format tipar"
              value={plan.meta.paperFormat}
              onChange={(e) => onChangeFormat(e.target.value as EvacuationPaperFormat)}
            >
              <NativeSelectOption value="A3">A3 peisaj</NativeSelectOption>
              <NativeSelectOption value="A4">A4 portret</NativeSelectOption>
              <NativeSelectOption value="A4_landscape">A4 peisaj</NativeSelectOption>
            </NativeSelect>
          </div>

          {plan.meta.layout !== 'pvc_insert' && (
            <>
              <div
                role="group"
                aria-label="Limbă afiș"
                className="inline-flex rounded-md border border-border bg-secondary p-0.5"
              >
                <button
                  type="button"
                  aria-pressed={!plan.meta.bilingual}
                  onClick={() => onChangeBilingual(false)}
                  className={segBtnClass(!plan.meta.bilingual)}
                >
                  Română
                </button>
                <button
                  type="button"
                  aria-pressed={plan.meta.bilingual}
                  onClick={() => onChangeBilingual(true)}
                  className={segBtnClass(plan.meta.bilingual)}
                >
                  Română + engleză
                </button>
              </div>

              <div
                role="group"
                aria-label="Stil instrucțiuni"
                className="inline-flex rounded-md border border-border bg-secondary p-0.5"
              >
                <button
                  type="button"
                  aria-pressed={instructionStyle === 'detailed'}
                  onClick={() => onChangeInstructionStyle('detailed')}
                  className={segBtnClass(instructionStyle === 'detailed')}
                >
                  Detaliat
                </button>
                <button
                  type="button"
                  aria-pressed={instructionStyle === 'concise'}
                  onClick={() => onChangeInstructionStyle('concise')}
                  className={segBtnClass(instructionStyle === 'concise')}
                >
                  Scurt
                </button>
              </div>
            </>
          )}

          <div
            role="group"
            aria-label="Zoom previzualizare"
            className="inline-flex rounded-md border border-border bg-secondary p-0.5"
          >
            <button
              type="button"
              aria-pressed={zoomMode === 'fit'}
              onClick={() => setZoomMode('fit')}
              className={segBtnClass(zoomMode === 'fit')}
            >
              Încadrează
            </button>
            <button
              type="button"
              aria-pressed={zoomMode === 'actual'}
              onClick={() => setZoomMode('actual')}
              className={segBtnClass(zoomMode === 'actual')}
            >
              100%
            </button>
          </div>
        </div>
      </div>

      {maxPostingPointsForExport === 1 && activePin && (
        <div
          data-testid="evacuation-preview-export-note"
          className="shrink-0 border-b border-border bg-card/70 px-4 py-1.5 text-center text-xs text-muted-foreground"
        >
          Descarci gratuit afișul ales:{' '}
          <span className="font-medium text-foreground">{activePin.label}</span>.
        </div>
      )}

      {printWarnings.length > 0 && (
        <div
          role="status"
          data-testid="evacuation-preview-print-warnings"
          className="max-h-28 shrink-0 space-y-0.5 overflow-y-auto border-b border-warning-border bg-warning px-4 py-1.5 text-xs text-warning-foreground"
        >
          {printWarnings.map((c) => (
            <p key={c.id}>{c.message}</p>
          ))}
        </div>
      )}

      <div
        ref={stageBoxRef}
        className={cn(
          'flex min-h-0 flex-1 items-center justify-center p-3.5',
          zoomMode === 'fit' ? 'overflow-hidden' : 'items-start justify-start overflow-auto p-6'
        )}
      >
        {page && (
          <div
            data-testid="evacuation-poster-frame"
            style={fittedStyle}
            className={cn(
              'evp-poster-frame shrink-0 bg-white',
              !fittedStyle &&
                (page.paperFormat === 'A4'
                  ? 'aspect-[210/297] max-h-full max-w-[640px]'
                  : 'aspect-[420/297] max-h-full w-full max-w-[960px]'),
              zoomMode === 'actual' && 'mx-auto'
            )}
          >
            <PosterPreviewSvg page={page} className="block h-full w-full" />
          </div>
        )}
      </div>
    </main>
  );
}
