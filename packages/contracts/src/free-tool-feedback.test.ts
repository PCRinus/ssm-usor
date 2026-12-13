import { describe, expect, it, vi } from 'vitest';

import {
  FREE_TOOL_FEEDBACK_DISMISS_COOLDOWN_MS,
  FREE_TOOL_FEEDBACK_ENDPOINT,
  FREE_TOOL_FEEDBACK_EVENT,
  FREE_TOOL_FEEDBACK_STORAGE_KEY,
  FREE_TOOL_FEEDBACK_SUBMIT_COOLDOWN_MS,
  recordFreeToolFeedbackCooldown,
  shouldPromptFreeToolFeedback,
  submitFreeToolFeedback,
} from './free-tool-feedback';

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

describe('free-tool feedback cooldown', () => {
  it('allows prompting on a clean store and suppresses for 30 days after dismiss or 90 days after submit per tool', () => {
    const storage = createMemoryStorage();
    const t0 = 1_700_000_000_000;

    expect(shouldPromptFreeToolFeedback('evacuation_plan', t0, storage)).toBe(true);
    expect(shouldPromptFreeToolFeedback('risk_calculator', t0, storage)).toBe(true);

    expect(recordFreeToolFeedbackCooldown('evacuation_plan', 'dismissed', t0, storage)).toBe(true);
    expect(
      shouldPromptFreeToolFeedback(
        'evacuation_plan',
        t0 + FREE_TOOL_FEEDBACK_DISMISS_COOLDOWN_MS - 1,
        storage
      )
    ).toBe(false);
    expect(
      shouldPromptFreeToolFeedback(
        'evacuation_plan',
        t0 + FREE_TOOL_FEEDBACK_DISMISS_COOLDOWN_MS,
        storage
      )
    ).toBe(true);
    expect(shouldPromptFreeToolFeedback('risk_calculator', t0, storage)).toBe(true);

    expect(recordFreeToolFeedbackCooldown('risk_calculator', 'submitted', t0, storage)).toBe(true);
    expect(
      shouldPromptFreeToolFeedback(
        'risk_calculator',
        t0 + FREE_TOOL_FEEDBACK_SUBMIT_COOLDOWN_MS - 1,
        storage
      )
    ).toBe(false);
    expect(
      shouldPromptFreeToolFeedback(
        'risk_calculator',
        t0 + FREE_TOOL_FEEDBACK_SUBMIT_COOLDOWN_MS,
        storage
      )
    ).toBe(true);
  });

  it('returns false when storage is missing or throws SecurityError so users are never nagged', () => {
    expect(shouldPromptFreeToolFeedback('evacuation_plan', Date.now(), null)).toBe(false);

    const blocked = createMemoryStorage();
    blocked.getItem = () => {
      throw new Error('SecurityError');
    };
    expect(shouldPromptFreeToolFeedback('evacuation_plan', Date.now(), blocked)).toBe(false);
    expect(
      recordFreeToolFeedbackCooldown('evacuation_plan', 'dismissed', Date.now(), blocked)
    ).toBe(false);
  });

  it('recovers gracefully from malformed JSON in localStorage', () => {
    const storage = createMemoryStorage();
    storage.setItem(FREE_TOOL_FEEDBACK_STORAGE_KEY, '{broken');
    expect(shouldPromptFreeToolFeedback('safety_signs', 1000, storage)).toBe(true);
    expect(recordFreeToolFeedbackCooldown('safety_signs', 'dismissed', 1000, storage)).toBe(true);
    expect(shouldPromptFreeToolFeedback('safety_signs', 2000, storage)).toBe(false);
  });
});

describe('submitFreeToolFeedback', () => {
  it('posts a personless PostHog event to e.ssmusor.ro with trimmed fields and scalar context', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 200 }));

    const result = await submitFreeToolFeedback(
      {
        tool: 'evacuation_plan',
        rating: 'needs_work',
        trigger: 'post_export',
        action: 'download_pdf',
        message: '  Ar fi utile camerele rotite.  ',
        email: '  test@example.com  ',
        pagePath: '/plan-de-evacuare',
        context: { layout: 'romanian_3col', roomsCount: 4, hasTrace: false },
      },
      { token: 'phc_test_token', fetchImpl: fetchMock }
    );

    expect(result).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe(FREE_TOOL_FEEDBACK_ENDPOINT);
    expect(init?.method).toBe('POST');

    const body = JSON.parse(String(init?.body)) as {
      api_key: string;
      event: string;
      distinct_id: string;
      properties: Record<string, unknown>;
    };
    expect(body.api_key).toBe('phc_test_token');
    expect(body.event).toBe(FREE_TOOL_FEEDBACK_EVENT);
    expect(body.distinct_id).toMatch(/^free-tool-/);
    expect(body.properties).toEqual({
      $process_person_profile: false,
      $geoip_disable: true,
      $lib: 'ssm-usor-free-tool-feedback',
      tool: 'evacuation_plan',
      rating: 'needs_work',
      trigger: 'post_export',
      action: 'download_pdf',
      message: 'Ar fi utile camerele rotite.',
      email: 'test@example.com',
      page_path: '/plan-de-evacuare',
      layout: 'romanian_3col',
      roomsCount: 4,
      hasTrace: false,
    });
  });

  it('omits empty optional fields and returns structured errors on missing token, HTTP error, or network error', async () => {
    expect(
      await submitFreeToolFeedback(
        { tool: 'safety_signs', rating: 'useful', trigger: 'button' },
        { token: '' }
      )
    ).toEqual({ ok: false, reason: 'unconfigured' });

    const httpFail = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 503 }));
    expect(
      await submitFreeToolFeedback(
        { tool: 'safety_signs', rating: 'useful', trigger: 'button', message: '   ', email: '' },
        { token: 'phc_x', fetchImpl: httpFail }
      )
    ).toEqual({ ok: false, reason: 'http', status: 503 });
    const sent = JSON.parse(String(httpFail.mock.calls[0]![1]?.body)) as {
      properties: Record<string, unknown>;
    };
    expect(sent.properties.message).toBeUndefined();
    expect(sent.properties.email).toBeUndefined();

    const netFail = vi.fn<typeof fetch>().mockRejectedValue(new TypeError('Failed to fetch'));
    expect(
      await submitFreeToolFeedback(
        { tool: 'risk_calculator', rating: 'issue', trigger: 'post_export' },
        { token: 'phc_x', fetchImpl: netFail }
      )
    ).toEqual({ ok: false, reason: 'network' });
  });
});
