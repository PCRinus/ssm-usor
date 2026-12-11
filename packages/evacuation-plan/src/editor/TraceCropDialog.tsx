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
import { Maximize2, RotateCcw, RotateCw } from 'lucide-react';
import { type PointerEvent as ReactPointerEvent, useEffect, useRef, useState } from 'react';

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

const CORNER_HANDLES: { handle: Exclude<CropHandle, 'move'>; cursor: string; className: string }[] =
  [
    {
      handle: 'nw',
      cursor: 'nwse-resize',
      className: '-top-2 -left-2',
    },
    {
      handle: 'ne',
      cursor: 'nesw-resize',
      className: '-top-2 -right-2',
    },
    {
      handle: 'sw',
      cursor: 'nesw-resize',
      className: '-bottom-2 -left-2',
    },
    {
      handle: 'se',
      cursor: 'nwse-resize',
      className: '-right-2 -bottom-2',
    },
  ];

const EDGE_HANDLES: { handle: Exclude<CropHandle, 'move'>; cursor: string; className: string }[] = [
  {
    handle: 'n',
    cursor: 'ns-resize',
    className: '-top-1.5 left-1/2 h-3 w-8 -translate-x-1/2',
  },
  {
    handle: 's',
    cursor: 'ns-resize',
    className: '-bottom-1.5 left-1/2 h-3 w-8 -translate-x-1/2',
  },
  {
    handle: 'w',
    cursor: 'ew-resize',
    className: 'top-1/2 -left-1.5 h-8 w-3 -translate-y-1/2',
  },
  {
    handle: 'e',
    cursor: 'ew-resize',
    className: 'top-1/2 -right-1.5 h-8 w-3 -translate-y-1/2',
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
  const [previewUrl, setPreviewUrl] = useState<string>(sourceDataUrl);
  const [isApplying, setIsApplying] = useState(false);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    handle: CropHandle;
    startClientX: number;
    startClientY: number;
    startCrop: TraceCropRect;
  } | null>(null);

  useEffect(() => {
    let active = true;
    void renderRotatedPreviewDataUrl(sourceDataUrl, rotation).then((url) => {
      if (active) setPreviewUrl(url);
    });
    return () => {
      active = false;
    };
  }, [sourceDataUrl, rotation]);

  const handlePointerDown = (
    handle: CropHandle,
    e: ReactPointerEvent<HTMLDivElement | HTMLButtonElement>
  ) => {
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

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement | HTMLButtonElement>) => {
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

  const handleRotate = (direction: 'cw' | 'ccw') => {
    setRotation((prev) => stepTraceRotation(prev, direction));
    setCrop((prev) => rotateTraceCrop(prev, direction));
  };

  const handleConfirm = async () => {
    setIsApplying(true);
    try {
      const croppedUrl = await cropTraceImageDataUrl(sourceDataUrl, crop, rotation);
      onConfirm({
        dataUrl: croppedUrl,
        sourceDataUrl,
        crop,
        rotation,
      });
    } finally {
      setIsApplying(false);
    }
  };

  return (
    <div data-testid="evacuation-trace-crop-workspace" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          Trage colțurile sau marginile cadrului albastru ca să păstrezi doar schița spațiului, fără
          tabelele și ștampilele documentului.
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

      <div className="flex justify-center overflow-hidden rounded-lg border border-border bg-secondary/70 p-3">
        <div
          ref={stageRef}
          data-testid="evacuation-crop-stage"
          className="relative inline-block max-w-full touch-none select-none"
        >
          <img
            src={previewUrl}
            alt="Previzualizare releveu pentru decupare"
            draggable={false}
            className="block max-h-[48vh] max-w-full rounded-sm bg-card object-contain"
          />

          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 bg-slate-950/50"
            style={{ height: `${crop.y * 100}%` }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 bg-slate-950/50"
            style={{ height: `${(1 - crop.y - crop.h) * 100}%` }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute left-0 bg-slate-950/50"
            style={{
              top: `${crop.y * 100}%`,
              height: `${crop.h * 100}%`,
              width: `${crop.x * 100}%`,
            }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute right-0 bg-slate-950/50"
            style={{
              top: `${crop.y * 100}%`,
              height: `${crop.h * 100}%`,
              width: `${(1 - crop.x - crop.w) * 100}%`,
            }}
          />

          <div
            data-testid="evacuation-crop-box"
            onPointerDown={(e) => handlePointerDown('move', e)}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className="absolute cursor-move border-2 border-sky-600 shadow-sm"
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
              <span className="border-r border-b border-sky-500/35" />
              <span className="border-r border-b border-sky-500/35" />
              <span className="border-b border-sky-500/35" />
              <span className="border-r border-b border-sky-500/35" />
              <span className="border-r border-b border-sky-500/35" />
              <span className="border-b border-sky-500/35" />
              <span className="border-r border-sky-500/35" />
              <span className="border-r border-sky-500/35" />
              <span />
            </div>

            {EDGE_HANDLES.map(({ handle, cursor, className }) => (
              <div
                key={handle}
                data-crop-handle={handle}
                onPointerDown={(e) => handlePointerDown(handle, e)}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                style={{ cursor }}
                className={`absolute flex items-center justify-center ${className}`}
              >
                <span
                  className={
                    handle === 'n' || handle === 's'
                      ? 'h-1.5 w-6 rounded-full border border-sky-700 bg-white shadow-xs'
                      : 'h-6 w-1.5 rounded-full border border-sky-700 bg-white shadow-xs'
                  }
                />
              </div>
            ))}

            {CORNER_HANDLES.map(({ handle, cursor, className }) => (
              <div
                key={handle}
                data-crop-handle={handle}
                onPointerDown={(e) => handlePointerDown(handle, e)}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                style={{ cursor }}
                className={`absolute size-4 rounded-full border-2 border-sky-700 bg-white shadow-xs ${className}`}
              />
            ))}
          </div>
        </div>
      </div>

      <DialogFooter>
        <Button type="button" variant="bordered" onClick={onCancel} disabled={isApplying}>
          {cancelLabel}
        </Button>
        <Button
          type="button"
          data-testid="evacuation-crop-confirm"
          onClick={() => void handleConfirm()}
          disabled={isApplying}
        >
          {isApplying ? 'Se decupează…' : confirmLabel}
        </Button>
      </DialogFooter>
    </div>
  );
}

interface TraceCropDialogProps {
  open: boolean;
  sourceDataUrl: string | null;
  initialCrop?: TraceCropRect;
  initialRotation?: TraceRotation;
  onOpenChange: (open: boolean) => void;
  onConfirm: (result: TraceCropResult) => void;
}

export function TraceCropDialog({
  open,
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
              key={`${sourceDataUrl.slice(0, 48)}:${initialRotation ?? 0}`}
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
