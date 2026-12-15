import {
  FREE_TOOL_FEEDBACK_PROMPT_DELAY_MS,
  type FreeToolFeedbackContext,
  type FreeToolFeedbackTrigger,
  shouldPromptFreeToolFeedback,
} from '@ssm-usor/contracts/free-tool-feedback';
import { EvacuationPlanEditor, type EvacuationPlanScene } from '@ssm-usor/evacuation-plan';
import { Button } from '@ssm-usor/ui/components/button';
import { MessageSquare } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { loadStoredEvacuationPlanDraft, saveStoredEvacuationPlanDraft } from './draft-storage';
import { FreeToolFeedbackDialog } from './free-tool-feedback-dialog';

const AUTO_SAVE_DEBOUNCE_MS = 800;
const PUBLIC_COLOPHON_TEXT = 'Realizat cu ssmusor.ro';

type SaveStatus = 'saved' | 'saving' | 'unavailable';

export function PublicEvacuationPlanPage({ signedIn = false }: { signedIn?: boolean }) {
  const [initial] = useState(loadStoredEvacuationPlanDraft);
  const [plan, setPlan] = useState<EvacuationPlanScene>(initial.plan);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>(
    initial.storageAvailable ? 'saved' : 'unavailable'
  );
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [feedbackTrigger, setFeedbackTrigger] = useState<FreeToolFeedbackTrigger>('button');
  const [feedbackAction, setFeedbackAction] = useState<string | undefined>(undefined);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingDraftRef = useRef<EvacuationPlanScene | null>(null);
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const flushPendingSave = (updateStatus: boolean) => {
      if (saveTimerRef.current !== null) {
        clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      if (pendingDraftRef.current !== null) {
        const draft = pendingDraftRef.current;
        pendingDraftRef.current = null;
        const saved = saveStoredEvacuationPlanDraft(draft);
        if (updateStatus) {
          setSaveStatus(saved ? 'saved' : 'unavailable');
        }
      }
    };

    const handlePageHide = () => flushPendingSave(true);
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      window.removeEventListener('pagehide', handlePageHide);
      flushPendingSave(false);
      if (feedbackTimerRef.current !== null) {
        clearTimeout(feedbackTimerRef.current);
        feedbackTimerRef.current = null;
      }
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

  const handleOpenManualFeedback = useCallback(() => {
    if (feedbackTimerRef.current !== null) {
      clearTimeout(feedbackTimerRef.current);
      feedbackTimerRef.current = null;
    }
    setFeedbackTrigger('button');
    setFeedbackAction(undefined);
    setFeedbackOpen(true);
  }, []);

  const handleExportPdf = useCallback((pdfBytes: Uint8Array, filename: string) => {
    const blob = new Blob([new Uint8Array(pdfBytes)], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    anchor.click();
    URL.revokeObjectURL(url);

    if (shouldPromptFreeToolFeedback('evacuation_plan')) {
      if (feedbackTimerRef.current !== null) {
        clearTimeout(feedbackTimerRef.current);
      }
      feedbackTimerRef.current = setTimeout(() => {
        feedbackTimerRef.current = null;
        setFeedbackTrigger('post_export');
        setFeedbackAction('download_pdf');
        setFeedbackOpen(true);
      }, FREE_TOOL_FEEDBACK_PROMPT_DELAY_MS);
    }
  }, []);

  const feedbackContext = useMemo<FreeToolFeedbackContext>(
    () => ({
      layout: plan.meta.layout,
      paperFormat: plan.meta.paperFormat,
      roomsCount: plan.rooms.length,
      wallsCount: plan.walls.length,
      openingsCount: plan.openings.length,
      routesCount: plan.routes.length,
      symbolsCount: plan.symbols.length,
      postingPointsCount: plan.postingPoints.length,
    }),
    [
      plan.meta.layout,
      plan.meta.paperFormat,
      plan.openings.length,
      plan.postingPoints.length,
      plan.rooms.length,
      plan.routes.length,
      plan.symbols.length,
      plan.walls.length,
    ]
  );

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
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        className="md:hidden"
        aria-label="Trimite feedback"
        data-testid="evacuation-mobile-feedback-button"
        onClick={handleOpenManualFeedback}
      >
        <MessageSquare className="size-3.5" aria-hidden="true" />
      </Button>
    </div>
  );

  const headerExtra = (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      aria-label="Trimite feedback"
      data-testid="evacuation-feedback-button"
      onClick={handleOpenManualFeedback}
    >
      <MessageSquare className="size-3.5" aria-hidden="true" />
      <span className="hidden lg:inline">Feedback</span>
    </Button>
  );

  return (
    <div
      data-testid="public-evacuation-plan-page"
      className="flex h-dvh max-w-full flex-col overflow-hidden bg-background"
    >
      <EvacuationPlanEditor
        value={plan}
        onChange={handlePlanChange}
        onExportPdf={handleExportPdf}
        maxPostingPointsForExport={1}
        colophonText={PUBLIC_COLOPHON_TEXT}
        statusText={statusText}
        statusPending={saveStatus === 'saving'}
        banner={
          signedIn && (
            <div className="flex flex-wrap items-center justify-end gap-2 border-b bg-card px-3 py-1">
              {saveStatus === 'unavailable' && (
                <span role="alert" className="text-sm text-destructive">
                  Permite salvarea în browser ca să poți transfera schița.
                </span>
              )}
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  if (saveStoredEvacuationPlanDraft(plan))
                    window.location.assign('/planuri-de-evacuare?draft=true');
                  else setSaveStatus('unavailable');
                }}
              >
                Salvează la un client
              </Button>
            </div>
          )
        }
        headerLeft={headerLeft}
        headerExtra={headerExtra}
        showStartDialogOnMount={!initial.hasSavedDraft}
        className="min-h-0 flex-1"
      />
      <FreeToolFeedbackDialog
        open={feedbackOpen}
        onOpenChange={setFeedbackOpen}
        tool="evacuation_plan"
        toolNameRo="generatorul de plan de evacuare"
        trigger={feedbackTrigger}
        action={feedbackAction}
        context={feedbackContext}
      />
    </div>
  );
}
