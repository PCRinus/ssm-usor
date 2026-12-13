import { Button } from '@ssm-usor/ui/components/button';
import { Checkbox } from '@ssm-usor/ui/components/checkbox';
import { Input } from '@ssm-usor/ui/components/input';
import { Label } from '@ssm-usor/ui/components/label';
import { NativeSelect, NativeSelectOption } from '@ssm-usor/ui/components/native-select';
import { FlipHorizontal2, FlipVertical2, RotateCw, Trash2 } from 'lucide-react';

import { resolveStairLayout } from '../floor-plan';
import {
  ANGLE_SNAP_STEP,
  convertRoomToPolygon,
  createRoomShapePreset,
  facingDirectionLabel,
  flipPolygonRoom,
  getWallMetrics,
  isPolygonCapableRoomKind,
  isPolygonRoom,
  normalizeAngleDeg,
  OPENING_MAX_WIDTH,
  OPENING_MIN_WIDTH,
  type PolygonFlipAxis,
  posterRotationForFacing,
  type RoomShapePreset,
  rotatePolygonRoom,
  setWallAngleAndLength,
  snapToGrid,
  WALL_MIN_LENGTH,
} from '../geometry';
import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  type EvacuationDirection,
  evacuationDirections,
  type EvacuationLabelSize,
  type EvacuationOpeningKind,
  type EvacuationPlanScene,
  type EvacuationRoomKind,
  type EvacuationStairLayout,
} from '../schema';
import { OPENING_STYLES, ROOM_STYLES, SYMBOL_BY_KIND } from '../symbols';
import { NumericDraftInput } from './NumericDraftInput';
import type { PlanHistoryMode, SelectionRef } from './types';

const fieldLabelClass = 'text-xs font-medium text-section-tab-foreground';

function RotationControl({
  id,
  label = 'Rotație (°)',
  value,
  onChange,
}: {
  id: string;
  label?: string;
  value: number;
  onChange: (nextDeg: number) => void;
}) {
  const normalized = Math.round(normalizeAngleDeg(value)) % 360;
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className={fieldLabelClass}>
        {label}
      </Label>
      <div className="grid grid-cols-4 gap-1.5">
        <NumericDraftInput
          key={`${id}-${normalized}`}
          id={id}
          value={normalized}
          min={0}
          max={359}
          step={1}
          onCommit={(next) => {
            if (next == null) return;
            onChange(normalizeAngleDeg(next));
          }}
        />
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={() => onChange(normalizeAngleDeg(normalized - ANGLE_SNAP_STEP))}
        >
          -{ANGLE_SNAP_STEP}°
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={() => onChange(normalizeAngleDeg(normalized + ANGLE_SNAP_STEP))}
        >
          +{ANGLE_SNAP_STEP}°
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={() => onChange(normalizeAngleDeg(normalized + 90))}
        >
          <RotateCw className="size-3.5" aria-hidden="true" />
          90°
        </Button>
      </div>
    </div>
  );
}

interface InspectorElementPanelProps {
  plan: EvacuationPlanScene;
  selected: SelectionRef;
  onDeleteSelected: () => void;
  onUpdatePlan: (
    updater: (draft: EvacuationPlanScene) => void,
    recordHistory?: PlanHistoryMode
  ) => void;
}

export function InspectorElementPanel({
  plan,
  selected,
  onDeleteSelected,
  onUpdatePlan,
}: InspectorElementPanelProps) {
  switch (selected.type) {
    case 'room': {
      const room = plan.rooms.find((r) => r.id === selected.id);
      if (!room) return null;
      const canUsePolygon = isPolygonCapableRoomKind(room.kind);
      const isPoly = isPolygonRoom(room);
      const applyShapePreset = (preset: RoomShapePreset) => {
        onUpdatePlan((d) => {
          const target = d.rooms.find((x) => x.id === room.id);
          if (!target) return;
          const next = createRoomShapePreset(target, preset);
          target.x = next.x;
          target.y = next.y;
          target.w = next.w;
          target.h = next.h;
          target.rotation = next.rotation;
          target.points = next.points;
        }, true);
      };
      const applyPolygonRotation = (deltaDeg: number) => {
        onUpdatePlan((d) => {
          const target = d.rooms.find((x) => x.id === room.id);
          if (!target?.points) return;
          const rotated = rotatePolygonRoom(target.points, deltaDeg);
          target.x = rotated.x;
          target.y = rotated.y;
          target.w = rotated.w;
          target.h = rotated.h;
          target.points = rotated.points;
          target.rotation = undefined;
        }, true);
      };
      const applyPolygonFlip = (axis: PolygonFlipAxis) => {
        onUpdatePlan((d) => {
          const target = d.rooms.find((x) => x.id === room.id);
          if (!target?.points) return;
          const flipped = flipPolygonRoom(target.points, axis);
          target.x = flipped.x;
          target.y = flipped.y;
          target.w = flipped.w;
          target.h = flipped.h;
          target.points = flipped.points;
          target.rotation = undefined;
        }, true);
      };
      return (
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="evp-room-label" className={fieldLabelClass}>
              Denumire încăpere
            </Label>
            <Input
              id="evp-room-label"
              type="text"
              className="h-9"
              value={room.label}
              onChange={(e) =>
                onUpdatePlan((d) => {
                  const target = d.rooms.find((x) => x.id === room.id);
                  if (target) target.label = e.target.value;
                }, `room:${room.id}:label`)
              }
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="evp-room-kind" className={fieldLabelClass}>
              Tip spațiu
            </Label>
            <NativeSelect
              id="evp-room-kind"
              size="sm"
              className="h-9"
              value={room.kind}
              onChange={(e) => {
                const nextKind = e.target.value as EvacuationRoomKind;
                onUpdatePlan((d) => {
                  const target = d.rooms.find((x) => x.id === room.id);
                  if (!target) return;
                  target.kind = nextKind;
                  if (!isPolygonCapableRoomKind(nextKind)) {
                    target.points = undefined;
                  }
                  if (
                    nextKind !== 'stairs' &&
                    nextKind !== 'exterior_stairs' &&
                    nextKind !== 'spiral_stairs'
                  ) {
                    target.stairLayout = undefined;
                    target.stairFlip = undefined;
                  } else if (nextKind === 'spiral_stairs') {
                    target.stairLayout = undefined;
                  }
                }, true);
              }}
            >
              {Object.values(ROOM_STYLES).map((st) => (
                <NativeSelectOption key={st.kind} value={st.kind}>
                  {st.labelRo}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
          {!isPoly ? (
            <>
              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1.5">
                  <Label htmlFor="evp-room-w" className={fieldLabelClass}>
                    Lățime (px)
                  </Label>
                  <NumericDraftInput
                    key={`${room.id}-w`}
                    id="evp-room-w"
                    value={room.w}
                    min={60}
                    max={CANVAS_WIDTH - 40}
                    step={20}
                    snap={snapToGrid}
                    onCommit={(next) => {
                      if (next == null) return;
                      onUpdatePlan((d) => {
                        const target = d.rooms.find((x) => x.id === room.id);
                        if (target) target.w = next;
                      }, true);
                    }}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="evp-room-h" className={fieldLabelClass}>
                    Înălțime (px)
                  </Label>
                  <NumericDraftInput
                    key={`${room.id}-h`}
                    id="evp-room-h"
                    value={room.h}
                    min={60}
                    max={CANVAS_HEIGHT - 40}
                    step={20}
                    snap={snapToGrid}
                    onCommit={(next) => {
                      if (next == null) return;
                      onUpdatePlan((d) => {
                        const target = d.rooms.find((x) => x.id === room.id);
                        if (target) target.h = next;
                      }, true);
                    }}
                  />
                </div>
              </div>
              <RotationControl
                id="evp-room-rotation"
                value={room.rotation ?? 0}
                onChange={(nextDeg) =>
                  onUpdatePlan((d) => {
                    const target = d.rooms.find((x) => x.id === room.id);
                    if (target) target.rotation = nextDeg === 0 ? undefined : nextDeg;
                  }, true)
                }
              />
            </>
          ) : (
            <div className="space-y-2 rounded-lg border border-border bg-muted/40 p-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-foreground">Formă personalizată</span>
                <span className="text-muted-foreground tabular-nums">
                  {room.points?.length ?? 0} colțuri
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => applyPolygonRotation(-ANGLE_SNAP_STEP)}
                >
                  -{ANGLE_SNAP_STEP}°
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => applyPolygonRotation(ANGLE_SNAP_STEP)}
                >
                  +{ANGLE_SNAP_STEP}°
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => applyPolygonRotation(90)}
                >
                  <RotateCw className="size-3.5" aria-hidden="true" />
                  90°
                </Button>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  data-testid="evp-room-flip-h"
                  aria-label="Oglindește orizontal"
                  title="Oglindește orizontal"
                  onClick={() => applyPolygonFlip('horizontal')}
                >
                  <FlipVertical2 className="size-3.5" aria-hidden="true" />
                  Oglindă H
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  data-testid="evp-room-flip-v"
                  aria-label="Oglindește vertical"
                  title="Oglindește vertical"
                  onClick={() => applyPolygonFlip('vertical')}
                >
                  <FlipHorizontal2 className="size-3.5" aria-hidden="true" />
                  Oglindă V
                </Button>
              </div>
              <p className="text-[11px] leading-snug text-muted-foreground">
                Trage colțurile pe schiță, apasă + pe o latură pentru un colț nou sau dublu-click pe
                un colț pentru ștergere.
              </p>
            </div>
          )}
          {canUsePolygon && (
            <div className="space-y-1.5">
              <span className={fieldLabelClass}>Formă încăpere</span>
              {!isPoly ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="w-full"
                  onClick={() =>
                    onUpdatePlan((d) => {
                      const target = d.rooms.find((x) => x.id === room.id);
                      if (!target) return;
                      const poly = convertRoomToPolygon(target);
                      target.x = poly.x;
                      target.y = poly.y;
                      target.w = poly.w;
                      target.h = poly.h;
                      target.rotation = undefined;
                      target.points = poly.points;
                    }, true)
                  }
                >
                  Editează colțuri
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="w-full"
                  onClick={() => applyShapePreset('rect')}
                >
                  Revino la dreptunghi
                </Button>
              )}
              <div className="grid grid-cols-3 gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => applyShapePreset('trapezoid')}
                >
                  Trapez
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => applyShapePreset('l_shape')}
                >
                  Formă L
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => applyShapePreset('chamfer')}
                >
                  Colț teșit
                </Button>
              </div>
            </div>
          )}
          {(room.kind === 'stairs' ||
            room.kind === 'exterior_stairs' ||
            room.kind === 'spiral_stairs') &&
            (() => {
              const currentLayout: EvacuationStairLayout = resolveStairLayout(room);
              const setLayout = (nextLayout: EvacuationStairLayout) =>
                onUpdatePlan((d) => {
                  const target = d.rooms.find((x) => x.id === room.id);
                  if (target) target.stairLayout = nextLayout;
                }, true);
              return (
                <div className="space-y-2 rounded-lg border border-border bg-muted/40 p-2.5">
                  <span className={fieldLabelClass}>Configurație scară</span>
                  {room.kind !== 'spiral_stairs' && (
                    <div className="grid grid-cols-2 gap-1.5">
                      <Button
                        type="button"
                        variant={currentLayout === 'u_turn' ? 'default' : 'secondary'}
                        size="sm"
                        data-testid="evp-stair-layout-u"
                        onClick={() => setLayout('u_turn')}
                      >
                        2 rampe (U)
                      </Button>
                      <Button
                        type="button"
                        variant={currentLayout === 'single' ? 'default' : 'secondary'}
                        size="sm"
                        data-testid="evp-stair-layout-single"
                        onClick={() => setLayout('single')}
                      >
                        1 rampă
                      </Button>
                    </div>
                  )}
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    className="w-full"
                    data-testid="evp-stair-flip"
                    onClick={() =>
                      onUpdatePlan((d) => {
                        const target = d.rooms.find((x) => x.id === room.id);
                        if (target) target.stairFlip = !target.stairFlip;
                      }, true)
                    }
                  >
                    <FlipVertical2 className="size-3.5" aria-hidden="true" />
                    Oglindește sensul scării
                  </Button>
                </div>
              );
            })()}
          <Button
            type="button"
            variant="destructive-soft"
            size="sm"
            className="w-full"
            onClick={onDeleteSelected}
          >
            <Trash2 className="size-3.5" aria-hidden="true" />
            Șterge încăperea
          </Button>
        </div>
      );
    }

    case 'wall': {
      const wall = plan.walls.find((w) => w.id === selected.id);
      if (!wall) return null;
      const metrics = getWallMetrics(wall);
      const applyWallGeometry = (nextAngle: number, nextLength: number) => {
        onUpdatePlan((d) => {
          const target = d.walls.find((x) => x.id === wall.id);
          if (!target) return;
          const updated = setWallAngleAndLength(target, nextAngle, nextLength);
          target.x1 = updated.x1;
          target.y1 = updated.y1;
          target.x2 = updated.x2;
          target.y2 = updated.y2;
        }, true);
      };
      return (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1.5">
              <Label htmlFor="evp-wall-length" className={fieldLabelClass}>
                Lungime (px)
              </Label>
              <NumericDraftInput
                key={`${wall.id}-len-${metrics.length}`}
                id="evp-wall-length"
                value={metrics.length}
                min={WALL_MIN_LENGTH}
                max={CANVAS_WIDTH - 40}
                step={10}
                onCommit={(next) => {
                  if (next == null) return;
                  applyWallGeometry(metrics.angleDeg, next);
                }}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="evp-wall-angle" className={fieldLabelClass}>
                Unghi (°)
              </Label>
              <NumericDraftInput
                key={`${wall.id}-angle-${metrics.angleDeg}`}
                id="evp-wall-angle"
                value={Math.round(metrics.angleDeg)}
                min={0}
                max={359}
                step={1}
                onCommit={(next) => {
                  if (next == null) return;
                  applyWallGeometry(next, metrics.length);
                }}
              />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => applyWallGeometry(metrics.angleDeg - ANGLE_SNAP_STEP, metrics.length)}
            >
              -{ANGLE_SNAP_STEP}°
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => applyWallGeometry(metrics.angleDeg + ANGLE_SNAP_STEP, metrics.length)}
            >
              +{ANGLE_SNAP_STEP}°
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => applyWallGeometry(metrics.angleDeg + 90, metrics.length)}
            >
              <RotateCw className="size-3.5" aria-hidden="true" />
              90°
            </Button>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="evp-wall-thickness" className={fieldLabelClass}>
              Grosime perete (px)
            </Label>
            <NumericDraftInput
              key={`${wall.id}-thickness`}
              id="evp-wall-thickness"
              value={wall.thickness ?? 4}
              min={2}
              max={14}
              step={1}
              onCommit={(next) => {
                if (next == null) return;
                onUpdatePlan((d) => {
                  const target = d.walls.find((x) => x.id === wall.id);
                  if (target) target.thickness = next;
                }, true);
              }}
            />
          </div>
          <Button
            type="button"
            variant="destructive-soft"
            size="sm"
            className="w-full"
            onClick={onDeleteSelected}
          >
            <Trash2 className="size-3.5" aria-hidden="true" />
            Șterge peretele
          </Button>
        </div>
      );
    }

    case 'pillar': {
      const pillar = plan.pillars.find((p) => p.id === selected.id);
      if (!pillar) return null;
      const isRound = pillar.shape === 'round';
      return (
        <div className="space-y-3">
          <div className="space-y-1.5">
            <span className={fieldLabelClass}>Formă stâlp</span>
            <div className="grid grid-cols-2 gap-1.5">
              <Button
                type="button"
                variant={!isRound ? 'default' : 'outline'}
                size="sm"
                aria-pressed={!isRound}
                data-testid="evp-pillar-shape-rect"
                onClick={() => {
                  if (!isRound) return;
                  onUpdatePlan((d) => {
                    const target = d.pillars.find((x) => x.id === pillar.id);
                    if (target) target.shape = undefined;
                  }, true);
                }}
              >
                Pătrat
              </Button>
              <Button
                type="button"
                variant={isRound ? 'default' : 'outline'}
                size="sm"
                aria-pressed={isRound}
                data-testid="evp-pillar-shape-round"
                onClick={() => {
                  if (isRound) return;
                  onUpdatePlan((d) => {
                    const target = d.pillars.find((x) => x.id === pillar.id);
                    if (!target) return;
                    target.shape = 'round';
                    target.rotation = undefined;
                    if (target.w !== target.h) {
                      const size = Math.min(
                        Math.max(target.w, target.h),
                        CANVAS_WIDTH - 40,
                        CANVAS_HEIGHT - 40
                      );
                      target.w = size;
                      target.h = size;
                      target.x = Math.min(target.x, CANVAS_WIDTH - 20 - size);
                      target.y = Math.min(target.y, CANVAS_HEIGHT - 20 - size);
                    }
                  }, true);
                }}
              >
                Rotund
              </Button>
            </div>
          </div>
          {isRound ? (
            <div className="space-y-1.5">
              <Label htmlFor="evp-pillar-d" className={fieldLabelClass}>
                Diametru (px)
              </Label>
              <NumericDraftInput
                key={`${pillar.id}-d`}
                id="evp-pillar-d"
                value={Math.min(pillar.w, pillar.h)}
                min={20}
                max={Math.min(CANVAS_WIDTH, CANVAS_HEIGHT) - 40}
                step={10}
                snap={(v) => Math.round(v / 10) * 10}
                onCommit={(next) => {
                  if (next == null) return;
                  onUpdatePlan((d) => {
                    const target = d.pillars.find((x) => x.id === pillar.id);
                    if (target) {
                      target.w = next;
                      target.h = next;
                    }
                  }, true);
                }}
              />
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1.5">
                  <Label htmlFor="evp-pillar-w" className={fieldLabelClass}>
                    Lățime (px)
                  </Label>
                  <NumericDraftInput
                    key={`${pillar.id}-w`}
                    id="evp-pillar-w"
                    value={pillar.w}
                    min={20}
                    max={CANVAS_WIDTH - 40}
                    step={20}
                    snap={snapToGrid}
                    onCommit={(next) => {
                      if (next == null) return;
                      onUpdatePlan((d) => {
                        const target = d.pillars.find((x) => x.id === pillar.id);
                        if (target) target.w = next;
                      }, true);
                    }}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="evp-pillar-h" className={fieldLabelClass}>
                    Înălțime (px)
                  </Label>
                  <NumericDraftInput
                    key={`${pillar.id}-h`}
                    id="evp-pillar-h"
                    value={pillar.h}
                    min={20}
                    max={CANVAS_HEIGHT - 40}
                    step={20}
                    snap={snapToGrid}
                    onCommit={(next) => {
                      if (next == null) return;
                      onUpdatePlan((d) => {
                        const target = d.pillars.find((x) => x.id === pillar.id);
                        if (target) target.h = next;
                      }, true);
                    }}
                  />
                </div>
              </div>
              <RotationControl
                id="evp-pillar-rotation"
                value={pillar.rotation ?? 0}
                onChange={(nextDeg) =>
                  onUpdatePlan((d) => {
                    const target = d.pillars.find((x) => x.id === pillar.id);
                    if (target) target.rotation = nextDeg === 0 ? undefined : nextDeg;
                  }, true)
                }
              />
            </>
          )}
          <Button
            type="button"
            variant="destructive-soft"
            size="sm"
            className="w-full"
            onClick={onDeleteSelected}
          >
            <Trash2 className="size-3.5" aria-hidden="true" />
            Șterge stâlpul
          </Button>
        </div>
      );
    }

    case 'ramp': {
      const ramp = plan.ramps.find((r) => r.id === selected.id);
      if (!ramp) return null;
      return (
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="evp-ramp-label" className={fieldLabelClass}>
              Etichetă
            </Label>
            <Input
              id="evp-ramp-label"
              type="text"
              className="h-9"
              value={ramp.label ?? ''}
              placeholder="Ex: Rampă acces"
              onChange={(e) =>
                onUpdatePlan((d) => {
                  const target = d.ramps.find((x) => x.id === ramp.id);
                  if (target) target.label = e.target.value;
                }, `ramp:${ramp.id}:label`)
              }
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="evp-ramp-dir" className={fieldLabelClass}>
              Direcție coborâre / urcare
            </Label>
            <NativeSelect
              id="evp-ramp-dir"
              size="sm"
              className="h-9"
              value={ramp.direction}
              onChange={(e) =>
                onUpdatePlan((d) => {
                  const target = d.ramps.find((x) => x.id === ramp.id);
                  if (target) target.direction = Number(e.target.value) as EvacuationDirection;
                }, true)
              }
            >
              <NativeSelectOption value={0}>Sus (0°)</NativeSelectOption>
              <NativeSelectOption value={90}>Dreapta (90°)</NativeSelectOption>
              <NativeSelectOption value={180}>Jos (180°)</NativeSelectOption>
              <NativeSelectOption value={270}>Stânga (270°)</NativeSelectOption>
            </NativeSelect>
          </div>
          <RotationControl
            id="evp-ramp-rotation"
            value={ramp.rotation ?? 0}
            onChange={(nextDeg) =>
              onUpdatePlan((d) => {
                const target = d.ramps.find((x) => x.id === ramp.id);
                if (target) target.rotation = nextDeg === 0 ? undefined : nextDeg;
              }, true)
            }
          />
          <Button
            type="button"
            variant="destructive-soft"
            size="sm"
            className="w-full"
            onClick={onDeleteSelected}
          >
            <Trash2 className="size-3.5" aria-hidden="true" />
            Șterge rampa
          </Button>
        </div>
      );
    }

    case 'label': {
      const lbl = plan.labels.find((l) => l.id === selected.id);
      if (!lbl) return null;
      return (
        <div className="space-y-3">
          {lbl.kind === 'north_arrow' ? (
            <RotationControl
              id="evp-north-rot"
              label="Orientare Nord (°)"
              value={lbl.rotation ?? 0}
              onChange={(nextDeg) =>
                onUpdatePlan((d) => {
                  const target = d.labels.find((x) => x.id === lbl.id);
                  if (target) target.rotation = nextDeg;
                }, true)
              }
            />
          ) : (
            <>
              <div className="space-y-1.5">
                <Label htmlFor="evp-lbl-text" className={fieldLabelClass}>
                  Text etichetă
                </Label>
                <Input
                  id="evp-lbl-text"
                  type="text"
                  className="h-9"
                  value={lbl.text}
                  onChange={(e) =>
                    onUpdatePlan((d) => {
                      const target = d.labels.find((x) => x.id === lbl.id);
                      if (target) target.text = e.target.value;
                    }, `label:${lbl.id}:text`)
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="evp-lbl-size" className={fieldLabelClass}>
                  Dimensiune text
                </Label>
                <NativeSelect
                  id="evp-lbl-size"
                  size="sm"
                  className="h-9"
                  value={lbl.size ?? 'md'}
                  onChange={(e) =>
                    onUpdatePlan((d) => {
                      const target = d.labels.find((x) => x.id === lbl.id);
                      if (target) target.size = e.target.value as EvacuationLabelSize;
                    }, true)
                  }
                >
                  <NativeSelectOption value="sm">Mic</NativeSelectOption>
                  <NativeSelectOption value="md">Mediu</NativeSelectOption>
                  <NativeSelectOption value="lg">Mare</NativeSelectOption>
                </NativeSelect>
              </div>
              <RotationControl
                id="evp-lbl-rotation"
                value={lbl.rotation ?? 0}
                onChange={(nextDeg) =>
                  onUpdatePlan((d) => {
                    const target = d.labels.find((x) => x.id === lbl.id);
                    if (target) target.rotation = nextDeg === 0 ? undefined : nextDeg;
                  }, true)
                }
              />
            </>
          )}
          <Button
            type="button"
            variant="destructive-soft"
            size="sm"
            className="w-full"
            onClick={onDeleteSelected}
          >
            <Trash2 className="size-3.5" aria-hidden="true" />
            Șterge eticheta
          </Button>
        </div>
      );
    }

    case 'opening': {
      const op = plan.openings.find((o) => o.id === selected.id);
      if (!op) return null;
      return (
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="evp-opening-kind" className={fieldLabelClass}>
              Tip deschidere
            </Label>
            <NativeSelect
              id="evp-opening-kind"
              size="sm"
              className="h-9"
              value={op.kind}
              onChange={(e) =>
                onUpdatePlan((d) => {
                  const target = d.openings.find((x) => x.id === op.id);
                  if (!target) return;
                  const nextKind = e.target.value as EvacuationOpeningKind;
                  target.kind = nextKind;
                  if (nextKind === 'window') target.isExit = false;
                  target.width = OPENING_STYLES[nextKind].defaultWidth;
                }, true)
              }
            >
              {Object.values(OPENING_STYLES).map((st) => (
                <NativeSelectOption key={st.kind} value={st.kind}>
                  {st.labelRo}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1.5">
              <Label htmlFor="evp-opening-width" className={fieldLabelClass}>
                Lățime (px)
              </Label>
              <NumericDraftInput
                key={`${op.id}-width`}
                id="evp-opening-width"
                value={op.width}
                min={OPENING_MIN_WIDTH}
                max={OPENING_MAX_WIDTH}
                step={4}
                onCommit={(next) => {
                  if (next == null) return;
                  onUpdatePlan((d) => {
                    const target = d.openings.find((x) => x.id === op.id);
                    if (target) target.width = next;
                  }, true);
                }}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="evp-opening-angle" className={fieldLabelClass}>
                Unghi (°)
              </Label>
              <NumericDraftInput
                key={`${op.id}-angle-${op.angle}`}
                id="evp-opening-angle"
                value={Math.round(normalizeAngleDeg(op.angle))}
                min={0}
                max={359}
                step={1}
                onCommit={(next) => {
                  if (next == null) return;
                  onUpdatePlan((d) => {
                    const target = d.openings.find((x) => x.id === op.id);
                    if (target) target.angle = normalizeAngleDeg(next);
                  }, true);
                }}
              />
            </div>
          </div>
          {op.kind !== 'window' && (
            <Label htmlFor="evp-opening-exit" className="cursor-pointer text-xs font-normal">
              <Checkbox
                id="evp-opening-exit"
                checked={op.isExit}
                onCheckedChange={(checked) =>
                  onUpdatePlan((d) => {
                    const target = d.openings.find((x) => x.id === op.id);
                    if (target) target.isExit = checked === true;
                  }, true)
                }
              />
              <span>
                Marchează ca <strong>Ieșire de urgență (verde)</strong>
              </span>
            </Label>
          )}
          <div className="grid grid-cols-3 gap-1.5">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() =>
                onUpdatePlan((d) => {
                  const target = d.openings.find((x) => x.id === op.id);
                  if (target) target.angle = normalizeAngleDeg(target.angle - ANGLE_SNAP_STEP);
                }, true)
              }
            >
              -{ANGLE_SNAP_STEP}°
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() =>
                onUpdatePlan((d) => {
                  const target = d.openings.find((x) => x.id === op.id);
                  if (target) target.angle = normalizeAngleDeg(target.angle + ANGLE_SNAP_STEP);
                }, true)
              }
            >
              +{ANGLE_SNAP_STEP}°
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() =>
                onUpdatePlan((d) => {
                  const target = d.openings.find((x) => x.id === op.id);
                  if (target) target.angle = normalizeAngleDeg(target.angle + 90);
                }, true)
              }
            >
              <RotateCw className="size-3.5" aria-hidden="true" />
              90°
            </Button>
          </div>
          {(op.kind === 'single' || op.kind === 'double' || op.kind === 'fire_rated') && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="w-full"
              onClick={() =>
                onUpdatePlan((d) => {
                  const target = d.openings.find((x) => x.id === op.id);
                  if (target) target.flipSwing = !target.flipSwing;
                }, true)
              }
            >
              Sens deschidere
            </Button>
          )}
          <Button
            type="button"
            variant="destructive-soft"
            size="sm"
            className="w-full"
            onClick={onDeleteSelected}
          >
            <Trash2 className="size-3.5" aria-hidden="true" />
            Șterge deschiderea
          </Button>
        </div>
      );
    }

    case 'route': {
      const rt = plan.routes.find((r) => r.id === selected.id);
      if (!rt) return null;
      return (
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="evp-route-kind" className={fieldLabelClass}>
              Tip traseu
            </Label>
            <NativeSelect
              id="evp-route-kind"
              size="sm"
              className="h-9"
              value={rt.kind}
              onChange={(e) =>
                onUpdatePlan((d) => {
                  const target = d.routes.find((x) => x.id === rt.id);
                  if (target) target.kind = e.target.value as 'primary' | 'secondary';
                }, true)
              }
            >
              <NativeSelectOption value="primary">
                Principal (linie verde continuă)
              </NativeSelectOption>
              <NativeSelectOption value="secondary">
                Secundar / alternativ (linie punctată)
              </NativeSelectOption>
            </NativeSelect>
          </div>
          <p className="text-[11px] leading-snug text-muted-foreground">
            Trage punctele pe schiță (Alt pentru poziție liberă), apasă + pe un segment pentru un
            punct nou sau dublu-click pe un punct pentru ștergere.
          </p>
          <Button
            type="button"
            variant="destructive-soft"
            size="sm"
            className="w-full"
            onClick={onDeleteSelected}
          >
            <Trash2 className="size-3.5" aria-hidden="true" />
            Șterge traseul
          </Button>
        </div>
      );
    }

    case 'symbol': {
      const sym = plan.symbols.find((s) => s.id === selected.id);
      if (!sym) return null;
      const def = SYMBOL_BY_KIND[sym.kind];
      return (
        <div className="space-y-3">
          <div className="text-sm font-semibold text-foreground">
            {def.labelRo}
            {def.isoCode ? ` (${def.isoCode})` : ''}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="evp-sym-label" className={fieldLabelClass}>
              Etichetă scurtă (ex: P6, H1, TEG)
            </Label>
            <Input
              id="evp-sym-label"
              type="text"
              className="h-9"
              value={sym.label ?? ''}
              placeholder="Opțional"
              onChange={(e) =>
                onUpdatePlan((d) => {
                  const target = d.symbols.find((x) => x.id === sym.id);
                  if (target) target.label = e.target.value;
                }, `symbol:${sym.id}:label`)
              }
            />
          </div>
          <Button
            type="button"
            variant="destructive-soft"
            size="sm"
            className="w-full"
            onClick={onDeleteSelected}
          >
            <Trash2 className="size-3.5" aria-hidden="true" />
            Șterge simbolul
          </Button>
        </div>
      );
    }

    case 'pin': {
      const pin = plan.postingPoints.find((p) => p.id === selected.id);
      if (!pin) return null;
      return (
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="evp-pin-label" className={fieldLabelClass}>
              Nume loc de afișare
            </Label>
            <Input
              id="evp-pin-label"
              type="text"
              className="h-9"
              value={pin.label}
              onChange={(e) =>
                onUpdatePlan((d) => {
                  const target = d.postingPoints.find((x) => x.id === pin.id);
                  if (target) target.label = e.target.value;
                }, `pin:${pin.id}:label`)
              }
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="evp-pin-facing" className={fieldLabelClass}>
              Direcția privitorului (cu fața la perete)
            </Label>
            <NativeSelect
              id="evp-pin-facing"
              size="sm"
              className="h-9"
              value={pin.facing}
              onChange={(e) =>
                onUpdatePlan((d) => {
                  const target = d.postingPoints.find((x) => x.id === pin.id);
                  if (target) target.facing = Number(e.target.value) as EvacuationDirection;
                }, true)
              }
            >
              {evacuationDirections.map((deg) => (
                <NativeSelectOption key={deg} value={deg}>
                  {facingDirectionLabel(deg)}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
          <p className="text-xs leading-relaxed text-muted-foreground">
            La tipar, harta se rotește automat cu{' '}
            <strong className="text-foreground">{posterRotationForFacing(pin.facing)}°</strong> ca
            stânga și dreapta de pe foaie să corespundă clădirii (SR ISO 23601).
          </p>
          <Button
            type="button"
            variant="destructive-soft"
            size="sm"
            className="w-full"
            onClick={onDeleteSelected}
          >
            <Trash2 className="size-3.5" aria-hidden="true" />
            Șterge punctul de afișare
          </Button>
        </div>
      );
    }
  }
}
