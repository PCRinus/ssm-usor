import type { ReactNode } from 'react';

import type { SyncedFireSafetyItem } from '../checks';
import type {
  EvacuationOpeningKind,
  EvacuationPlanScene,
  EvacuationRoomKind,
  EvacuationStairLayout,
  EvacuationSymbolKind,
} from '../schema';

export type EditorView = 'edit' | 'preview';
export type PlanHistoryMode = boolean | string;

export type EditorTool =
  | { kind: 'select' }
  | { kind: 'route' }
  | { kind: 'pin' }
  | { kind: 'wall' }
  | { kind: 'pillar' }
  | { kind: 'ramp' }
  | { kind: 'label'; labelKind: 'text' | 'north_arrow' }
  | { kind: 'room'; roomKind: EvacuationRoomKind; stairLayout?: EvacuationStairLayout }
  | { kind: 'opening'; openingKind: EvacuationOpeningKind; isExit?: boolean }
  | { kind: 'symbol'; symbolKind: EvacuationSymbolKind }
  | { kind: 'inventory_symbol'; item: SyncedFireSafetyItem };

export type SelectionRef =
  | { type: 'room'; id: string }
  | { type: 'wall'; id: string }
  | { type: 'pillar'; id: string }
  | { type: 'ramp'; id: string }
  | { type: 'label'; id: string }
  | { type: 'opening'; id: string }
  | { type: 'route'; id: string }
  | { type: 'symbol'; id: string }
  | { type: 'pin'; id: string };

export interface TraceCropRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type TraceRotation = 0 | 90 | 180 | 270;

export interface TraceUnderlayState {
  dataUrl: string | null;
  sourceDataUrl?: string | null;
  crop?: TraceCropRect;
  rotation?: TraceRotation;
  opacity: number;
  visible: boolean;
}

export interface EvacuationPlanEditorProps {
  value: EvacuationPlanScene;
  onChange: (next: EvacuationPlanScene) => void;
  inventory?: readonly SyncedFireSafetyItem[];
  maxPostingPointsForExport?: number;
  colophonText?: string | null;
  statusText?: string | null;
  statusPending?: boolean;
  banner?: ReactNode;
  headerLeft?: ReactNode;
  headerExtra?: ReactNode;
  showStartDialogOnMount?: boolean;
  onNewPlan?: () => void;
  onStartDialogDismiss?: () => void;
  onExportPdf?: (pdfBytes: Uint8Array, filename: string) => void;
  className?: string;
}

export function isSameTool(a: EditorTool, b: EditorTool): boolean {
  if (a.kind !== b.kind) return false;
  switch (a.kind) {
    case 'room':
      return b.kind === 'room' && a.roomKind === b.roomKind && a.stairLayout === b.stairLayout;
    case 'opening':
      return (
        b.kind === 'opening' &&
        a.openingKind === b.openingKind &&
        Boolean(a.isExit) === Boolean(b.isExit)
      );
    case 'symbol':
      return b.kind === 'symbol' && a.symbolKind === b.symbolKind;
    case 'label':
      return b.kind === 'label' && a.labelKind === b.labelKind;
    case 'inventory_symbol':
      return b.kind === 'inventory_symbol' && a.item.id === b.item.id;
    default:
      return true;
  }
}

export function createElementId(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 8)}`;
}

interface NavigatorWithUserAgentData {
  userAgentData?: { platform?: string };
  platform?: string;
  userAgent?: string;
}

export function detectIsMac(nav?: NavigatorWithUserAgentData): boolean {
  const source: NavigatorWithUserAgentData | undefined =
    nav ??
    (typeof navigator !== 'undefined' ? (navigator as NavigatorWithUserAgentData) : undefined);
  if (!source) return false;
  const platform = source.userAgentData?.platform || source.platform || source.userAgent || '';
  return /Mac|iPhone|iPad|iPod/i.test(platform);
}

export interface ShortcutTokens {
  undo: string;
  redo: string;
  selectAll: string;
  duplicate: string;
  copy: string;
  paste: string;
  wheelZoom: string;
  deleteKey: string;
}

export function formatShortcutTokens(isMac: boolean): ShortcutTokens {
  if (isMac) {
    return {
      undo: '⌘Z',
      redo: '⇧⌘Z',
      selectAll: '⌘A',
      duplicate: '⌘D',
      copy: '⌘C',
      paste: '⌘V',
      wheelZoom: '⌘+rotiță',
      deleteKey: '⌫',
    };
  }
  return {
    undo: 'Ctrl+Z',
    redo: 'Ctrl+Shift+Z',
    selectAll: 'Ctrl+A',
    duplicate: 'Ctrl+D',
    copy: 'Ctrl+C',
    paste: 'Ctrl+V',
    wheelZoom: 'Ctrl+rotiță',
    deleteKey: 'Delete',
  };
}

export function buildPdfFilename(plan: EvacuationPlanScene): string {
  const raw = [plan.meta.levelTitle || 'plan', plan.meta.companyName]
    .filter(Boolean)
    .join('-')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return `plan-evacuare-${raw || 'plan'}.pdf`;
}
