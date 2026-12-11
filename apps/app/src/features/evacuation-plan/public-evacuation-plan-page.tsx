import { EvacuationPlanEditor, type EvacuationPlanScene } from '@ssm-usor/evacuation-plan';
import { useEffect, useRef, useState } from 'react';

import { loadStoredEvacuationPlanDraft, saveStoredEvacuationPlanDraft } from './draft-storage';

const AUTO_SAVE_DEBOUNCE_MS = 300;
const PUBLIC_COLOPHON_TEXT = 'Realizat cu ssmusor.ro';

type SaveStatus = 'saved' | 'saving' | 'unavailable';

export function PublicEvacuationPlanPage() {
  const [initial] = useState(loadStoredEvacuationPlanDraft);
  const [plan, setPlan] = useState<EvacuationPlanScene>(initial.plan);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>(
    initial.storageAvailable ? 'saved' : 'unavailable'
  );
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
    if (saveStatus !== 'unavailable') {
      setSaveStatus('saving');
    }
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

  const statusText =
    saveStatus === 'unavailable' ? null : saveStatus === 'saving' ? 'Se salvează…' : 'Salvat local';

  const headerLeft = (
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
      <h1 className="sr-only sm:not-sr-only sm:truncate sm:text-sm sm:font-semibold sm:text-foreground">
        Plan de evacuare gratuit
      </h1>
      <a
        href="https://ssmusor.ro/"
        target="_blank"
        rel="noopener noreferrer"
        data-testid="evacuation-plan-about-link"
        className="hidden shrink-0 text-xs text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline xl:inline-block"
      >
        Ce este SSM Ușor?
      </a>
    </div>
  );

  return (
    <div
      data-testid="public-evacuation-plan-page"
      className="flex h-dvh max-w-full flex-col overflow-hidden bg-background"
    >
      <EvacuationPlanEditor
        value={plan}
        onChange={handlePlanChange}
        maxPostingPointsForExport={1}
        colophonText={PUBLIC_COLOPHON_TEXT}
        statusText={statusText}
        headerLeft={headerLeft}
        showStartDialogOnMount={!initial.hasSavedDraft}
        className="min-h-0 flex-1"
      />
    </div>
  );
}
