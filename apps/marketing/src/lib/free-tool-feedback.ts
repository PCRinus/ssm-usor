import {
  FREE_TOOL_FEEDBACK_PROMPT_DELAY_MS,
  type FreeToolFeedbackContext,
  type FreeToolFeedbackRating,
  type FreeToolFeedbackTrigger,
  type FreeToolId,
  recordFreeToolFeedbackCooldown,
  shouldPromptFreeToolFeedback,
  submitFreeToolFeedback,
} from '@ssm-usor/contracts/free-tool-feedback';

export interface MountFreeToolFeedbackOptions {
  token?: string;
  fetchImpl?: typeof fetch;
  storage?: Storage | null;
  delayMs?: number;
}

export interface FreeToolFeedbackController {
  openManual: (context?: FreeToolFeedbackContext) => void;
  schedulePostExport: (action: string, context?: FreeToolFeedbackContext) => void;
  dispose: () => void;
}

export function findFeedbackDialog(tool: FreeToolId): HTMLDialogElement | null {
  return document.querySelector<HTMLDialogElement>(`dialog[data-free-tool-feedback="${tool}"]`);
}

export function mountFreeToolFeedback(
  dialog: HTMLDialogElement,
  options: MountFreeToolFeedbackOptions = {}
): FreeToolFeedbackController {
  const tool = dialog.dataset.freeToolFeedback as FreeToolId;
  const titleEl = dialog.querySelector<HTMLElement>('[data-ftf-title]');
  const formEl = dialog.querySelector<HTMLFormElement>('[data-ftf-form]');
  const successEl = dialog.querySelector<HTMLElement>('[data-ftf-success]');
  const errorEl = dialog.querySelector<HTMLElement>('[data-ftf-error]');
  const messageEl = dialog.querySelector<HTMLTextAreaElement>('[data-ftf-message]');
  const emailEl = dialog.querySelector<HTMLInputElement>('[data-ftf-email]');
  const submitBtn = dialog.querySelector<HTMLButtonElement>('[data-ftf-submit]');
  const successCloseBtn = dialog.querySelector<HTMLButtonElement>('[data-ftf-success-close]');
  const ratingButtons = [...dialog.querySelectorAll<HTMLButtonElement>('[data-ftf-rating]')];
  const closeButtons = [...dialog.querySelectorAll<HTMLButtonElement>('[data-ftf-close]')];

  const delayMs = options.delayMs ?? FREE_TOOL_FEEDBACK_PROMPT_DELAY_MS;
  const token = options.token ?? import.meta.env.PUBLIC_POSTHOG_PROJECT_TOKEN;

  let currentTrigger: FreeToolFeedbackTrigger = 'button';
  let currentAction: string | undefined;
  let currentContext: FreeToolFeedbackContext | undefined;
  let selectedRating: FreeToolFeedbackRating | null = null;
  let submitted = false;
  let submitting = false;
  let sessionId = 0;
  let backdropPointerDown = false;
  let promptTimer: ReturnType<typeof setTimeout> | null = null;

  const clearPromptTimer = () => {
    if (promptTimer !== null) {
      clearTimeout(promptTimer);
      promptTimer = null;
    }
  };

  const syncRatingUi = () => {
    for (const button of ratingButtons) {
      const value = button.dataset.ftfRating as FreeToolFeedbackRating | undefined;
      const selected = value !== undefined && value === selectedRating;
      button.setAttribute('aria-pressed', selected ? 'true' : 'false');
      button.classList.toggle('is-selected', selected);
    }
    if (submitBtn) {
      submitBtn.disabled = !selectedRating || submitting;
      submitBtn.textContent = submitting ? 'Se trimite…' : 'Trimite feedback';
    }
  };

  const resetForm = () => {
    sessionId += 1;
    selectedRating = null;
    submitted = false;
    submitting = false;
    if (messageEl) messageEl.value = '';
    if (emailEl) emailEl.value = '';
    if (formEl) formEl.hidden = false;
    if (successEl) successEl.hidden = true;
    if (errorEl) errorEl.hidden = true;
    syncRatingUi();
  };

  const openDialog = (
    trigger: FreeToolFeedbackTrigger,
    action?: string,
    context?: FreeToolFeedbackContext
  ) => {
    clearPromptTimer();
    currentTrigger = trigger;
    currentAction = action;
    currentContext = context;
    resetForm();
    if (titleEl) {
      titleEl.textContent =
        trigger === 'post_export' ? 'Cum ți s-a părut instrumentul?' : 'Trimite feedback';
    }
    if (!dialog.open) {
      if (typeof dialog.showModal === 'function') {
        dialog.showModal();
      } else {
        dialog.setAttribute('open', '');
      }
    }
  };

  const closeDialog = () => {
    if (typeof dialog.close === 'function') {
      dialog.close();
    } else {
      dialog.removeAttribute('open');
      dialog.dispatchEvent(new Event('close'));
    }
  };

  const handleClose = () => {
    if (currentTrigger === 'post_export' && !submitted) {
      recordFreeToolFeedbackCooldown(tool, 'dismissed', Date.now(), options.storage);
    }
    resetForm();
  };

  const handlePointerDown = (event: Event) => {
    backdropPointerDown = event.target === dialog;
  };

  const handleBackdropClick = (event: MouseEvent) => {
    const startedOnBackdrop = backdropPointerDown;
    backdropPointerDown = false;
    if (startedOnBackdrop && event.target === dialog) {
      closeDialog();
    }
  };

  const handleRadioClick = (event: Event) => {
    const button = event.currentTarget as HTMLButtonElement;
    const rating = button.dataset.ftfRating as FreeToolFeedbackRating | undefined;
    if (!rating) return;
    selectedRating = rating;
    if (errorEl) errorEl.hidden = true;
    syncRatingUi();
  };

  const handleSubmit = async (event: SubmitEvent) => {
    event.preventDefault();
    if (!selectedRating || submitting) return;
    const activeSession = sessionId;
    submitting = true;
    if (errorEl) errorEl.hidden = true;
    syncRatingUi();

    const result = await submitFreeToolFeedback(
      {
        tool,
        rating: selectedRating,
        trigger: currentTrigger,
        action: currentAction,
        message: messageEl?.value,
        email: emailEl?.value,
        pagePath: typeof window !== 'undefined' ? window.location.pathname : undefined,
        context: currentContext,
      },
      { token, fetchImpl: options.fetchImpl }
    );

    if (result.ok) {
      recordFreeToolFeedbackCooldown(tool, 'submitted', Date.now(), options.storage);
    }
    if (activeSession !== sessionId) return;
    submitting = false;
    if (result.ok) {
      submitted = true;
      if (formEl) formEl.hidden = true;
      if (successEl) successEl.hidden = false;
      successCloseBtn?.focus();
    } else {
      if (errorEl) errorEl.hidden = false;
    }
    syncRatingUi();
  };

  dialog.addEventListener('close', handleClose);
  dialog.addEventListener('pointerdown', handlePointerDown);
  dialog.addEventListener('click', handleBackdropClick);
  formEl?.addEventListener('submit', handleSubmit);
  for (const button of ratingButtons) {
    button.addEventListener('click', handleRadioClick);
  }
  for (const button of closeButtons) {
    button.addEventListener('click', closeDialog);
  }

  return {
    openManual(context?: FreeToolFeedbackContext) {
      openDialog('button', undefined, context);
    },
    schedulePostExport(action: string, context?: FreeToolFeedbackContext) {
      if (!shouldPromptFreeToolFeedback(tool, Date.now(), options.storage)) return;
      clearPromptTimer();
      promptTimer = setTimeout(() => {
        promptTimer = null;
        if (dialog.open) return;
        if (!shouldPromptFreeToolFeedback(tool, Date.now(), options.storage)) return;
        openDialog('post_export', action, context);
      }, delayMs);
    },
    dispose() {
      clearPromptTimer();
      dialog.removeEventListener('close', handleClose);
      dialog.removeEventListener('pointerdown', handlePointerDown);
      dialog.removeEventListener('click', handleBackdropClick);
      formEl?.removeEventListener('submit', handleSubmit);
      for (const button of ratingButtons) {
        button.removeEventListener('click', handleRadioClick);
      }
      for (const button of closeButtons) {
        button.removeEventListener('click', closeDialog);
      }
    },
  };
}
