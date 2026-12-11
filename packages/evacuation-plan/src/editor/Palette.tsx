import { ChevronDown, Search, Upload, X } from 'lucide-react';
import { type ChangeEvent, type DragEvent, useState } from 'react';

import { type SyncedFireSafetyItem, syncedItemToSymbolKind } from '../checks';
import type { EvacuationPlanScene, EvacuationRoomKind } from '../schema';
import {
  matchesSearchQuery,
  OPENING_STYLES,
  PALETTE_CATEGORY_LABELS,
  ROOM_STYLES,
  SYMBOL_DEFINITIONS,
} from '../symbols';
import { SymbolIconSvg } from './SymbolSvg';
import { type EditorTool, isSameTool, type TraceUnderlayState } from './types';

interface PaletteProps {
  tool: EditorTool;
  onSelectTool: (tool: EditorTool) => void;
  plan: EvacuationPlanScene;
  inventory?: readonly SyncedFireSafetyItem[];
  trace: TraceUnderlayState;
  onTraceChange: (next: TraceUnderlayState) => void;
}

const ROOM_ORDER: readonly EvacuationRoomKind[] = [
  'office',
  'hallway',
  'stairs',
  'spiral_stairs',
  'lift',
  'wc',
  'storage',
  'terrace_refuge',
  'exterior_stairs',
  'exterior',
];

interface SpaceExtraItem {
  id: string;
  label: string;
  tool: EditorTool;
  searchTerms: readonly string[];
}

const SPACE_EXTRAS: readonly SpaceExtraItem[] = [
  {
    id: 'wall',
    label: 'Perete liber',
    tool: { kind: 'wall' },
    searchTerms: ['perete', 'zid', 'compartimentare', 'linie'],
  },
  {
    id: 'pillar',
    label: 'Stâlp / Coloană',
    tool: { kind: 'pillar' },
    searchTerms: ['stalp', 'coloana', 'structura'],
  },
  {
    id: 'ramp',
    label: 'Rampă',
    tool: { kind: 'ramp' },
    searchTerms: ['rampa', 'panta', 'acces', 'dizabilitati'],
  },
  {
    id: 'label_text',
    label: 'Etichetă text',
    tool: { kind: 'label', labelKind: 'text' },
    searchTerms: ['eticheta', 'text', 'strada', 'curte'],
  },
  {
    id: 'north_arrow',
    label: 'Săgeată Nord',
    tool: { kind: 'label', labelKind: 'north_arrow' },
    searchTerms: ['nord', 'busola', 'orientare', 'sageata'],
  },
];

interface OpeningPaletteItem {
  id: string;
  label: string;
  tool: EditorTool;
  searchTerms: readonly string[];
}

const OPENING_ITEMS: readonly OpeningPaletteItem[] = [
  {
    id: 'single',
    label: OPENING_STYLES.single.shortRo,
    tool: { kind: 'opening', openingKind: 'single', isExit: false },
    searchTerms: OPENING_STYLES.single.searchTerms,
  },
  {
    id: 'exit',
    label: 'Ieșire urgență',
    tool: { kind: 'opening', openingKind: 'single', isExit: true },
    searchTerms: ['iesire', 'urgenta', 'evacuare', 'verde', 'usa'],
  },
  {
    id: 'double',
    label: OPENING_STYLES.double.shortRo,
    tool: { kind: 'opening', openingKind: 'double', isExit: false },
    searchTerms: OPENING_STYLES.double.searchTerms,
  },
  {
    id: 'fire_rated',
    label: OPENING_STYLES.fire_rated.shortRo,
    tool: { kind: 'opening', openingKind: 'fire_rated', isExit: false },
    searchTerms: OPENING_STYLES.fire_rated.searchTerms,
  },
  {
    id: 'sliding',
    label: OPENING_STYLES.sliding.shortRo,
    tool: { kind: 'opening', openingKind: 'sliding', isExit: false },
    searchTerms: OPENING_STYLES.sliding.searchTerms,
  },
  {
    id: 'garage',
    label: OPENING_STYLES.garage.shortRo,
    tool: { kind: 'opening', openingKind: 'garage', isExit: false },
    searchTerms: OPENING_STYLES.garage.searchTerms,
  },
  {
    id: 'revolving',
    label: OPENING_STYLES.revolving.shortRo,
    tool: { kind: 'opening', openingKind: 'revolving', isExit: false },
    searchTerms: OPENING_STYLES.revolving.searchTerms,
  },
  {
    id: 'window',
    label: OPENING_STYLES.window.shortRo,
    tool: { kind: 'opening', openingKind: 'window', isExit: false },
    searchTerms: OPENING_STYLES.window.searchTerms,
  },
];

function RoomIcon({ kind }: { kind: EvacuationRoomKind }) {
  switch (kind) {
    case 'hallway':
      return (
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="#edf0eb"
          stroke="currentColor"
          strokeWidth="2"
        >
          <rect x="3" y="8" width="18" height="8" rx="1" />
        </svg>
      );
    case 'stairs':
    case 'exterior_stairs':
      return (
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke={kind === 'exterior_stairs' ? '#007a45' : 'currentColor'}
          strokeWidth="2"
        >
          <path d="M4 19h4v-4h4v-4h4V7h4" />
          <rect x="3" y="4" width="18" height="16" rx="1" strokeOpacity="0.35" />
        </svg>
      );
    case 'spiral_stairs':
      return (
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
        >
          <circle cx="12" cy="12" r="8" />
          <circle cx="12" cy="12" r="2" />
          <path d="M12 4v6M20 12h-6M12 20v-6M4 12h6" />
        </svg>
      );
    case 'lift':
      return (
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="#c41e24"
          strokeWidth="2"
        >
          <rect x="4" y="4" width="16" height="16" rx="1" />
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      );
    case 'terrace_refuge':
    case 'exterior':
      return (
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="#ecfdf3"
          stroke="#007a45"
          strokeWidth="2"
          strokeDasharray="4 2"
        >
          <rect x="3" y="5" width="18" height="14" rx="1" />
        </svg>
      );
    default:
      return (
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <rect x="3" y="5" width="18" height="14" rx="1" />
        </svg>
      );
  }
}

function OpeningIcon({ id }: { id: string }) {
  switch (id) {
    case 'exit':
      return (
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="#007a45"
          strokeWidth="2.2"
        >
          <path d="M4 18h4M16 18h4M8 18V8a10 10 0 0 1 8 10" />
        </svg>
      );
    case 'fire_rated':
      return (
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="#c41e24"
          strokeWidth="2.2"
        >
          <path d="M4 18h4M16 18h4M8 18V8a10 10 0 0 1 8 10" />
        </svg>
      );
    case 'double':
      return (
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
        >
          <path d="M2 18h3M19 18h3M5 18V11a7 7 0 0 1 7 7M19 18V11a7 7 0 0 0-7 7" />
        </svg>
      );
    case 'sliding':
      return (
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <path d="M3 12h4M17 12h4" />
          <rect x="6" y="9" width="7" height="2.5" fill="currentColor" />
          <rect x="11" y="12.5" width="7" height="2.5" fill="none" />
        </svg>
      );
    case 'garage':
      return (
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <rect x="3" y="8" width="18" height="8" rx="1" />
          <path d="M3 12h18M8 8v8M16 8v8" strokeWidth="1.3" />
        </svg>
      );
    case 'revolving':
      return (
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <circle cx="12" cy="12" r="8" />
          <path d="M6 12h12M12 6v12" />
        </svg>
      );
    case 'window':
      return (
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="#0284c7"
          strokeWidth="2"
        >
          <line x1="3" y1="12" x2="21" y2="12" />
          <rect
            x="6"
            y="9.5"
            width="12"
            height="5"
            fill="#e0f2fe"
            stroke="#0284c7"
            strokeWidth="1.6"
          />
        </svg>
      );
    default:
      return (
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <path d="M4 18h4M16 18h4M8 18V8a10 10 0 0 1 8 10" />
        </svg>
      );
  }
}

export function Palette({
  tool,
  onSelectTool,
  plan,
  inventory,
  trace,
  onTraceChange,
}: PaletteProps) {
  const [search, setSearch] = useState('');

  const handleTraceFile = (file: File | undefined) => {
    if (!file || !file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onTraceChange({
          dataUrl: reader.result,
          opacity: trace.opacity,
          visible: true,
        });
      }
    };
    reader.readAsDataURL(file);
  };

  const onFileInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    handleTraceFile(e.target.files?.[0]);
    e.target.value = '';
  };

  const onTraceDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    handleTraceFile(e.dataTransfer.files?.[0]);
  };

  const matchingRooms = ROOM_ORDER.filter((rk) => {
    const style = ROOM_STYLES[rk];
    return matchesSearchQuery(search, [style.labelRo, style.shortRo, ...style.searchTerms]);
  });

  const matchingSpaceExtras = SPACE_EXTRAS.filter((extra) =>
    matchesSearchQuery(search, [extra.label, ...extra.searchTerms])
  );

  const matchingOpenings = OPENING_ITEMS.filter((item) =>
    matchesSearchQuery(search, [item.label, ...item.searchTerms])
  );

  const symbolsByCategory = (cat: 'fire_defence' | 'first_aid_evacuation' | 'utilities_hazards') =>
    SYMBOL_DEFINITIONS.filter(
      (def) =>
        def.category === cat &&
        matchesSearchQuery(search, [
          def.labelRo,
          def.labelEn,
          def.shortRo,
          def.isoCode,
          ...def.searchTerms,
        ])
    );

  const fireDefenceSymbols = symbolsByCategory('fire_defence');
  const firstAidSymbols = symbolsByCategory('first_aid_evacuation');
  const utilitySymbols = symbolsByCategory('utilities_hazards');

  const placedInventoryIds = new Set(
    plan.symbols.map((s) => s.linkedInventoryId).filter((id): id is string => Boolean(id))
  );

  const isSearching = search.trim().length > 0;

  return (
    <aside className="evp-panel-left" aria-label="Paletă de elemente">
      <div>
        <div className="evp-section-title">Selecție, traseu și afișaj</div>
        <div className="evp-tool-grid">
          <button
            type="button"
            className={`evp-tool-btn ${tool.kind === 'select' ? 'active' : ''}`}
            onClick={() => onSelectTool({ kind: 'select' })}
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path d="M5 3l14 9-7 1.5L9 20z" />
            </svg>
            Selectează
          </button>
          <button
            type="button"
            className={`evp-tool-btn ${tool.kind === 'route' ? 'active' : ''}`}
            onClick={() => onSelectTool({ kind: 'route' })}
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="#007a45"
              strokeWidth="2.4"
            >
              <path d="M4 18h8V6h8" />
              <path d="M16 3l4 3-4 3" />
            </svg>
            Traseu verde
          </button>
          <button
            type="button"
            className={`evp-tool-btn wide ${tool.kind === 'pin' ? 'active' : ''}`}
            onClick={() => onSelectTool({ kind: 'pin' })}
          >
            <svg width="20" height="20" viewBox="0 0 24 24">
              <circle
                cx="12"
                cy="12"
                r="8"
                fill="#005eb8"
                fillOpacity="0.2"
                stroke="#005eb8"
                strokeWidth="2"
              />
              <circle cx="12" cy="12" r="3.5" fill="#005eb8" />
            </svg>
            Punct „Vă aflați aici”
          </button>
        </div>
      </div>

      <div className="evp-search-wrap">
        <div className="evp-search-box">
          <Search size={14} className="evp-search-icon" aria-hidden="true" />
          <input
            type="text"
            className="evp-input"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Caută element sau simbol…"
            aria-label="Caută element sau simbol"
          />
          {isSearching && (
            <button
              type="button"
              className="evp-search-clear"
              onClick={() => setSearch('')}
              aria-label="Șterge căutarea"
            >
              <X size={13} />
            </button>
          )}
        </div>
      </div>

      {(matchingRooms.length > 0 || matchingSpaceExtras.length > 0) && (
        <details className="evp-palette-group" open>
          <summary>
            <span>{PALETTE_CATEGORY_LABELS.spaces}</span>
            <ChevronDown size={13} aria-hidden="true" />
          </summary>
          <div className="evp-tool-grid">
            {matchingRooms.map((rk) => {
              const t: EditorTool = { kind: 'room', roomKind: rk };
              return (
                <button
                  key={rk}
                  type="button"
                  className={`evp-tool-btn ${isSameTool(tool, t) ? 'active' : ''}`}
                  onClick={() => onSelectTool(t)}
                >
                  <RoomIcon kind={rk} />
                  {ROOM_STYLES[rk].shortRo}
                </button>
              );
            })}
            {matchingSpaceExtras.map((extra) => (
              <button
                key={extra.id}
                type="button"
                className={`evp-tool-btn ${isSameTool(tool, extra.tool) ? 'active' : ''}`}
                onClick={() => onSelectTool(extra.tool)}
              >
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  {extra.id === 'wall' && <line x1="4" y1="12" x2="20" y2="12" strokeWidth="3.5" />}
                  {extra.id === 'pillar' && (
                    <rect x="7" y="7" width="10" height="10" fill="currentColor" />
                  )}
                  {extra.id === 'ramp' && (
                    <>
                      <rect x="4" y="6" width="16" height="12" />
                      <path d="M12 15V9M9 12l3-3 3 3" />
                    </>
                  )}
                  {extra.id === 'label_text' && (
                    <text
                      x="12"
                      y="16"
                      textAnchor="middle"
                      fontSize="13"
                      fontWeight="700"
                      fill="currentColor"
                      stroke="none"
                    >
                      Aa
                    </text>
                  )}
                  {extra.id === 'north_arrow' && (
                    <>
                      <circle cx="12" cy="12" r="8" strokeWidth="1.5" />
                      <polygon points="12,5 9,15 12,13 15,15" fill="currentColor" stroke="none" />
                    </>
                  )}
                </svg>
                {extra.label}
              </button>
            ))}
          </div>
        </details>
      )}

      {matchingOpenings.length > 0 && (
        <details className="evp-palette-group" open>
          <summary>
            <span>{PALETTE_CATEGORY_LABELS.openings}</span>
            <ChevronDown size={13} aria-hidden="true" />
          </summary>
          <div className="evp-tool-grid">
            {matchingOpenings.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`evp-tool-btn ${isSameTool(tool, item.tool) ? 'active' : ''}`}
                onClick={() => onSelectTool(item.tool)}
              >
                <OpeningIcon id={item.id} />
                {item.label}
              </button>
            ))}
          </div>
        </details>
      )}

      {fireDefenceSymbols.length > 0 && (
        <details className="evp-palette-group" open>
          <summary>
            <span>{PALETTE_CATEGORY_LABELS.fire_defence}</span>
            <ChevronDown size={13} aria-hidden="true" />
          </summary>
          <div className="evp-symbol-grid">
            {fireDefenceSymbols.map((def) => {
              const t: EditorTool = { kind: 'symbol', symbolKind: def.kind };
              return (
                <button
                  key={def.kind}
                  type="button"
                  title={def.isoCode ? `${def.labelRo} (${def.isoCode})` : def.labelRo}
                  className={`evp-tool-btn ${isSameTool(tool, t) ? 'active' : ''}`}
                  onClick={() => onSelectTool(t)}
                >
                  <SymbolIconSvg kind={def.kind} size={24} />
                  <span>{def.shortRo}</span>
                </button>
              );
            })}
          </div>
        </details>
      )}

      {firstAidSymbols.length > 0 && (
        <details className="evp-palette-group" open={isSearching || true}>
          <summary>
            <span>{PALETTE_CATEGORY_LABELS.first_aid_evacuation}</span>
            <ChevronDown size={13} aria-hidden="true" />
          </summary>
          <div className="evp-symbol-grid">
            {firstAidSymbols.map((def) => {
              const t: EditorTool = { kind: 'symbol', symbolKind: def.kind };
              return (
                <button
                  key={def.kind}
                  type="button"
                  title={def.isoCode ? `${def.labelRo} (${def.isoCode})` : def.labelRo}
                  className={`evp-tool-btn ${isSameTool(tool, t) ? 'active' : ''}`}
                  onClick={() => onSelectTool(t)}
                >
                  <SymbolIconSvg kind={def.kind} size={24} />
                  <span>{def.shortRo}</span>
                </button>
              );
            })}
          </div>
        </details>
      )}

      {utilitySymbols.length > 0 && (
        <details className="evp-palette-group" open={isSearching || undefined}>
          <summary>
            <span>{PALETTE_CATEGORY_LABELS.utilities_hazards}</span>
            <ChevronDown size={13} aria-hidden="true" />
          </summary>
          <div className="evp-symbol-grid">
            {utilitySymbols.map((def) => {
              const t: EditorTool = { kind: 'symbol', symbolKind: def.kind };
              return (
                <button
                  key={def.kind}
                  type="button"
                  title={def.isoCode ? `${def.labelRo} (${def.isoCode})` : def.labelRo}
                  className={`evp-tool-btn ${isSameTool(tool, t) ? 'active' : ''}`}
                  onClick={() => onSelectTool(t)}
                >
                  <SymbolIconSvg kind={def.kind} size={24} />
                  <span>{def.shortRo}</span>
                </button>
              );
            })}
          </div>
        </details>
      )}

      {inventory && inventory.length > 0 && (
        <div>
          <div className="evp-section-title">
            <span>Mijloace de apărare (punct de lucru)</span>
            <span style={{ color: 'var(--evp-forest)' }}>
              {inventory.filter((i) => placedInventoryIds.has(i.id)).length}/{inventory.length}
            </span>
          </div>
          {inventory.map((item) => {
            const placed = placedInventoryIds.has(item.id);
            const active = tool.kind === 'inventory_symbol' && tool.item.id === item.id;
            const symKind = syncedItemToSymbolKind(item);
            return (
              <div key={item.id} className={`evp-inv-item ${placed ? 'placed' : ''}`}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                  <SymbolIconSvg kind={symKind} size={18} />
                  <span
                    style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                  >
                    <strong>{item.label}</strong>
                  </span>
                </div>
                {placed ? (
                  <span className="evp-inv-badge">Plasat</span>
                ) : (
                  <button
                    type="button"
                    className={`evp-btn evp-btn-sm ${active ? 'evp-btn-primary' : ''}`}
                    onClick={() => onSelectTool({ kind: 'inventory_symbol', item })}
                  >
                    {active ? 'Click pe plan' : 'Plasează'}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      <div className="evp-card-box" onDragOver={(e) => e.preventDefault()} onDrop={onTraceDrop}>
        <div className="evp-section-title" style={{ marginBottom: 6 }}>
          Schiță de fundal (releveu)
        </div>
        <div
          style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: trace.dataUrl ? 8 : 0 }}
        >
          <label className="evp-btn evp-btn-sm" style={{ cursor: 'pointer' }}>
            <Upload size={12} aria-hidden="true" />
            Încarcă poză
            <input
              type="file"
              accept="image/*"
              onChange={onFileInputChange}
              style={{ display: 'none' }}
            />
          </label>
          {trace.dataUrl && (
            <button
              type="button"
              className="evp-btn evp-btn-sm"
              onClick={() => onTraceChange({ ...trace, dataUrl: null })}
            >
              Elimină
            </button>
          )}
        </div>
        {!trace.dataUrl && (
          <div style={{ fontSize: 11, color: 'var(--evp-muted)', marginTop: 4 }}>
            Poți trage aici o fotografie a releveului pentru a desena peste ea. Rămâne local și nu
            se tipărește.
          </div>
        )}
        {trace.dataUrl && (
          <div style={{ fontSize: 11.5 }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                color: 'var(--evp-muted)',
                marginBottom: 2,
              }}
            >
              <span>Opacitate fundal</span>
              <span>{Math.round(trace.opacity * 100)}%</span>
            </div>
            <input
              type="range"
              min={5}
              max={80}
              value={Math.round(trace.opacity * 100)}
              onChange={(e) => onTraceChange({ ...trace, opacity: Number(e.target.value) / 100 })}
              style={{ width: '100%' }}
            />
            <label className="evp-checkbox-label" style={{ marginTop: 4, fontSize: 11.5 }}>
              <input
                type="checkbox"
                checked={trace.visible}
                onChange={(e) => onTraceChange({ ...trace, visible: e.target.checked })}
              />
              Afișează pe schiță (ascuns automat la tipar)
            </label>
          </div>
        )}
      </div>
    </aside>
  );
}
