import { AlertTriangle, Check, RotateCw, Trash2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { evaluateComplianceChecks, type SyncedFireSafetyItem } from '../checks';
import { clamp, facingDirectionLabel, posterRotationForFacing, snapToGrid } from '../geometry';
import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  type EvacuationDirection,
  evacuationDirections,
  type EvacuationLabelSize,
  type EvacuationLiftProhibitionMode,
  type EvacuationOpeningKind,
  type EvacuationPaperFormat,
  type EvacuationPlanMeta,
  type EvacuationPlanScene,
  type EvacuationPosterLayout,
  type EvacuationRoomKind,
  type EvacuationSmokingRule,
  MAX_OCCUPANCY,
} from '../schema';
import { OPENING_STYLES, ROOM_STYLES, SYMBOL_BY_KIND } from '../symbols';
import type { EditorView, PlanHistoryMode, SelectionRef } from './types';

interface NumericDraftInputProps {
  id: string;
  value: number | null;
  min: number;
  max?: number;
  step?: number;
  placeholder?: string;
  allowEmpty?: boolean;
  snap?: (v: number) => number;
  onCommit: (next: number | null) => void;
}

function NumericDraftInput({
  id,
  value,
  min,
  max,
  step,
  placeholder,
  allowEmpty = false,
  snap,
  onCommit,
}: NumericDraftInputProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const draftRef = useRef<string | null>(null);
  const skipCommitOnBlurRef = useRef(false);

  const commit = (raw: string) => {
    draftRef.current = null;
    const trimmed = raw.trim();
    if (trimmed === '') {
      if (allowEmpty && value !== null) {
        onCommit(null);
      }
      setDraft(null);
      return;
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) {
      setDraft(null);
      return;
    }
    const snapped = snap ? snap(parsed) : parsed;
    const clamped = clamp(snapped, min, max ?? Number.POSITIVE_INFINITY);
    if (clamped !== value) {
      onCommit(clamped);
    }
    setDraft(null);
  };

  const commitRef = useRef(commit);
  useEffect(() => {
    commitRef.current = commit;
  });

  useEffect(() => {
    return () => {
      if (!skipCommitOnBlurRef.current && draftRef.current !== null) {
        commitRef.current(draftRef.current);
      }
    };
  }, []);

  return (
    <input
      id={id}
      type="number"
      min={min}
      max={max}
      step={step}
      placeholder={placeholder}
      className="evp-input"
      value={draft ?? (value == null ? '' : String(value))}
      onFocus={() => {
        skipCommitOnBlurRef.current = false;
        const initialText = value == null ? '' : String(value);
        draftRef.current = initialText;
        setDraft(initialText);
      }}
      onChange={(e) => {
        draftRef.current = e.target.value;
        setDraft(e.target.value);
      }}
      onBlur={() => {
        if (skipCommitOnBlurRef.current) {
          skipCommitOnBlurRef.current = false;
          draftRef.current = null;
          setDraft(null);
          return;
        }
        if (draftRef.current !== null) commit(draftRef.current);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          e.currentTarget.blur();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          skipCommitOnBlurRef.current = true;
          draftRef.current = null;
          setDraft(null);
          e.currentTarget.blur();
        }
      }}
    />
  );
}

interface InspectorProps {
  plan: EvacuationPlanScene;
  view: EditorView;
  selected: SelectionRef | null;
  activePinId: string | null;
  inventory?: readonly SyncedFireSafetyItem[];
  onDeselect: () => void;
  onSelect: (sel: SelectionRef | null) => void;
  onFocusPin: (pinId: string) => void;
  onDeleteSelected: () => void;
  onUpdatePlan: (
    updater: (draft: EvacuationPlanScene) => void,
    recordHistory?: PlanHistoryMode
  ) => void;
}

export function Inspector({
  plan,
  view,
  selected,
  activePinId,
  inventory,
  onDeselect,
  onSelect,
  onFocusPin,
  onDeleteSelected,
  onUpdatePlan,
}: InspectorProps) {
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

  if (view === 'edit' && selected) {
    return (
      <aside className="evp-panel-right" aria-label="Proprietăți element selectat">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div className="evp-section-title" style={{ margin: 0 }}>
            Element selectat
          </div>
          <button type="button" className="evp-btn evp-btn-sm" onClick={onDeselect}>
            <X size={12} aria-hidden="true" />
            Închide
          </button>
        </div>

        {selected.type === 'room' &&
          (() => {
            const room = plan.rooms.find((r) => r.id === selected.id);
            if (!room) return null;
            return (
              <div className="evp-card-box">
                <div className="evp-field">
                  <label htmlFor="evp-room-label">Denumire încăpere</label>
                  <input
                    id="evp-room-label"
                    type="text"
                    className="evp-input"
                    value={room.label}
                    onChange={(e) =>
                      onUpdatePlan((d) => {
                        const target = d.rooms.find((x) => x.id === room.id);
                        if (target) target.label = e.target.value;
                      }, `room:${room.id}:label`)
                    }
                  />
                </div>
                <div className="evp-field">
                  <label htmlFor="evp-room-kind">Tip spațiu</label>
                  <select
                    id="evp-room-kind"
                    className="evp-select"
                    value={room.kind}
                    onChange={(e) =>
                      onUpdatePlan((d) => {
                        const target = d.rooms.find((x) => x.id === room.id);
                        if (target) target.kind = e.target.value as EvacuationRoomKind;
                      }, true)
                    }
                  >
                    {Object.values(ROOM_STYLES).map((st) => (
                      <option key={st.kind} value={st.kind}>
                        {st.labelRo}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="evp-field-row">
                  <div className="evp-field">
                    <label htmlFor="evp-room-w">Lățime (px)</label>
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
                  <div className="evp-field">
                    <label htmlFor="evp-room-h">Înălțime (px)</label>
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
                <button
                  type="button"
                  className="evp-btn evp-btn-danger"
                  style={{ width: '100%', marginTop: 4 }}
                  onClick={onDeleteSelected}
                >
                  <Trash2 size={13} aria-hidden="true" />
                  Șterge încăperea
                </button>
              </div>
            );
          })()}

        {selected.type === 'wall' &&
          (() => {
            const wall = plan.walls.find((w) => w.id === selected.id);
            if (!wall) return null;
            return (
              <div className="evp-card-box">
                <div className="evp-field">
                  <label htmlFor="evp-wall-thickness">Grosime perete (px)</label>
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
                <button
                  type="button"
                  className="evp-btn evp-btn-danger"
                  style={{ width: '100%' }}
                  onClick={onDeleteSelected}
                >
                  <Trash2 size={13} aria-hidden="true" />
                  Șterge peretele
                </button>
              </div>
            );
          })()}

        {selected.type === 'pillar' &&
          (() => {
            const pillar = plan.pillars.find((p) => p.id === selected.id);
            if (!pillar) return null;
            return (
              <div className="evp-card-box">
                <div className="evp-field-row">
                  <div className="evp-field">
                    <label htmlFor="evp-pillar-w">Lățime (px)</label>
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
                  <div className="evp-field">
                    <label htmlFor="evp-pillar-h">Înălțime (px)</label>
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
                <button
                  type="button"
                  className="evp-btn evp-btn-danger"
                  style={{ width: '100%' }}
                  onClick={onDeleteSelected}
                >
                  <Trash2 size={13} aria-hidden="true" />
                  Șterge stâlpul
                </button>
              </div>
            );
          })()}

        {selected.type === 'ramp' &&
          (() => {
            const ramp = plan.ramps.find((r) => r.id === selected.id);
            if (!ramp) return null;
            return (
              <div className="evp-card-box">
                <div className="evp-field">
                  <label htmlFor="evp-ramp-label">Etichetă</label>
                  <input
                    id="evp-ramp-label"
                    type="text"
                    className="evp-input"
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
                <div className="evp-field">
                  <label htmlFor="evp-ramp-dir">Direcție coborâre / urcare</label>
                  <select
                    id="evp-ramp-dir"
                    className="evp-select"
                    value={ramp.direction}
                    onChange={(e) =>
                      onUpdatePlan((d) => {
                        const target = d.ramps.find((x) => x.id === ramp.id);
                        if (target)
                          target.direction = Number(e.target.value) as EvacuationDirection;
                      }, true)
                    }
                  >
                    <option value={0}>Sus (0°)</option>
                    <option value={90}>Dreapta (90°)</option>
                    <option value={180}>Jos (180°)</option>
                    <option value={270}>Stânga (270°)</option>
                  </select>
                </div>
                <button
                  type="button"
                  className="evp-btn evp-btn-danger"
                  style={{ width: '100%' }}
                  onClick={onDeleteSelected}
                >
                  <Trash2 size={13} aria-hidden="true" />
                  Șterge rampa
                </button>
              </div>
            );
          })()}

        {selected.type === 'label' &&
          (() => {
            const lbl = plan.labels.find((l) => l.id === selected.id);
            if (!lbl) return null;
            return (
              <div className="evp-card-box">
                {lbl.kind === 'north_arrow' ? (
                  <div className="evp-field">
                    <label htmlFor="evp-north-rot">Orientare Nord</label>
                    <select
                      id="evp-north-rot"
                      className="evp-select"
                      value={lbl.rotation ?? 0}
                      onChange={(e) =>
                        onUpdatePlan((d) => {
                          const target = d.labels.find((x) => x.id === lbl.id);
                          if (target)
                            target.rotation = Number(e.target.value) as EvacuationDirection;
                        }, true)
                      }
                    >
                      <option value={0}>Nord sus (0°)</option>
                      <option value={90}>Nord dreapta (90°)</option>
                      <option value={180}>Nord jos (180°)</option>
                      <option value={270}>Nord stânga (270°)</option>
                    </select>
                  </div>
                ) : (
                  <>
                    <div className="evp-field">
                      <label htmlFor="evp-lbl-text">Text etichetă</label>
                      <input
                        id="evp-lbl-text"
                        type="text"
                        className="evp-input"
                        value={lbl.text}
                        onChange={(e) =>
                          onUpdatePlan((d) => {
                            const target = d.labels.find((x) => x.id === lbl.id);
                            if (target) target.text = e.target.value;
                          }, `label:${lbl.id}:text`)
                        }
                      />
                    </div>
                    <div className="evp-field">
                      <label htmlFor="evp-lbl-size">Dimensiune text</label>
                      <select
                        id="evp-lbl-size"
                        className="evp-select"
                        value={lbl.size ?? 'md'}
                        onChange={(e) =>
                          onUpdatePlan((d) => {
                            const target = d.labels.find((x) => x.id === lbl.id);
                            if (target) target.size = e.target.value as EvacuationLabelSize;
                          }, true)
                        }
                      >
                        <option value="sm">Mic</option>
                        <option value="md">Mediu</option>
                        <option value="lg">Mare</option>
                      </select>
                    </div>
                  </>
                )}
                <button
                  type="button"
                  className="evp-btn evp-btn-danger"
                  style={{ width: '100%' }}
                  onClick={onDeleteSelected}
                >
                  <Trash2 size={13} aria-hidden="true" />
                  Șterge eticheta
                </button>
              </div>
            );
          })()}

        {selected.type === 'opening' &&
          (() => {
            const op = plan.openings.find((o) => o.id === selected.id);
            if (!op) return null;
            return (
              <div className="evp-card-box">
                <div className="evp-field">
                  <label htmlFor="evp-opening-kind">Tip deschidere</label>
                  <select
                    id="evp-opening-kind"
                    className="evp-select"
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
                      <option key={st.kind} value={st.kind}>
                        {st.labelRo}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="evp-field">
                  <label htmlFor="evp-opening-width">Lățime (px)</label>
                  <NumericDraftInput
                    key={`${op.id}-width`}
                    id="evp-opening-width"
                    value={op.width}
                    min={28}
                    max={220}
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
                {op.kind !== 'window' && (
                  <div className="evp-field">
                    <label className="evp-checkbox-label">
                      <input
                        type="checkbox"
                        checked={op.isExit}
                        onChange={(e) =>
                          onUpdatePlan((d) => {
                            const target = d.openings.find((x) => x.id === op.id);
                            if (target) target.isExit = e.target.checked;
                          }, true)
                        }
                      />
                      <span>
                        Marchează ca <strong>Ieșire de urgență (verde)</strong>
                      </span>
                    </label>
                  </div>
                )}
                <div className="evp-field-row" style={{ marginBottom: 8 }}>
                  <button
                    type="button"
                    className="evp-btn"
                    onClick={() =>
                      onUpdatePlan((d) => {
                        const target = d.openings.find((x) => x.id === op.id);
                        if (target) target.orientation = target.orientation === 'h' ? 'v' : 'h';
                      }, true)
                    }
                  >
                    <RotateCw size={12} aria-hidden="true" />
                    Rotește 90°
                  </button>
                  {(op.kind === 'single' || op.kind === 'double' || op.kind === 'fire_rated') && (
                    <button
                      type="button"
                      className="evp-btn"
                      onClick={() =>
                        onUpdatePlan((d) => {
                          const target = d.openings.find((x) => x.id === op.id);
                          if (target) target.flipSwing = !target.flipSwing;
                        }, true)
                      }
                    >
                      Sens deschidere
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  className="evp-btn evp-btn-danger"
                  style={{ width: '100%' }}
                  onClick={onDeleteSelected}
                >
                  <Trash2 size={13} aria-hidden="true" />
                  Șterge deschiderea
                </button>
              </div>
            );
          })()}

        {selected.type === 'route' &&
          (() => {
            const rt = plan.routes.find((r) => r.id === selected.id);
            if (!rt) return null;
            return (
              <div className="evp-card-box">
                <div className="evp-field">
                  <label htmlFor="evp-route-kind">Tip traseu</label>
                  <select
                    id="evp-route-kind"
                    className="evp-select"
                    value={rt.kind}
                    onChange={(e) =>
                      onUpdatePlan((d) => {
                        const target = d.routes.find((x) => x.id === rt.id);
                        if (target) target.kind = e.target.value as 'primary' | 'secondary';
                      }, true)
                    }
                  >
                    <option value="primary">Principal (linie verde continuă)</option>
                    <option value="secondary">Secundar / alternativ (linie punctată)</option>
                  </select>
                </div>
                <button
                  type="button"
                  className="evp-btn evp-btn-danger"
                  style={{ width: '100%' }}
                  onClick={onDeleteSelected}
                >
                  <Trash2 size={13} aria-hidden="true" />
                  Șterge traseul
                </button>
              </div>
            );
          })()}

        {selected.type === 'symbol' &&
          (() => {
            const sym = plan.symbols.find((s) => s.id === selected.id);
            if (!sym) return null;
            const def = SYMBOL_BY_KIND[sym.kind];
            return (
              <div className="evp-card-box">
                <div style={{ fontWeight: 600, marginBottom: 8 }}>
                  {def.labelRo}
                  {def.isoCode ? ` (${def.isoCode})` : ''}
                </div>
                <div className="evp-field">
                  <label htmlFor="evp-sym-label">Etichetă scurtă (ex: P6, H1, TEG)</label>
                  <input
                    id="evp-sym-label"
                    type="text"
                    className="evp-input"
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
                <button
                  type="button"
                  className="evp-btn evp-btn-danger"
                  style={{ width: '100%' }}
                  onClick={onDeleteSelected}
                >
                  <Trash2 size={13} aria-hidden="true" />
                  Șterge simbolul
                </button>
              </div>
            );
          })()}

        {selected.type === 'pin' &&
          (() => {
            const pin = plan.postingPoints.find((p) => p.id === selected.id);
            if (!pin) return null;
            return (
              <div className="evp-card-box">
                <div className="evp-field">
                  <label htmlFor="evp-pin-label">Nume loc de afișare</label>
                  <input
                    id="evp-pin-label"
                    type="text"
                    className="evp-input"
                    value={pin.label}
                    onChange={(e) =>
                      onUpdatePlan((d) => {
                        const target = d.postingPoints.find((x) => x.id === pin.id);
                        if (target) target.label = e.target.value;
                      }, `pin:${pin.id}:label`)
                    }
                  />
                </div>
                <div className="evp-field">
                  <label htmlFor="evp-pin-facing">Direcția privitorului (cu fața la perete)</label>
                  <select
                    id="evp-pin-facing"
                    className="evp-select"
                    value={pin.facing}
                    onChange={(e) =>
                      onUpdatePlan((d) => {
                        const target = d.postingPoints.find((x) => x.id === pin.id);
                        if (target) target.facing = Number(e.target.value) as EvacuationDirection;
                      }, true)
                    }
                  >
                    {evacuationDirections.map((deg) => (
                      <option key={deg} value={deg}>
                        {facingDirectionLabel(deg)}
                      </option>
                    ))}
                  </select>
                </div>
                <p style={{ fontSize: 11.5, color: 'var(--evp-muted)', margin: '0 0 8px 0' }}>
                  La tipar, harta se rotește automat cu{' '}
                  <strong>{posterRotationForFacing(pin.facing)}°</strong> ca stânga și dreapta de pe
                  foaie să corespundă clădirii (SR ISO 23601).
                </p>
                <button
                  type="button"
                  className="evp-btn evp-btn-danger"
                  style={{ width: '100%' }}
                  onClick={onDeleteSelected}
                >
                  <Trash2 size={13} aria-hidden="true" />
                  Șterge punctul de afișare
                </button>
              </div>
            );
          })()}
      </aside>
    );
  }

  const checks = evaluateComplianceChecks(plan, inventory);
  const m = plan.meta;

  return (
    <aside className="evp-panel-right" aria-label="Date plan și verificare">
      <div>
        <div className="evp-section-title">Verificare OMAI 163/2007 & SR ISO 23601</div>
        <div className="evp-check-list">
          {checks.map((c) => (
            <div key={c.id} className={`evp-check-item ${c.level}`}>
              <span style={{ flexShrink: 0, marginTop: 1 }}>
                {c.level === 'ok' ? (
                  <Check size={13} aria-hidden="true" />
                ) : c.level === 'warn' ? (
                  <AlertTriangle size={13} aria-hidden="true" />
                ) : (
                  <X size={13} aria-hidden="true" />
                )}
              </span>
              <span>{c.message}</span>
            </div>
          ))}
        </div>
      </div>

      <div>
        <div className="evp-section-title">
          <span>Puncte de afișare („Vă aflați aici”)</span>
          <span style={{ color: 'var(--evp-forest)' }}>{plan.postingPoints.length}</span>
        </div>
        {plan.postingPoints.length === 0 ? (
          <div style={{ fontSize: 11.5, color: 'var(--evp-muted)' }}>
            Folosește unealta „Punct Vă aflați aici” din stânga pentru a marca peretele unde va fi
            afișat planul.
          </div>
        ) : (
          plan.postingPoints.map((pin) => (
            <div
              key={pin.id}
              className={`evp-pin-row ${activePinId === pin.id ? 'active' : ''}`}
              onClick={() => {
                onFocusPin(pin.id);
                if (view === 'edit') onSelect({ type: 'pin', id: pin.id });
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
                <span className="evp-pin-dot" />
                <div style={{ minWidth: 0 }}>
                  <div
                    style={{
                      fontWeight: 600,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {pin.label}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--evp-muted)' }}>
                    Rotire afiș: {posterRotationForFacing(pin.facing)}°
                  </div>
                </div>
              </div>
              <button
                type="button"
                className="evp-btn evp-btn-sm"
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
                <RotateCw size={12} aria-hidden="true" />
              </button>
            </div>
          ))
        )}
      </div>

      <div className="evp-divider" />

      <div>
        <div className="evp-section-title">Date afiș și tipar</div>
        <div className="evp-field-row">
          <div className="evp-field">
            <label htmlFor="evp-meta-format">Format tipar</label>
            <select
              id="evp-meta-format"
              className="evp-select"
              value={m.paperFormat}
              onChange={(e) =>
                updateMeta('paperFormat', e.target.value as EvacuationPaperFormat, true)
              }
            >
              <option value="A3">A3 peisaj</option>
              <option value="A4">A4 portret</option>
            </select>
          </div>
          <div className="evp-field">
            <label htmlFor="evp-meta-layout">Model afiș</label>
            <select
              id="evp-meta-layout"
              className="evp-select"
              value={m.layout}
              onChange={(e) => updateMeta('layout', e.target.value as EvacuationPosterLayout, true)}
            >
              <option value="romanian_3col">Cadru RO (3 col.)</option>
              <option value="iso_23601">SR ISO 23601</option>
              <option value="pvc_insert">Doar schița (panou PVC)</option>
            </select>
          </div>
        </div>

        <div className="evp-field">
          <label className="evp-checkbox-label">
            <input
              type="checkbox"
              checked={m.bilingual}
              onChange={(e) => updateMeta('bilingual', e.target.checked, true)}
            />
            Afiș bilingv (Română + Engleză)
          </label>
        </div>

        <div className="evp-field">
          <label htmlFor="evp-meta-company">Denumire firmă / obiectiv</label>
          <input
            id="evp-meta-company"
            type="text"
            className="evp-input"
            value={m.companyName}
            placeholder="Ex: S.C. EXEMPLU S.R.L."
            onChange={(e) => updateMeta('companyName', e.target.value)}
          />
        </div>

        <div className="evp-field">
          <label htmlFor="evp-meta-level">Nivel / încăpere</label>
          <input
            id="evp-meta-level"
            type="text"
            className="evp-input"
            value={m.levelTitle}
            placeholder="Ex: PARTER, ETAJ 1, CAMERA 104"
            onChange={(e) => updateMeta('levelTitle', e.target.value)}
          />
        </div>

        <div className="evp-field">
          <label htmlFor="evp-meta-workplace">Punct de lucru</label>
          <input
            id="evp-meta-workplace"
            type="text"
            className="evp-input"
            value={m.workplaceName}
            placeholder="Ex: Sediu administrativ"
            onChange={(e) => updateMeta('workplaceName', e.target.value)}
          />
        </div>

        <div className="evp-field">
          <label htmlFor="evp-meta-address">Adresă punct de lucru</label>
          <input
            id="evp-meta-address"
            type="text"
            className="evp-input"
            value={m.workplaceAddress}
            placeholder="Ex: Str. Avram Iancu nr. 14, Cluj-Napoca"
            onChange={(e) => updateMeta('workplaceAddress', e.target.value)}
          />
        </div>

        <div className="evp-field">
          <label htmlFor="evp-meta-assembly">Punct de adunare exterior</label>
          <input
            id="evp-meta-assembly"
            type="text"
            className="evp-input"
            value={m.assemblyPoint}
            placeholder="Ex: Parcarea din fața clădirii"
            onChange={(e) => updateMeta('assemblyPoint', e.target.value)}
          />
        </div>

        <div className="evp-field-row">
          <div className="evp-field">
            <label htmlFor="evp-meta-occupancy">Capacitate max. estimată</label>
            <NumericDraftInput
              id="evp-meta-occupancy"
              value={m.maxOccupancy}
              min={1}
              max={MAX_OCCUPANCY}
              step={1}
              placeholder="pers."
              allowEmpty
              snap={Math.floor}
              onCommit={(next) => updateMeta('maxOccupancy', next, true)}
            />
          </div>
          <div className="evp-field">
            <label htmlFor="evp-meta-date">Data</label>
            <input
              id="evp-meta-date"
              type="text"
              className="evp-input"
              value={m.date}
              placeholder="ZZ.LL.AAAA"
              onChange={(e) => updateMeta('date', e.target.value)}
            />
          </div>
        </div>

        <div className="evp-field">
          <label htmlFor="evp-meta-drafted">Întocmit (opțional)</label>
          <input
            id="evp-meta-drafted"
            type="text"
            className="evp-input"
            value={m.draftedBy}
            placeholder="Numele persoanei care a întocmit planul"
            onChange={(e) => updateMeta('draftedBy', e.target.value)}
          />
        </div>

        <div className="evp-field">
          <label htmlFor="evp-meta-approved">Aprobat (reprezentant legal)</label>
          <input
            id="evp-meta-approved"
            type="text"
            className="evp-input"
            value={m.approvedBy}
            placeholder="Ex: Elena Ionescu (Administrator)"
            onChange={(e) => updateMeta('approvedBy', e.target.value)}
          />
        </div>

        <div className="evp-field">
          <label htmlFor="evp-meta-nolift">Interdicție folosire lift</label>
          <select
            id="evp-meta-nolift"
            className="evp-select"
            value={m.liftProhibition}
            onChange={(e) =>
              updateMeta('liftProhibition', e.target.value as EvacuationLiftProhibitionMode, true)
            }
          >
            <option value="auto">Automat (dacă există lift pe plan)</option>
            <option value="always">Afișează mereu</option>
            <option value="never">Ascunde</option>
          </select>
        </div>

        <div className="evp-field">
          <label htmlFor="evp-meta-smoking">Reglementarea fumatului</label>
          <select
            id="evp-meta-smoking"
            className="evp-select"
            value={m.smokingRule}
            onChange={(e) =>
              updateMeta('smokingRule', e.target.value as EvacuationSmokingRule, true)
            }
          >
            <option value="designated_places">Permis numai în locuri amenajate</option>
            <option value="forbidden_everywhere">Interzis în toate spațiile unității</option>
          </select>
        </div>
      </div>
    </aside>
  );
}
