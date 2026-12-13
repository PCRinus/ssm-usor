import {
  FREE_TOOL_FEEDBACK_ENDPOINT,
  FREE_TOOL_FEEDBACK_EVENT,
  FREE_TOOL_FEEDBACK_STORAGE_KEY,
} from '@ssm-usor/contracts/free-tool-feedback';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { mountFreeToolFeedback } from './free-tool-feedback';

function createMemoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear() {
      data.clear();
    },
    getItem(key: string) {
      return data.get(key) ?? null;
    },
    key(index: number) {
      return [...data.keys()][index] ?? null;
    },
    removeItem(key: string) {
      data.delete(key);
    },
    setItem(key: string, value: string) {
      data.set(key, value);
    },
  };
}

class FakeElement extends EventTarget {
  dataset: Record<string, string> = {};
  attrs = new Map<string, string>();
  classes = new Set<string>();
  hidden = false;
  disabled = false;
  textContent = '';
  value = '';
  focused = false;
  classList = {
    toggle: (name: string, force?: boolean) => {
      if (force === undefined) {
        if (this.classes.has(name)) this.classes.delete(name);
        else this.classes.add(name);
      } else if (force) {
        this.classes.add(name);
      } else {
        this.classes.delete(name);
      }
    },
  };
  setAttribute(name: string, value: string) {
    this.attrs.set(name, value);
  }
  getAttribute(name: string) {
    return this.attrs.get(name) ?? null;
  }
  removeAttribute(name: string) {
    this.attrs.delete(name);
  }
  focus() {
    this.focused = true;
  }
}

function createFakeFeedbackDialog(tool: string) {
  const titleEl = new FakeElement();
  const formEl = new FakeElement();
  const starsGroupEl = new FakeElement();
  const ratingLabelEl = new FakeElement();
  const detailsEl = new FakeElement();
  detailsEl.hidden = true;
  const messageLabelEl = new FakeElement();
  const successEl = new FakeElement();
  successEl.hidden = true;
  const errorEl = new FakeElement();
  errorEl.hidden = true;
  const messageEl = new FakeElement();
  const emailEl = new FakeElement();
  const submitBtn = new FakeElement();
  submitBtn.hidden = true;
  submitBtn.disabled = true;
  const successCloseBtn = new FakeElement();
  const cancelBtn = new FakeElement();
  const starButtons = [1, 2, 3, 4, 5].map((value) => {
    const el = new FakeElement();
    el.dataset.ftfRating = String(value);
    return el;
  });

  const dialog = new FakeElement() as FakeElement & {
    open: boolean;
    showModal: () => void;
    close: () => void;
    querySelector: (selector: string) => FakeElement | null;
    querySelectorAll: (selector: string) => FakeElement[];
  };
  dialog.dataset.freeToolFeedback = tool;
  dialog.open = false;
  dialog.showModal = () => {
    dialog.open = true;
  };
  dialog.close = () => {
    dialog.open = false;
    dialog.dispatchEvent(new Event('close'));
  };
  dialog.querySelector = (selector: string) => {
    switch (selector) {
      case '[data-ftf-title]':
        return titleEl;
      case '[data-ftf-form]':
        return formEl;
      case '[data-ftf-stars]':
        return starsGroupEl;
      case '[data-ftf-rating-label]':
        return ratingLabelEl;
      case '[data-ftf-details]':
        return detailsEl;
      case '[data-ftf-message-label]':
        return messageLabelEl;
      case '[data-ftf-success]':
        return successEl;
      case '[data-ftf-error]':
        return errorEl;
      case '[data-ftf-message]':
        return messageEl;
      case '[data-ftf-email]':
        return emailEl;
      case '[data-ftf-submit]':
        return submitBtn;
      case '[data-ftf-success-close]':
        return successCloseBtn;
      default:
        return null;
    }
  };
  dialog.querySelectorAll = (selector: string) => {
    if (selector === '[data-ftf-rating]') return starButtons;
    if (selector === '[data-ftf-close]') return [cancelBtn, successCloseBtn];
    return [];
  };

  return {
    dialog: dialog as unknown as HTMLDialogElement,
    dialogState: dialog,
    titleEl,
    formEl,
    starsGroupEl,
    ratingLabelEl,
    detailsEl,
    messageLabelEl,
    successEl,
    errorEl,
    messageEl,
    emailEl,
    submitBtn,
    successCloseBtn,
    cancelBtn,
    starButtons,
  };
}

describe('mountFreeToolFeedback', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('opens after post-export delay, records dismiss cooldown, and skips a second prompt', () => {
    vi.useFakeTimers();
    const storage = createMemoryStorage();
    const fixture = createFakeFeedbackDialog('risk_calculator');
    const controller = mountFreeToolFeedback(fixture.dialog, {
      token: 'phc_marketing',
      storage,
      delayMs: 500,
    });

    controller.schedulePostExport('download_pdf', { factorsCount: 5 });
    expect(fixture.dialogState.open).toBe(false);

    vi.advanceTimersByTime(500);
    expect(fixture.dialogState.open).toBe(true);
    expect(fixture.titleEl.textContent).toBe('Cum ți s-a părut instrumentul?');
    expect(fixture.detailsEl.hidden).toBe(true);
    expect(fixture.submitBtn.hidden).toBe(true);

    fixture.cancelBtn.dispatchEvent(new Event('click'));
    expect(fixture.dialogState.open).toBe(false);
    expect(storage.getItem(FREE_TOOL_FEEDBACK_STORAGE_KEY)).toContain('dismissed');

    controller.schedulePostExport('copy_table', { factorsCount: 5 });
    vi.advanceTimersByTime(1000);
    expect(fixture.dialogState.open).toBe(false);
    controller.dispose();
  });

  it('progressively reveals optional fields on star click, submits numeric rating, and focuses Închide', async () => {
    const storage = createMemoryStorage();
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 200 }));
    const fixture = createFakeFeedbackDialog('safety_signs');
    const controller = mountFreeToolFeedback(fixture.dialog, {
      token: 'phc_marketing',
      fetchImpl: fetchMock,
      storage,
    });

    controller.openManual({ code: 'E001', layout: 'a4-landscape', bilingual: true });
    expect(fixture.dialogState.open).toBe(true);
    expect(fixture.detailsEl.hidden).toBe(true);
    expect(fixture.submitBtn.hidden).toBe(true);

    fixture.starButtons[4]!.dispatchEvent(new Event('click'));
    expect(fixture.starButtons[4]!.getAttribute('aria-pressed')).toBe('true');
    expect(fixture.starButtons.every((b) => b.classes.has('is-filled'))).toBe(true);
    expect(fixture.detailsEl.hidden).toBe(false);
    expect(fixture.submitBtn.hidden).toBe(false);
    expect(fixture.submitBtn.disabled).toBe(false);

    fixture.messageEl.value = 'Excelent pentru print A4.';
    fixture.emailEl.value = 'user@exemplu.ro';
    fixture.formEl.dispatchEvent(new Event('submit', { cancelable: true }));

    await vi.waitFor(() => expect(fixture.successEl.hidden).toBe(false));
    expect(fixture.formEl.hidden).toBe(true);
    expect(fixture.successCloseBtn.focused).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe(FREE_TOOL_FEEDBACK_ENDPOINT);
    const body = JSON.parse(String(init?.body)) as {
      event: string;
      properties: Record<string, unknown>;
    };
    expect(body.event).toBe(FREE_TOOL_FEEDBACK_EVENT);
    expect(body.properties.tool).toBe('safety_signs');
    expect(body.properties.rating).toBe(5);
    expect(body.properties.trigger).toBe('button');
    expect(body.properties.message).toBe('Excelent pentru print A4.');
    expect(body.properties.email).toBe('user@exemplu.ro');
    expect(body.properties.code).toBe('E001');
    expect(storage.getItem(FREE_TOOL_FEEDBACK_STORAGE_KEY)).toContain('submitted');
    controller.dispose();
  });

  it('ignores stale UI updates if the dialog is closed mid-submit while still recording submitted cooldown', async () => {
    const storage = createMemoryStorage();
    let resolveFetch!: (response: Response) => void;
    const fetchMock = vi.fn<typeof fetch>(
      () =>
        new Promise((resolve) => {
          resolveFetch = resolve;
        })
    );
    const fixture = createFakeFeedbackDialog('risk_calculator');
    const controller = mountFreeToolFeedback(fixture.dialog, {
      token: 'phc_marketing',
      fetchImpl: fetchMock,
      storage,
    });

    controller.openManual();
    fixture.starButtons[1]!.dispatchEvent(new Event('click'));
    fixture.formEl.dispatchEvent(new Event('submit', { cancelable: true }));
    expect(fixture.submitBtn.disabled).toBe(true);

    fixture.cancelBtn.dispatchEvent(new Event('click'));
    resolveFetch(new Response(null, { status: 200 }));
    await Promise.resolve();
    await Promise.resolve();

    expect(fixture.successEl.hidden).toBe(true);
    expect(storage.getItem(FREE_TOOL_FEEDBACK_STORAGE_KEY)).toContain('submitted');
    controller.dispose();
  });

  it('writes no cooldown when a manually opened dialog is dismissed without submitting', () => {
    const storage = createMemoryStorage();
    const fixture = createFakeFeedbackDialog('safety_signs');
    const controller = mountFreeToolFeedback(fixture.dialog, {
      token: 'phc_marketing',
      storage,
    });

    controller.openManual();
    fixture.cancelBtn.dispatchEvent(new Event('click'));
    expect(fixture.dialogState.open).toBe(false);
    expect(storage.getItem(FREE_TOOL_FEEDBACK_STORAGE_KEY)).toBeNull();
    controller.dispose();
  });

  it('shows the error alert and records no cooldown when submission fails', async () => {
    const storage = createMemoryStorage();
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 500 }));
    const fixture = createFakeFeedbackDialog('risk_calculator');
    const controller = mountFreeToolFeedback(fixture.dialog, {
      token: 'phc_marketing',
      fetchImpl: fetchMock,
      storage,
    });

    controller.openManual();
    fixture.starButtons[2]!.dispatchEvent(new Event('click'));
    expect(fixture.messageLabelEl.textContent).toContain('Ce nu a mers bine');
    fixture.formEl.dispatchEvent(new Event('submit', { cancelable: true }));

    await vi.waitFor(() => expect(fixture.errorEl.hidden).toBe(false));
    expect(fixture.formEl.hidden).toBe(false);
    expect(fixture.successEl.hidden).toBe(true);
    expect(storage.getItem(FREE_TOOL_FEEDBACK_STORAGE_KEY)).toBeNull();
    controller.dispose();
  });

  it('does not schedule post-export prompts after a submitted cooldown is active', () => {
    vi.useFakeTimers();
    const storage = createMemoryStorage();
    storage.setItem(
      FREE_TOOL_FEEDBACK_STORAGE_KEY,
      JSON.stringify({ risk_calculator: { until: Date.now() + 60_000, outcome: 'submitted' } })
    );
    const fixture = createFakeFeedbackDialog('risk_calculator');
    const controller = mountFreeToolFeedback(fixture.dialog, {
      token: 'phc_marketing',
      storage,
      delayMs: 300,
    });

    controller.schedulePostExport('download_pdf');
    vi.advanceTimersByTime(1000);
    expect(fixture.dialogState.open).toBe(false);
    controller.dispose();
  });
});
