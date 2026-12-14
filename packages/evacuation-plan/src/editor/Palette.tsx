import { Badge } from '@ssm-usor/ui/components/badge';
import { Button } from '@ssm-usor/ui/components/button';
import { Checkbox } from '@ssm-usor/ui/components/checkbox';
import { Input } from '@ssm-usor/ui/components/input';
import { Label } from '@ssm-usor/ui/components/label';
import { cn } from '@ssm-usor/ui/lib/utils';
import {
  ChevronDown,
  Crop,
  MapPin,
  MousePointer2,
  PanelLeftClose,
  PanelLeftOpen,
  Route,
  Search,
  Upload,
  X,
} from 'lucide-react';
import { type ChangeEvent, type DragEvent, useRef, useState } from 'react';

import {
  isSyncedInventoryItemSatisfied,
  type SyncedFireSafetyItem,
  syncedItemToSymbolKind,
} from '../checks';
import type { EvacuationPlanScene, EvacuationRoomKind, EvacuationStairLayout } from '../schema';
import {
  matchesSearchQuery,
  OPENING_STYLES,
  PALETTE_CATEGORY_LABELS,
  ROOM_STYLES,
  SYMBOL_DEFINITIONS,
} from '../symbols';
import { SymbolIconSvg } from './SymbolSvg';
import {
  type EditorTool,
  isSameTool,
  type TraceCropRect,
  type TraceRotation,
  type TraceUnderlayState,
} from './types';

interface PaletteProps {
  tool: EditorTool;
  onSelectTool: (tool: EditorTool) => void;
  plan: EvacuationPlanScene;
  inventory?: readonly SyncedFireSafetyItem[];
  trace: TraceUnderlayState;
  onTraceChange: (next: TraceUnderlayState) => void;
  onRequestTraceCrop: (
    sourceDataUrl: string,
    initialCrop?: TraceCropRect,
    initialRotation?: TraceRotation
  ) => void;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
  inSheet?: boolean;
}

interface RoomPaletteItem {
  id: string;
  roomKind: EvacuationRoomKind;
  stairLayout?: EvacuationStairLayout;
  label?: string;
  extraSearchTerms?: readonly string[];
}

const ROOM_PALETTE_ITEMS: readonly RoomPaletteItem[] = [
  { id: 'office', roomKind: 'office' },
  { id: 'hallway', roomKind: 'hallway' },
  {
    id: 'stairs_u',
    roomKind: 'stairs',
    stairLayout: 'u_turn',
    label: 'Scări în U',
    extraSearchTerms: ['2 rampe', 'doua rampe', 'podest', 'casa de scari', 'u'],
  },
  {
    id: 'stairs_single',
    roomKind: 'stairs',
    stairLayout: 'single',
    label: 'Scări drepte',
    extraSearchTerms: ['1 rampa', 'dreapta', 'drepte'],
  },
  { id: 'spiral_stairs', roomKind: 'spiral_stairs' },
  { id: 'lift', roomKind: 'lift' },
  { id: 'wc', roomKind: 'wc' },
  { id: 'storage', roomKind: 'storage' },
  { id: 'terrace_refuge', roomKind: 'terrace_refuge' },
  { id: 'exterior_stairs', roomKind: 'exterior_stairs' },
  { id: 'exterior', roomKind: 'exterior' },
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

function RoomIcon({
  kind,
  stairLayout,
}: {
  kind: EvacuationRoomKind;
  stairLayout?: EvacuationStairLayout;
}) {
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
          aria-hidden="true"
        >
          <rect x="3" y="8" width="18" height="8" rx="1" />
        </svg>
      );
    case 'stairs':
      if (stairLayout !== 'single') {
        return (
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            aria-hidden="true"
          >
            <rect x="3" y="3" width="18" height="18" rx="1" strokeWidth="1.6" />
            <line x1="12" y1="8.5" x2="12" y2="21" strokeWidth="1.8" />
            <path
              d="M3 9.5h8M3 12.5h8M3 15.5h8M3 18.5h8M13 9.5h8M13 12.5h8M13 15.5h5"
              strokeWidth="1.1"
              strokeOpacity="0.65"
            />
            <line x1="13" y1="19" x2="21" y2="14.5" strokeWidth="1.4" />
            <path d="M7 18.5V6h10v9" strokeWidth="1.4" strokeLinejoin="miter" />
            <polygon points="17,17.2 14.8,14 19.2,14" fill="currentColor" stroke="none" />
          </svg>
        );
      }
      return (
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          aria-hidden="true"
        >
          <rect x="5" y="3" width="14" height="18" rx="1" strokeWidth="1.6" />
          <path d="M5 17.5h14M5 14h14M5 10.5h14M11 7h8" strokeWidth="1.1" strokeOpacity="0.65" />
          <line x1="5" y1="8.5" x2="19" y2="4.5" strokeWidth="1.4" />
          <line x1="12" y1="19" x2="12" y2="8.5" strokeWidth="1.4" />
          <polygon points="12,5.8 9.6,9.4 14.4,9.4" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'exterior_stairs':
      return (
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="#007a45"
          aria-hidden="true"
        >
          <rect x="5" y="3" width="14" height="18" rx="1" strokeWidth="1.6" />
          <line x1="7.5" y1="3" x2="7.5" y2="21" strokeWidth="1" strokeOpacity="0.7" />
          <line x1="16.5" y1="3" x2="16.5" y2="21" strokeWidth="1" strokeOpacity="0.7" />
          <path
            d="M7.5 17.5h9M7.5 14h9M7.5 10.5h9M11.5 7h5"
            strokeWidth="1.1"
            strokeOpacity="0.7"
          />
          <line x1="7.5" y1="8.5" x2="16.5" y2="5" strokeWidth="1.4" />
          <line x1="12" y1="19" x2="12" y2="8.5" strokeWidth="1.4" />
          <polygon points="12,5.8 9.8,9.2 14.2,9.2" fill="#007a45" stroke="none" />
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
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="8.5" strokeWidth="1.6" />
          <path
            d="M12 14.2V20.5M10.1 13.1L4.6 16.2M9.8 11.4L3.6 10.5M10.8 10L6.6 5.4M12.6 9.8L14 3.7M14.1 11.2L20.1 9.5"
            strokeWidth="1.05"
            strokeOpacity="0.6"
          />
          <path d="M10.5 16.5 A5 5 0 1 1 16.3 9.4" strokeWidth="1.4" strokeLinecap="round" />
          <polygon points="17.2,11.6 14.3,9.5 17.8,8.1" fill="currentColor" stroke="none" />
          <circle cx="12" cy="12" r="2.2" fill="currentColor" stroke="none" />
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
          aria-hidden="true"
        >
          <rect x="3" y="3" width="18" height="18" rx="1" strokeWidth="1.9" />
          <rect x="6.5" y="6.5" width="11" height="11" strokeWidth="1.1" strokeOpacity="0.65" />
          <path d="M4 4l16 16M20 4L4 20" strokeWidth="1.35" strokeOpacity="0.8" />
        </svg>
      );
    case 'wc':
      return (
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          aria-hidden="true"
        >
          <rect x="3" y="4" width="18" height="16" rx="1" strokeWidth="1.7" />
          <rect x="5.5" y="7" width="3" height="6" rx="0.5" strokeWidth="1.2" />
          <ellipse cx="11" cy="10" rx="2.6" ry="2.2" strokeWidth="1.2" />
          <rect x="16" y="7" width="3" height="4.5" rx="1.2" strokeWidth="1.2" />
          <circle cx="17.5" cy="9.25" r="0.6" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'storage':
      return (
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          aria-hidden="true"
        >
          <rect x="3" y="4" width="18" height="16" rx="1" strokeWidth="1.7" />
          <rect x="6" y="7" width="5" height="10" strokeWidth="1.2" />
          <path d="M6 7l5 10M11 7l-5 10" strokeWidth="0.95" strokeOpacity="0.6" />
          <rect x="13" y="7" width="5" height="5" strokeWidth="1.2" />
          <path d="M13 7l5 5M18 7l-5 5" strokeWidth="0.95" strokeOpacity="0.6" />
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
          aria-hidden="true"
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
          aria-hidden="true"
        >
          <path d="M7 19H3V5h18v14h-6" strokeWidth="1.8" strokeLinejoin="round" />
          <line x1="7" y1="19" x2="7" y2="11.5" strokeWidth="2.1" strokeLinecap="round" />
          <path d="M7 11.5a7.5 7.5 0 0 1 7.5 7.5" strokeWidth="1.15" strokeOpacity="0.7" />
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
          aria-hidden="true"
        >
          <path d="M3 19h4M17 19h4" strokeWidth="2.2" />
          <line x1="7" y1="19" x2="7" y2="8.5" strokeWidth="2.6" strokeLinecap="square" />
          <path d="M7 8.5A10.5 10.5 0 0 1 17.5 19" strokeWidth="1.2" />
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
          aria-hidden="true"
        >
          <path d="M3 19h4M17 19h4" strokeWidth="2.2" />
          <line x1="7" y1="19" x2="7" y2="8.5" strokeWidth="2.6" strokeLinecap="square" />
          <path d="M7 8.5A10.5 10.5 0 0 1 17.5 19" strokeWidth="1.2" />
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
          aria-hidden="true"
        >
          <path d="M2 19h3M19 19h3" strokeWidth="2" />
          <line x1="5" y1="19" x2="5" y2="11.5" strokeWidth="2.2" strokeLinecap="square" />
          <line x1="19" y1="19" x2="19" y2="11.5" strokeWidth="2.2" strokeLinecap="square" />
          <path
            d="M5 11.5A7 7 0 0 1 12 18.5M19 11.5A7 7 0 0 0 12 18.5"
            strokeWidth="1.15"
            strokeOpacity="0.7"
          />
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
          aria-hidden="true"
        >
          <path d="M3 12h2M19 12h2M5 9.5v5M19 9.5v5" strokeWidth="1.7" />
          <rect x="6" y="9" width="7" height="2.4" fill="currentColor" stroke="none" />
          <rect x="11" y="12.6" width="7" height="2.4" strokeWidth="1.4" />
          <path d="M7 6.5h4.5M10 5l1.5 1.5L10 8" strokeWidth="1.1" strokeOpacity="0.7" />
          <path d="M17 17.5h-4.5M14 16l-1.5 1.5L14 19" strokeWidth="1.1" strokeOpacity="0.7" />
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
          aria-hidden="true"
        >
          <rect x="3" y="9" width="18" height="6" rx="0.8" strokeWidth="1.7" />
          <line x1="3" y1="12" x2="21" y2="12" strokeWidth="1" strokeDasharray="3 2" />
          <path d="M7.5 9v6M12 9v6M16.5 9v6" strokeWidth="1" strokeOpacity="0.65" />
          <path d="M3 7.5v9M21 7.5v9" strokeWidth="2.2" />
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
          aria-hidden="true"
        >
          <path d="M6.4 6.4A8 8 0 0 0 6.4 17.6M17.6 6.4A8 8 0 0 1 17.6 17.6" strokeWidth="2" />
          <path
            d="M6.4 6.4A8 8 0 0 1 17.6 6.4M6.4 17.6A8 8 0 0 0 17.6 17.6"
            strokeWidth="1"
            strokeDasharray="2.5 2"
            strokeOpacity="0.6"
          />
          <path d="M7.5 7.5l9 9M16.5 7.5l-9 9" strokeWidth="1.6" />
          <circle cx="12" cy="12" r="2" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'window':
      return (
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          aria-hidden="true"
        >
          <rect x="3" y="9" width="18" height="6" fill="#e2e8f0" strokeWidth="1.6" />
          <line x1="3" y1="11.2" x2="21" y2="11.2" strokeWidth="0.95" strokeOpacity="0.65" />
          <line x1="3" y1="12.8" x2="21" y2="12.8" strokeWidth="0.95" strokeOpacity="0.65" />
          <path d="M3 7.5v9M21 7.5v9" strokeWidth="2" />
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
          aria-hidden="true"
        >
          <path d="M3 19h4M17 19h4" strokeWidth="2.2" />
          <line x1="7" y1="19" x2="7" y2="8.5" strokeWidth="2.5" strokeLinecap="square" />
          <path d="M7 8.5A10.5 10.5 0 0 1 17.5 19" strokeWidth="1.15" strokeOpacity="0.7" />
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
  onRequestTraceCrop,
  collapsed = false,
  onToggleCollapse,
  inSheet = false,
}: PaletteProps) {
  const [search, setSearch] = useState('');
  const traceInputRef = useRef<HTMLInputElement | null>(null);

  if (collapsed && !inSheet) {
    return (
      <aside
        data-testid="evacuation-palette-rail"
        aria-label="Paletă de elemente (restrânsă)"
        className="hidden w-12 shrink-0 flex-col items-center gap-1.5 border-r border-border bg-card py-2.5 md:flex"
      >
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Extinde panoul Elemente"
          title="Extinde panoul Elemente"
          onClick={onToggleCollapse}
        >
          <PanelLeftOpen className="size-4" aria-hidden="true" />
        </Button>
        <div className="my-1 h-px w-6 bg-border" aria-hidden="true" />
        <Button
          type="button"
          variant={tool.kind === 'select' ? 'default' : 'ghost'}
          size="icon-sm"
          aria-label="Selectează"
          title="Selectează"
          onClick={() => onSelectTool({ kind: 'select' })}
        >
          <MousePointer2 className="size-4" aria-hidden="true" />
        </Button>
        <Button
          type="button"
          variant={tool.kind === 'route' ? 'default' : 'ghost'}
          size="icon-sm"
          aria-label="Traseu verde"
          title="Traseu verde"
          onClick={() => onSelectTool({ kind: 'route' })}
        >
          <Route className="size-4" aria-hidden="true" />
        </Button>
        <Button
          type="button"
          variant={tool.kind === 'pin' ? 'default' : 'ghost'}
          size="icon-sm"
          aria-label="Punct Vă aflați aici"
          title="Punct „Vă aflați aici”"
          onClick={() => onSelectTool({ kind: 'pin' })}
        >
          <MapPin className="size-4" aria-hidden="true" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Caută element sau simbol"
          title="Caută element sau simbol"
          onClick={onToggleCollapse}
        >
          <Search className="size-4" aria-hidden="true" />
        </Button>
      </aside>
    );
  }

  const handleTraceFile = (file: File | undefined) => {
    if (!file || !file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onRequestTraceCrop(reader.result);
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

  const matchingRooms = ROOM_PALETTE_ITEMS.filter((item) => {
    const style = ROOM_STYLES[item.roomKind];
    return matchesSearchQuery(search, [
      item.label ?? style.shortRo,
      style.labelRo,
      style.shortRo,
      ...style.searchTerms,
      ...(item.extraSearchTerms ?? []),
    ]);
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
  const isSearching = search.trim().length > 0;

  const toolTileClass = (active: boolean) =>
    cn(
      'flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-lg border px-1.5 py-2 text-center text-[11px] leading-tight font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring',
      active
        ? 'border-primary bg-primary text-primary-foreground'
        : 'border-border bg-background text-foreground hover:bg-secondary'
    );

  return (
    <aside
      data-testid="evacuation-palette-panel"
      aria-label="Paletă de elemente"
      className={cn(
        'flex min-h-0 flex-col bg-card',
        inSheet ? 'w-full' : 'hidden w-[272px] shrink-0 border-r border-border md:flex'
      )}
    >
      {!inSheet && (
        <div className="flex shrink-0 items-center justify-between border-b border-border px-3.5 py-2.5">
          <span className="text-sm font-semibold text-foreground">Elemente</span>
          {onToggleCollapse && (
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label="Restrânge panoul Elemente"
              title="Restrânge panoul Elemente"
              onClick={onToggleCollapse}
            >
              <PanelLeftClose className="size-4" aria-hidden="true" />
            </Button>
          )}
        </div>
      )}

      <div className="flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto p-3">
        <div>
          <div className="mb-1.5 text-xs font-medium text-muted-foreground">
            Selecție, traseu și afișaj
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              className={toolTileClass(tool.kind === 'select')}
              onClick={() => onSelectTool({ kind: 'select' })}
            >
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                aria-hidden="true"
              >
                <path d="M5 3l14 9-7 1.5L9 20z" />
              </svg>
              Selectează
            </button>
            <button
              type="button"
              className={toolTileClass(tool.kind === 'route')}
              onClick={() => onSelectTool({ kind: 'route' })}
            >
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke={tool.kind === 'route' ? 'currentColor' : '#007a45'}
                strokeWidth="2.4"
                aria-hidden="true"
              >
                <path d="M4 18h8V6h8" />
                <path d="M16 3l4 3-4 3" />
              </svg>
              Traseu verde
            </button>
            <button
              type="button"
              className={cn(
                toolTileClass(tool.kind === 'pin'),
                'col-span-2 min-h-9 flex-row justify-start gap-2 px-2.5 text-xs'
              )}
              onClick={() => onSelectTool({ kind: 'pin' })}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
                <circle
                  cx="12"
                  cy="12"
                  r="8.5"
                  fill={tool.kind === 'pin' ? '#ffffff' : '#005eb8'}
                />
                <circle cx="12" cy="12" r="3" fill={tool.kind === 'pin' ? '#005eb8' : '#ffffff'} />
              </svg>
              Punct „Vă aflați aici”
            </button>
          </div>
        </div>

        <div className="sticky -top-3 z-10 -mx-3 bg-card px-3 py-1.5">
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Caută element sau simbol…"
              aria-label="Caută element sau simbol"
              className="h-9 pr-8 pl-8 text-xs md:text-xs"
            />
            {isSearching && (
              <button
                type="button"
                className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground"
                onClick={() => setSearch('')}
                aria-label="Șterge căutarea"
              >
                <X className="size-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {(matchingRooms.length > 0 || matchingSpaceExtras.length > 0) && (
          <details className="group" open>
            <summary className="mb-1.5 flex cursor-pointer list-none items-center justify-between text-xs font-medium text-muted-foreground select-none [&::-webkit-details-marker]:hidden">
              <span>{PALETTE_CATEGORY_LABELS.spaces}</span>
              <ChevronDown
                className="size-3.5 transition-transform group-open:rotate-180"
                aria-hidden="true"
              />
            </summary>
            <div className="grid grid-cols-2 gap-1.5">
              {matchingRooms.map((item) => {
                const t: EditorTool = {
                  kind: 'room',
                  roomKind: item.roomKind,
                  stairLayout: item.stairLayout,
                };
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={toolTileClass(isSameTool(tool, t))}
                    onClick={() => onSelectTool(t)}
                  >
                    <RoomIcon kind={item.roomKind} stairLayout={item.stairLayout} />
                    {item.label ?? ROOM_STYLES[item.roomKind].shortRo}
                  </button>
                );
              })}
              {matchingSpaceExtras.map((extra) => (
                <button
                  key={extra.id}
                  type="button"
                  className={toolTileClass(isSameTool(tool, extra.tool))}
                  onClick={() => onSelectTool(extra.tool)}
                >
                  <svg
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    aria-hidden="true"
                  >
                    {extra.id === 'wall' && (
                      <line x1="4" y1="12" x2="20" y2="12" strokeWidth="3.5" />
                    )}
                    {extra.id === 'pillar' && (
                      <rect x="7" y="7" width="10" height="10" fill="currentColor" />
                    )}
                    {extra.id === 'ramp' && (
                      <>
                        <rect x="3" y="6" width="18" height="12" rx="1" strokeWidth="1.7" />
                        <line
                          x1="3"
                          y1="8.5"
                          x2="21"
                          y2="8.5"
                          strokeWidth="0.9"
                          strokeOpacity="0.5"
                        />
                        <line
                          x1="3"
                          y1="15.5"
                          x2="21"
                          y2="15.5"
                          strokeWidth="0.9"
                          strokeOpacity="0.5"
                        />
                        <circle cx="6.5" cy="12" r="1.4" fill="currentColor" stroke="none" />
                        <line x1="6.5" y1="12" x2="15.5" y2="12" strokeWidth="1.5" />
                        <polygon
                          points="18.5,12 14.5,9.6 14.5,14.4"
                          fill="currentColor"
                          stroke="none"
                        />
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
          <details className="group" open>
            <summary className="mb-1.5 flex cursor-pointer list-none items-center justify-between text-xs font-medium text-muted-foreground select-none [&::-webkit-details-marker]:hidden">
              <span>{PALETTE_CATEGORY_LABELS.openings}</span>
              <ChevronDown
                className="size-3.5 transition-transform group-open:rotate-180"
                aria-hidden="true"
              />
            </summary>
            <div className="grid grid-cols-2 gap-1.5">
              {matchingOpenings.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={toolTileClass(isSameTool(tool, item.tool))}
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
          <details className="group" open>
            <summary className="mb-1.5 flex cursor-pointer list-none items-center justify-between text-xs font-medium text-muted-foreground select-none [&::-webkit-details-marker]:hidden">
              <span>{PALETTE_CATEGORY_LABELS.fire_defence}</span>
              <ChevronDown
                className="size-3.5 transition-transform group-open:rotate-180"
                aria-hidden="true"
              />
            </summary>
            <div className="grid grid-cols-3 gap-1.5">
              {fireDefenceSymbols.map((def) => {
                const t: EditorTool = { kind: 'symbol', symbolKind: def.kind };
                return (
                  <button
                    key={def.kind}
                    type="button"
                    title={def.isoCode ? `${def.labelRo} (${def.isoCode})` : def.labelRo}
                    className={cn(
                      toolTileClass(isSameTool(tool, t)),
                      'min-h-[58px] px-1 text-[10.5px]'
                    )}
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
          <details className="group" open>
            <summary className="mb-1.5 flex cursor-pointer list-none items-center justify-between text-xs font-medium text-muted-foreground select-none [&::-webkit-details-marker]:hidden">
              <span>{PALETTE_CATEGORY_LABELS.first_aid_evacuation}</span>
              <ChevronDown
                className="size-3.5 transition-transform group-open:rotate-180"
                aria-hidden="true"
              />
            </summary>
            <div className="grid grid-cols-3 gap-1.5">
              {firstAidSymbols.map((def) => {
                const t: EditorTool = { kind: 'symbol', symbolKind: def.kind };
                return (
                  <button
                    key={def.kind}
                    type="button"
                    title={def.isoCode ? `${def.labelRo} (${def.isoCode})` : def.labelRo}
                    className={cn(
                      toolTileClass(isSameTool(tool, t)),
                      'min-h-[58px] px-1 text-[10.5px]'
                    )}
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
          <details className="group" open={isSearching || undefined}>
            <summary className="mb-1.5 flex cursor-pointer list-none items-center justify-between text-xs font-medium text-muted-foreground select-none [&::-webkit-details-marker]:hidden">
              <span>{PALETTE_CATEGORY_LABELS.utilities_hazards}</span>
              <ChevronDown
                className="size-3.5 transition-transform group-open:rotate-180"
                aria-hidden="true"
              />
            </summary>
            <div className="grid grid-cols-3 gap-1.5">
              {utilitySymbols.map((def) => {
                const t: EditorTool = { kind: 'symbol', symbolKind: def.kind };
                return (
                  <button
                    key={def.kind}
                    type="button"
                    title={def.isoCode ? `${def.labelRo} (${def.isoCode})` : def.labelRo}
                    className={cn(
                      toolTileClass(isSameTool(tool, t)),
                      'min-h-[58px] px-1 text-[10.5px]'
                    )}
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
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
              <span>Mijloace de apărare (punct de lucru)</span>
              <span className="font-semibold text-foreground tabular-nums">
                {inventory.filter((i) => isSyncedInventoryItemSatisfied(i, plan.symbols)).length}/
                {inventory.length}
              </span>
            </div>
            {inventory.map((item) => {
              const placed = isSyncedInventoryItemSatisfied(item, plan.symbols);
              const active = tool.kind === 'inventory_symbol' && tool.item.id === item.id;
              const symKind = syncedItemToSymbolKind(item);
              return (
                <div
                  key={item.id}
                  className={cn(
                    'flex items-center justify-between gap-2 rounded-lg border px-2 py-1.5 text-xs',
                    placed
                      ? 'border-success-border bg-success text-success-foreground'
                      : 'border-border bg-card text-foreground'
                  )}
                >
                  <div className="flex min-w-0 items-center gap-1.5">
                    <SymbolIconSvg kind={symKind} size={18} />
                    <span className="min-w-0 break-words font-medium">
                      {item.label}
                      {item.location && (
                        <span className="block font-normal text-muted-foreground">
                          {item.location}
                        </span>
                      )}
                      {!!item.otherPlans?.length && (
                        <span className="block font-normal text-muted-foreground">
                          Pe alte planuri: {item.otherPlans.join(', ')}
                        </span>
                      )}
                    </span>
                  </div>
                  {placed ? (
                    <Badge variant="default" className="text-[10.5px]">
                      Plasat
                    </Badge>
                  ) : (
                    <Button
                      type="button"
                      size="xs"
                      variant={active ? 'default' : 'secondary'}
                      onClick={() => onSelectTool({ kind: 'inventory_symbol', item })}
                    >
                      {active ? 'Click pe plan' : 'Plasează'}
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <div
          className="rounded-lg border border-border bg-background p-3"
          onDragOver={(e) => e.preventDefault()}
          onDrop={onTraceDrop}
        >
          <div className="mb-2 text-xs font-medium text-foreground">Schiță de fundal (releveu)</div>
          <div className="flex flex-wrap gap-1.5">
            <input
              ref={traceInputRef}
              type="file"
              accept="image/*"
              onChange={onFileInputChange}
              className="hidden"
            />
            <Button
              type="button"
              variant="secondary"
              size="xs"
              onClick={() => traceInputRef.current?.click()}
            >
              <Upload className="size-3" aria-hidden="true" />
              Încarcă poză
            </Button>
            {trace.dataUrl && (
              <Button
                type="button"
                variant="secondary"
                size="xs"
                data-testid="evacuation-palette-crop-trace"
                onClick={() =>
                  onRequestTraceCrop(
                    trace.sourceDataUrl ?? trace.dataUrl!,
                    trace.crop,
                    trace.rotation
                  )
                }
              >
                <Crop className="size-3" aria-hidden="true" />
                Decupează
              </Button>
            )}
            {trace.dataUrl && (
              <Button
                type="button"
                variant="bordered"
                size="xs"
                onClick={() =>
                  onTraceChange({
                    dataUrl: null,
                    sourceDataUrl: null,
                    crop: undefined,
                    rotation: undefined,
                    opacity: trace.opacity,
                    visible: true,
                  })
                }
              >
                Elimină
              </Button>
            )}
          </div>
          {!trace.dataUrl && (
            <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
              Poți trage aici o fotografie a releveului pentru a desena peste ea. Rămâne local și nu
              se tipărește.
            </p>
          )}
          {trace.dataUrl && (
            <div className="mt-2.5 space-y-2 text-xs">
              <div className="flex items-center justify-between text-muted-foreground">
                <span>Opacitate fundal</span>
                <span className="tabular-nums">{Math.round(trace.opacity * 100)}%</span>
              </div>
              <input
                type="range"
                min={5}
                max={80}
                value={Math.round(trace.opacity * 100)}
                onChange={(e) => onTraceChange({ ...trace, opacity: Number(e.target.value) / 100 })}
                aria-label="Opacitate fundal releveu"
                className="w-full accent-primary"
              />
              <Label htmlFor="evp-trace-visible" className="cursor-pointer text-xs font-normal">
                <Checkbox
                  id="evp-trace-visible"
                  checked={trace.visible}
                  onCheckedChange={(checked) =>
                    onTraceChange({ ...trace, visible: checked === true })
                  }
                />
                <span>Afișează pe schiță (ascuns automat la tipar)</span>
              </Label>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}
