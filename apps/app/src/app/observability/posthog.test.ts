import { replayPrivacy } from '@ssm-usor/observability';
import type { PostHog } from 'posthog-js';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  loadPostHog,
  openSupportChat,
  stopPostHog,
  withoutClientSecrets,
  withPrivateAddressPartsMasked,
} from './posthog';
import { maskReplayInput, maskReplayRequest, maskReplayText, replayShow } from './replay-masking';

const { sdk } = vi.hoisted(() => ({ sdk: { loaded: [] as string[] } }));
vi.mock('posthog-js', () => ({
  default: { init: vi.fn(() => sdk.loaded.push('init')) },
}));
vi.mock('posthog-js/dist/posthog-recorder', () => {
  sdk.loaded.push('recorder');
  return {};
});
vi.mock('posthog-js/dist/exception-autocapture', () => {
  sdk.loaded.push('exception-autocapture');
  return {};
});
vi.mock('posthog-js/dist/web-vitals-with-attribution', () => {
  sdk.loaded.push('web-vitals-with-attribution');
  return {};
});
vi.mock('posthog-js/dist/conversations', () => {
  sdk.loaded.push('conversations');
  return {};
});

afterEach(() => {
  document.getElementById('ph-conversations-widget-container')?.remove();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe('PostHog Support adapter', () => {
  it('opens the built-in chat from the sidebar action', async () => {
    const launcher = document.createElement('button');
    launcher.setAttribute('aria-label', 'Open chat');
    const click = vi.spyOn(launcher, 'click');
    const container = document.createElement('div');
    container.id = 'ph-conversations-widget-container';
    container.append(launcher);
    document.body.append(container);
    const show = vi.fn();
    const client = { conversations: { isAvailable: () => true, show } } as unknown as PostHog;

    expect(await openSupportChat(client)).toBe(true);
    expect(show).toHaveBeenCalledOnce();
    expect(click).toHaveBeenCalledOnce();
  });

  it('clears the signed Support identity and recording when the user leaves', () => {
    const calls: string[] = [];
    const client = {
      conversations: { hide: () => calls.push('hide') },
      clearIdentity: () => calls.push('clearIdentity'),
      reset: () => calls.push('reset'),
      stopSessionRecording: () => calls.push('stopRecording'),
      opt_out_capturing: () => calls.push('optOut'),
    } as unknown as PostHog;

    stopPostHog(client);
    expect(calls).toEqual(['hide', 'clearIdentity', 'reset', 'stopRecording', 'optOut']);
  });
});

describe('session replay', () => {
  it('starts PostHog with its recorder already defined, and recording off', async () => {
    vi.stubEnv('VITE_POSTHOG_PROJECT_TOKEN', 'phc_test');
    const client = await loadPostHog();

    expect(sdk.loaded.at(-1)).toBe('init');
    expect(sdk.loaded.slice(0, -1).sort()).toEqual(
      ['recorder', 'exception-autocapture', 'web-vitals-with-attribution', 'conversations'].sort()
    );
    expect(client?.init).toHaveBeenCalledWith(
      'phc_test',
      expect.objectContaining({
        disable_session_recording: true,
        session_recording: expect.objectContaining({
          maskAllInputs: false,
          maskInputOptions: expect.objectContaining({ text: true, file: true, password: true }),
          maskInputFn: expect.any(Function),
          maskTextSelector: '*',
          maskTextFn: maskReplayText,
          maskAttributeFn: expect.any(Function),
          maskCapturedNetworkRequestFn: maskReplayRequest,
          blockSelector: '[data-no-replay]',
        }),
      })
    );
    expect(vi.mocked(client!.init).mock.calls[0]![1]!.session_recording).not.toHaveProperty(
      'maskAllElementAttributes'
    );
  });

  it("keeps a field's value only where the field shows", () => {
    const { maskAttributeFn: maskReplayAttribute } = replayPrivacy(maskReplayInput);
    const shown = document.createElement('input');
    shown.setAttribute(Object.keys(replayShow)[0]!, '');
    const unmarked = document.createElement('input');
    const option = document.createElement('div');
    document.body.append(shown, unmarked, option);

    expect(maskReplayAttribute('value', 'Sudor', shown)).toBe('Sudor');
    expect(maskReplayAttribute('value', 'Ion Pop', unmarked)).toBe('*******');
    expect(maskReplayAttribute('value', 'Ion Pop', option)).toBe('*******');
    expect(maskReplayAttribute('data-value', 'Ion Pop', shown)).toBe('*******');
    const shownSelect = document.createElement('select');
    shownSelect.setAttribute(Object.keys(replayShow)[0]!, '');
    const shownOption = document.createElement('option');
    shownSelect.append(shownOption);
    const maskedSelect = document.createElement('select');
    const maskedOption = document.createElement('option');
    maskedSelect.append(maskedOption);
    document.body.append(shownSelect, maskedSelect);
    expect(maskReplayAttribute('value', 'periodic', shownOption)).toBe('periodic');
    expect(maskReplayAttribute('value', 'Ion Pop', maskedOption)).toBe('*******');
    document.body.replaceChildren();
  });
});

describe('page addresses sent to PostHog', () => {
  it('mask the term a list was searched for', () => {
    expect(
      withPrivateAddressPartsMasked({
        properties: { $current_url: 'https://app.ssmusor.ro/angajati?q=ion+pop' },
      })?.properties
    ).toEqual({ $current_url: 'https://app.ssmusor.ro/angajati?q=***' });
  });

  it('leave out the client secret Stripe adds when Revolut Pay sends the owner back', () => {
    expect(
      withoutClientSecrets(
        'https://app.ssmusor.ro/organizatie/abonament?payment_intent=pi_1&payment_intent_client_secret=pi_1_secret_2&redirect_status=succeeded'
      )
    ).toBe(
      'https://app.ssmusor.ro/organizatie/abonament?payment_intent=pi_1&redirect_status=succeeded'
    );
  });
});
