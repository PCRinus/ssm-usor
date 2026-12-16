import { afterEach, describe, expect, it, vi } from 'vitest';

import { loadPostHog } from './posthog';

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

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('session replay', () => {
  it('loads the recorder with the shared file and attribute protections', async () => {
    vi.stubEnv('VITE_POSTHOG_PROJECT_TOKEN', 'phc_test');
    const client = await loadPostHog();

    expect(sdk.loaded.at(-1)).toBe('init');
    expect(sdk.loaded.slice(0, -1).sort()).toEqual(
      ['recorder', 'exception-autocapture', 'web-vitals-with-attribution'].sort()
    );
    expect(client?.init).toHaveBeenCalledWith(
      'phc_test',
      expect.objectContaining({
        session_recording: expect.objectContaining({
          maskTextSelector: '*',
          maskAllInputs: false,
          maskInputOptions: expect.objectContaining({ file: true, hidden: true, text: true }),
          maskAttributeFn: expect.any(Function),
        }),
      })
    );
    const recorder = vi.mocked(client!.init).mock.calls[0]![1]!.session_recording!;
    expect(recorder).not.toHaveProperty('maskAllElementAttributes');
    const field = document.createElement('input');
    field.type = 'file';
    expect(recorder.maskInputFn!('Ion.pdf', field)).toBe('*******');
    expect(recorder.maskAttributeFn!('value', 'Ion.pdf', field)).toBe('*******');
  });
});
