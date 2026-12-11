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
import { AlertCircle, Maximize2, RotateCcw, RotateCw } from 'lucide-react';
import {
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useRef,
  useState,
} from 'react';

import {
  type CropHandle,
  cropTraceImageDataUrl,
  DEFAULT_TRACE_CROP,
  FULL_TRACE_CROP,
  moveTraceCrop,
  renderRotatedPreviewDataUrl,
  resizeTraceCrop,
  rotateTraceCrop,
  stepTraceRotation,
} from './trace-crop';
import type { TraceCropRect, TraceRotation } from './types';

export interface TraceCropResult {
  dataUrl: string;
  sourceDataUrl: string;
  crop: TraceCropRect;
  rotation: TraceRotation;
}

interface TraceCropWorkspaceProps {
  sourceDataUrl: string;
  initialCrop?: TraceCropRect;
  initialRotation?: TraceRotation;
  cancelLabel?: string;
  confirmLabel: string;
  onCancel: () => void;
  onConfirm: (result: TraceCropResult) => void;
}

const CORNER_HANDLES: {
  handle: Exclude<CropHandle, 'move'>;
  cursor: string;
  label: string;
  className: string;
}[] = [
  {
    handle: 'nw',
    cursor: 'nwse-resize',
    label: 'Colțul din stânga sus al cadrului de decupare',
    className: '-top-4 -left-4',
  },
  {
    handle: 'ne',
    cursor: 'nesw-resize',
    label: 'Colțul din dreapta sus al cadrului de decupare',
    className: '-top-4 -right-4',
  },
  {
    handle: 'sw',
    cursor: 'nesw-resize',
    label: 'Colțul din stânga jos al cadrului de decupare',
    className: '-bottom-4 -left-4',
  },
  {
    handle: 'se',
    cursor: 'nwse-resize',
    label: 'Colțul din dreapta jos al cadrului de decupare',
    className: '-right-4 -bottom-4',
  },
];

const EDGE_HANDLES: {
  handle: Exclude<CropHandle, 'move'>;
  cursor: string;
  label: string;
  className: string;
}[] = [
  {
    handle: 'n',
    cursor: 'ns-resize',
    label: 'Marginea de sus a cadrului de decupare',
    className: '-top-4 left-1/2 h-8 w-12 -translate-x-1/2',
  },
  {
    handle: 's',
    cursor: 'ns-resize',
    label: 'Marginea de jos a cadrului de decupare',
    className: '-bottom-4 left-1/2 h-8 w-12 -translate-x-1/2',
  },
  {
    handle: 'w',
    cursor: 'ew-resize',
    label: 'Marginea din stânga a cadrului de decupare',
    className: 'top-1/2 -left-4 h-12 w-8 -translate-y-1/2',
  },
  {
    handle: 'e',
    cursor: 'ew-resize',
    label: 'Marginea din dreapta a cadrului de decupare',
    className: 'top-1/2 -right-4 h-12 w-8 -translate-y-1/2',
  },
];

export function TraceCropWorkspace({
  sourceDataUrl,
  initialCrop,
  initialRotation = 0,
  cancelLabel = 'Înapoi',
  confirmLabel,
  onCancel,
  onConfirm,
}: TraceCropWorkspaceProps) {
  const [crop, setCrop] = useState<TraceCropRect>(initialCrop ?? DEFAULT_TRACE_CROP);
  const [rotation, setRotation] = useState<TraceRotation>(initialRotation);
  const [previewState, setPreviewState] = useState<{
    rotation: TraceRotation;
    url: string | null;
  }>(() => ({
    rotation: initialRotation,
    url: initialRotation === 0 ? sourceDataUrl : null,
  }));
  const [isApplying, setIsApplying] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const mountedRef = useRef(true);
  const cancelledRef = useRef(false);
  const dragRef = useRef<{
    handle: CropHandle;
    startClientX: number;
    startClientY: number;
    startCrop: TraceCropRect;
  } | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    cancelledRef.current = false;
    return () => {
      mountedRef.current = false;
      cancelledRef.current = true;
    };
  }, []);

  useEffect(() => {
    if (rotation === 0) return;
    let active = true;
    void renderRotatedPreviewDataUrl(sourceDataUrl, rotation)
      .then((url) => {
        if (active) {
          setPreviewState({ rotation, url });
          setErrorMessage(null);
        }
      })
      .catch(() => {
        if (active) {
          setErrorMessage('Nu am putut roti imaginea pentru previzualizare.');
        }
      });
    return () => {
      active = false;
    };
  }, [sourceDataUrl, rotation]);

  const handlePointerDown = (handle: CropHandle, e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      handle,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startCrop: crop,
    };
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    const stage = stageRef.current;
    if (!drag || !stage) return;
    const rect = stage.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const dx = (e.clientX - drag.startClientX) / rect.width;
    const dy = (e.clientY - drag.startClientY) / rect.height;

    if (drag.handle === 'move') {
      setCrop(moveTraceCrop(drag.startCrop, dx, dy));
    } else {
      setCrop(resizeTraceCrop(drag.startCrop, drag.handle, dx, dy));
    }
  };

  const handlePointerUp = () => {
    dragRef.current = null;
  };

  const handleKeyAdjust = (handle: CropHandle, e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return;
    const step = e.shiftKey ? 0.05 : 0.02;
    let dx = 0;
    let dy = 0;
    if (e.key === 'ArrowLeft') dx = -step;
    else if (e.key === 'ArrowRight') dx = step;
    else if (e.key === 'ArrowUp') dy = -step;
    else if (e.key === 'ArrowDown') dy = step;
    else return;

    e.preventDefault();
    e.stopPropagation();
    setCrop((prev) =>
      handle === 'move' ? moveTraceCrop(prev, dx, dy) : resizeTraceCrop(prev, handle, dx, dy)
    );
  };

  const handleRotate = (direction: 'cw' | 'ccw') => {
    setErrorMessage(null);
    setRotation((prev) => stepTraceRotation(prev, direction));
    setCrop((prev) => rotateTraceCrop(prev, direction));
  };

  const handleCancel = () => {
    cancelledRef.current = true;
    onCancel();
  };

  const handleConfirm = async () => {
    setIsApplying(true);
    setErrorMessage(null);
    try {
      const croppedUrl = await cropTraceImageDataUrl(sourceDataUrl, crop, rotation);
      if (!mountedRef.current || cancelledRef.current) return;
      onConfirm({
        dataUrl: croppedUrl,
        sourceDataUrl,
        crop,
        rotation,
      });
    } catch (error) {
      if (!mountedRef.current || cancelledRef.current) return;
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Imaginea nu a putut fi decupată. Încearcă alt fișier.'
      );
    } finally {
      if (mountedRef.current) {
        setIsApplying(false);
      }
    }
  };

  const readyPreviewUrl =
    rotation === 0 ? sourceDataUrl : previewState.rotation === rotation ? previewState.url : null;

  return (
    <div data-testid="evacuation-trace-crop-workspace" className="space-y-3">
      {errorMessage && (
        <Alert variant="destructive" data-testid="evacuation-crop-error">
          <AlertCircle className="size-4" aria-hidden="true" />
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          Trage colțurile sau marginile cadrului de decupare ca să păstrezi doar schița spațiului,
          fără tabelele și ștampilele documentului.
        </p>
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            variant="secondary"
            size="xs"
            data-testid="evacuation-crop-rotate-ccw"
            onClick={() => handleRotate('ccw')}
          >
            <RotateCcw className="size-3.5" aria-hidden="true" />
            Stânga 90°
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="xs"
            data-testid="evacuation-crop-rotate-cw"
            onClick={() => handleRotate('cw')}
          >
            <RotateCw className="size-3.5" aria-hidden="true" />
            Dreapta 90°
          </Button>
          <Button
            type="button"
            variant="bordered"
            size="xs"
            data-testid="evacuation-crop-reset"
            onClick={() => setCrop(FULL_TRACE_CROP)}
          >
            <Maximize2 className="size-3.5" aria-hidden="true" />
            Toată imaginea
          </Button>
        </div>
      </div>

      <div className="flex min-h-48 items-center justify-center overflow-hidden rounded-lg border border-border bg-secondary/70 p-3">
        {readyPreviewUrl ? (
          <div
            ref={stageRef}
            data-testid="evacuation-crop-stage"
            className="relative inline-block max-w-full touch-none select-none"
          >
            <img
              src={readyPreviewUrl}
              alt="Previzualizare releveu pentru decupare"
              draggable={false}
              className="block max-h-[48vh] max-w-full rounded-sm bg-card object-contain"
            />

            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 bg-foreground/45"
              style={{ height: `${crop.y * 100}%` }}
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 bg-foreground/45"
              style={{ height: `${(1 - crop.y - crop.h) * 100}%` }}
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-0 bg-foreground/45"
              style={{
                top: `${crop.y * 100}%`,
                height: `${crop.h * 100}%`,
                width: `${crop.x * 100}%`,
              }}
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute right-0 bg-foreground/45"
              style={{
                top: `${crop.y * 100}%`,
                height: `${crop.h * 100}%`,
                width: `${(1 - crop.x - crop.w) * 100}%`,
              }}
            />

            <div
              data-testid="evacuation-crop-box"
              role="group"
              tabIndex={0}
              aria-label="Zona de decupare a releveului. Folosește săgețile pentru a muta cadrul."
              onPointerDown={(e) => handlePointerDown('move', e)}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              onKeyDown={(e) => handleKeyAdjust('move', e)}
              className="absolute cursor-move border-2 border-primary shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
              style={{
                left: `${crop.x * 100}%`,
                top: `${crop.y * 100}%`,
                width: `${crop.w * 100}%`,
                height: `${crop.h * 100}%`,
              }}
            >
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3"
              >
                <span className="border-r border-b border-primary/35" />
                <span className="border-r border-b border-primary/35" />
                <span className="border-b border-primary/35" />
                <span className="border-r border-b border-primary/35" />
                <span className="border-r border-b border-primary/35" />
                <span className="border-b border-primary/35" />
                <span className="border-r border-primary/35" />
                <span className="border-r border-primary/35" />
                <span />
              </div>

              {EDGE_HANDLES.map(({ handle, cursor, label, className }) => (
                <div
                  key={handle}
                  data-crop-handle={handle}
                  role="button"
                  tabIndex={0}
                  aria-label={label}
                  onPointerDown={(e) => handlePointerDown(handle, e)}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerUp}
                  onKeyDown={(e) => handleKeyAdjust(handle, e)}
                  style={{ cursor }}
                  className={`absolute flex items-center justify-center rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring ${className}`}
                >
                  <span
                    className={
                      handle === 'n' || handle === 's'
                        ? 'h-1.5 w-6 rounded-full border border-primary bg-card shadow-xs'
                        : 'h-6 w-1.5 rounded-full border border-primary bg-card shadow-xs'
                    }
                  />
                </div>
              ))}

              {CORNER_HANDLES.map(({ handle, cursor, label, className }) => (
                <div
                  key={handle}
                  data-crop-handle={handle}
                  role="button"
                  tabIndex={0}
                  aria-label={label}
                  onPointerDown={(e) => handlePointerDown(handle, e)}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerUp}
                  onKeyDown={(e) => handleKeyAdjust(handle, e)}
                  style={{ cursor }}
                  className={`absolute flex size-9 items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring ${className}`}
                >
                  <span className="size-4 rounded-full border-2 border-primary bg-card shadow-xs" />
                </div>
              ))}
            </div>
          </div>
        ) : (
          <span className="text-xs text-muted-foreground">Se pregătește imaginea…</span>
        )}
      </div>

      <DialogFooter>
        <Button type="button" variant="bordered" onClick={handleCancel} disabled={isApplying}>
          {cancelLabel}
        </Button>
        <Button
          type="button"
          data-testid="evacuation-crop-confirm"
          onClick={() => void handleConfirm()}
          disabled={isApplying || !readyPreviewUrl}
        >
          {isApplying ? 'Se decupează…' : confirmLabel}
        </Button>
      </DialogFooter>
    </div>
  );
}

interface TraceCropDialogProps {
  open: boolean;
  sessionId: number;
  sourceDataUrl: string | null;
  initialCrop?: TraceCropRect;
  initialRotation?: TraceRotation;
  onOpenChange: (open: boolean) => void;
  onConfirm: (result: TraceCropResult) => void;
}

export function TraceCropDialog({
  open,
  sessionId,
  sourceDataUrl,
  initialCrop,
  initialRotation,
  onOpenChange,
  onConfirm,
}: TraceCropDialogProps) {
  return (
    <Dialog open={open && Boolean(sourceDataUrl)} onOpenChange={onOpenChange}>
      <DialogContent data-testid="evacuation-trace-crop-dialog" className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Decupează releveul</DialogTitle>
          <DialogDescription>
            Selectează doar zona cu schița spațiului pentru a o mări clar peste grila de desen.
          </DialogDescription>
        </DialogHeader>
        <DialogBody>
          {sourceDataUrl && (
            <TraceCropWorkspace
              key={sessionId}
              sourceDataUrl={sourceDataUrl}
              initialCrop={initialCrop}
              initialRotation={initialRotation}
              cancelLabel="Renunță"
              confirmLabel="Aplică pe schiță"
              onCancel={() => onOpenChange(false)}
              onConfirm={(result) => {
                onConfirm(result);
                onOpenChange(false);
              }}
            />
          )}
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
