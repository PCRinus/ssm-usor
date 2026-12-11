import {
  createStarterPlan,
  EvacuationPlanEditor,
  type EvacuationPlanScene,
} from '@ssm-usor/evacuation-plan';
import { ArrowRight, Check, Monitor, RotateCcw } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import {
  clearStoredEvacuationPlanDraft,
  loadStoredEvacuationPlanDraft,
  saveStoredEvacuationPlanDraft,
} from './draft-storage';

const AUTO_SAVE_DEBOUNCE_MS = 300;
const PUBLIC_COLOPHON_TEXT = 'Realizat cu ssmusor.ro';

type SaveStatus = 'saved' | 'saving' | 'unavailable';

export function PublicEvacuationPlanPage() {
  const [initial] = useState(loadStoredEvacuationPlanDraft);
  const [plan, setPlan] = useState<EvacuationPlanScene>(initial.plan);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>(
    initial.storageAvailable ? 'saved' : 'unavailable'
  );
  const [confirmingReset, setConfirmingReset] = useState(false);
  const [editorKey, setEditorKey] = useState(0);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingDraftRef = useRef<EvacuationPlanScene | null>(null);

  useEffect(() => {
    const flushPendingSave = () => {
      if (saveTimerRef.current !== null) {
        clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      if (pendingDraftRef.current !== null) {
        const draft = pendingDraftRef.current;
        pendingDraftRef.current = null;
        saveStoredEvacuationPlanDraft(draft);
      }
    };

    window.addEventListener('pagehide', flushPendingSave);
    return () => {
      window.removeEventListener('pagehide', flushPendingSave);
      flushPendingSave();
    };
  }, []);

  function handlePlanChange(next: EvacuationPlanScene) {
    setPlan(next);
    setConfirmingReset(false);
    setSaveStatus('saving');
    pendingDraftRef.current = next;
    if (saveTimerRef.current !== null) {
      clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = setTimeout(() => {
      saveTimerRef.current = null;
      pendingDraftRef.current = null;
      setSaveStatus(saveStoredEvacuationPlanDraft(next) ? 'saved' : 'unavailable');
    }, AUTO_SAVE_DEBOUNCE_MS);
  }

  function handleConfirmReset() {
    if (saveTimerRef.current !== null) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    pendingDraftRef.current = null;
    const cleared = clearStoredEvacuationPlanDraft();
    setPlan(createStarterPlan('birou_parter'));
    setSaveStatus(cleared ? 'saved' : 'unavailable');
    setConfirmingReset(false);
    setEditorKey((current) => current + 1);
  }

  return (
    <div
      data-testid="public-evacuation-plan-page"
      className="flex min-h-dvh max-w-full flex-col overflow-x-hidden bg-background md:h-dvh md:overflow-hidden"
    >
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-1.5 border-b border-border bg-card px-3 py-1.5 sm:px-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <a
            href="https://ssmusor.ro/plan-de-evacuare/"
            aria-label="SSM Ușor — Plan de evacuare"
            data-testid="evacuation-plan-brand-link"
            className="inline-flex shrink-0 items-center rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <img
              src="/brand/logo.png"
              alt="SSM Ușor"
              width={2172}
              height={724}
              className="h-6 w-auto"
            />
          </a>
          <span aria-hidden="true" className="hidden h-4 w-px bg-border sm:inline-block" />
          <h1 className="truncate text-xs font-semibold text-foreground sm:text-sm">
            Plan de evacuare gratuit
          </h1>
        </div>

        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span
            role="status"
            aria-live="polite"
            data-testid="evacuation-plan-save-status"
            className="inline-flex items-center gap-1 rounded-full bg-secondary px-2.5 py-0.5 text-xs text-muted-foreground"
          >
            {saveStatus === 'saved' && (
              <Check className="size-3 text-success-foreground" aria-hidden="true" />
            )}
            {saveStatus === 'saving'
              ? 'Se salvează…'
              : saveStatus === 'unavailable'
                ? 'Fără salvare locală'
                : 'Salvat local'}
          </span>

          {confirmingReset ? (
            <div
              role="group"
              aria-label="Confirmare resetare plan"
              data-testid="evacuation-plan-reset-confirm"
              className="inline-flex flex-wrap items-center gap-1.5 rounded-md border border-destructive-border bg-destructive-soft px-2 py-0.5 text-xs text-destructive-foreground"
            >
              <span className="font-medium">Resetezi planul?</span>
              <button
                type="button"
                data-testid="evacuation-plan-reset-confirm-yes"
                onClick={handleConfirmReset}
                className="rounded px-1.5 py-0.5 font-semibold text-destructive-foreground underline underline-offset-2 hover:bg-destructive-mid/50 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
              >
                Da, resetează
              </button>
              <button
                type="button"
                data-testid="evacuation-plan-reset-confirm-cancel"
                onClick={() => setConfirmingReset(false)}
                className="rounded px-1.5 py-0.5 text-muted-foreground hover:bg-card/70 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
              >
                Anulează
              </button>
            </div>
          ) : (
            <button
              type="button"
              data-testid="evacuation-plan-reset"
              onClick={() => setConfirmingReset(true)}
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <RotateCcw className="size-3.5" aria-hidden="true" />
              Resetează planul
            </button>
          )}

          <a
            href="https://ssmusor.ro/"
            target="_blank"
            rel="noopener noreferrer"
            data-testid="evacuation-plan-promo-link"
            className="inline-flex max-w-full items-center gap-1 rounded-full border border-success-border bg-success px-2.5 py-1 text-xs font-medium text-success-foreground transition-colors hover:bg-brand-lime/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <span className="truncate">Administrezi Documentație SU? Vezi SSM Ușor</span>
            <ArrowRight className="size-3.5 shrink-0" aria-hidden="true" />
          </a>
        </div>
      </header>

      <div
        data-testid="evacuation-plan-mobile-note"
        className="flex shrink-0 items-center gap-2 border-b border-warning-border bg-warning px-3 py-2 text-xs text-warning-foreground md:hidden"
      >
        <Monitor className="size-4 shrink-0" aria-hidden="true" />
        <span>
          Pentru desenare comodă recomandăm un ecran de laptop sau tabletă. Poți inspecta planul,
          previzualiza afișul și descărca PDF-ul direct de aici.
        </span>
      </div>

      <div className="min-h-0 flex-1">
        <EvacuationPlanEditor
          key={editorKey}
          value={plan}
          onChange={handlePlanChange}
          maxPostingPointsForExport={1}
          colophonText={PUBLIC_COLOPHON_TEXT}
          className="min-h-0! max-w-full [&_.evp-canvas-frame]:max-w-full [&_.evp-canvas-svg]:h-auto [&_.evp-canvas-svg]:max-w-full [&_.evp-preview-controls]:min-w-0 [&_.evp-select]:max-w-full [&_.evp-shortcuts-popover]:max-w-[calc(100vw-2rem)] [&_.evp-topbar-group]:min-w-0"
        />
      </div>
    </div>
  );
}
