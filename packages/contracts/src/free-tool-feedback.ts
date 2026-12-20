export type FreeToolId =
  'evacuation_plan' | 'risk_calculator' | 'safety_signs' | 'extinguisher_calculator';

export type FreeToolFeedbackRating = 1 | 2 | 3 | 4 | 5;

export type FreeToolFeedbackTrigger = 'button' | 'post_export';

export type FreeToolFeedbackOutcome = 'dismissed' | 'submitted';

export type FreeToolFeedbackContext = Record<string, string | number | boolean>;

export interface FreeToolFeedbackRatingOption {
  value: FreeToolFeedbackRating;
  label: string;
}

export const FREE_TOOL_FEEDBACK_EVENT = 'free_tool_feedback_submitted';
export const FREE_TOOL_FEEDBACK_ENDPOINT = 'https://e.ssmusor.ro/i/v0/e/';
export const FREE_TOOL_FEEDBACK_STORAGE_KEY = 'ssm-usor.free-tool-feedback.cooldown.v1';
export const FREE_TOOL_FEEDBACK_DISMISS_COOLDOWN_MS = 30 * 24 * 60 * 60 * 1000;
export const FREE_TOOL_FEEDBACK_SUBMIT_COOLDOWN_MS = 90 * 24 * 60 * 60 * 1000;
export const FREE_TOOL_FEEDBACK_PROMPT_DELAY_MS = 700;
export const FREE_TOOL_FEEDBACK_MESSAGE_MAX_LENGTH = 2000;
export const FREE_TOOL_FEEDBACK_EMAIL_MAX_LENGTH = 200;

export const FREE_TOOL_FEEDBACK_RATINGS: readonly FreeToolFeedbackRatingOption[] = [
  { value: 1, label: '1 din 5 — Foarte greu de folosit' },
  { value: 2, label: '2 din 5 — Mai are lipsuri' },
  { value: 3, label: '3 din 5 — Acceptabil' },
  { value: 4, label: '4 din 5 — Util' },
  { value: 5, label: '5 din 5 — Foarte util' },
];

export function getFreeToolFeedbackRatingLabel(rating: FreeToolFeedbackRating): string {
  return FREE_TOOL_FEEDBACK_RATINGS[rating - 1]!.label;
}

export function getFreeToolFeedbackMessagePrompt(rating: FreeToolFeedbackRating): string {
  return rating <= 3
    ? 'Ce nu a mers bine sau ce lipsește? (opțional)'
    : 'Ce ar putea fi și mai bun? (opțional)';
}

interface CooldownEntry {
  until: number;
  outcome: FreeToolFeedbackOutcome;
}

type CooldownMap = Partial<Record<FreeToolId, CooldownEntry>>;

function getDefaultStorage(): Storage | null {
  try {
    if (typeof window === 'undefined') return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

function readCooldownMap(storage: Storage): CooldownMap | null {
  let raw: string | null;
  try {
    raw = storage.getItem(FREE_TOOL_FEEDBACK_STORAGE_KEY);
  } catch {
    return null;
  }
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as CooldownMap;
  } catch {
    return {};
  }
}

export function shouldPromptFreeToolFeedback(
  tool: FreeToolId,
  now: number = Date.now(),
  storage: Storage | null = getDefaultStorage()
): boolean {
  if (!storage) return false;
  const map = readCooldownMap(storage);
  if (map === null) return false;
  const entry = map[tool];
  if (!entry || typeof entry.until !== 'number' || !Number.isFinite(entry.until)) {
    return true;
  }
  return now >= entry.until;
}

export function recordFreeToolFeedbackCooldown(
  tool: FreeToolId,
  outcome: FreeToolFeedbackOutcome,
  now: number = Date.now(),
  storage: Storage | null = getDefaultStorage()
): boolean {
  if (!storage) return false;
  const current = readCooldownMap(storage);
  if (current === null) return false;
  const duration =
    outcome === 'submitted'
      ? FREE_TOOL_FEEDBACK_SUBMIT_COOLDOWN_MS
      : FREE_TOOL_FEEDBACK_DISMISS_COOLDOWN_MS;
  const next: CooldownMap = {
    ...current,
    [tool]: { until: now + duration, outcome },
  };
  try {
    storage.setItem(FREE_TOOL_FEEDBACK_STORAGE_KEY, JSON.stringify(next));
    return true;
  } catch {
    return false;
  }
}

function createEphemeralDistinctId(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return `free-tool-${globalThis.crypto.randomUUID()}`;
  }
  const rand = Math.random().toString(36).slice(2, 12);
  return `free-tool-${Date.now().toString(36)}-${rand}`;
}

export interface SubmitFreeToolFeedbackInput {
  tool: FreeToolId;
  rating: FreeToolFeedbackRating;
  trigger: FreeToolFeedbackTrigger;
  action?: string;
  message?: string;
  email?: string;
  pagePath?: string;
  context?: FreeToolFeedbackContext;
}

export interface SubmitFreeToolFeedbackOptions {
  token: string | undefined;
  endpoint?: string;
  fetchImpl?: typeof fetch;
}

export type SubmitFreeToolFeedbackResult =
  { ok: true } | { ok: false; reason: 'unconfigured' | 'network' | 'http'; status?: number };

export async function submitFreeToolFeedback(
  input: SubmitFreeToolFeedbackInput,
  options: SubmitFreeToolFeedbackOptions
): Promise<SubmitFreeToolFeedbackResult> {
  const token = options.token?.trim();
  if (!token) {
    return { ok: false, reason: 'unconfigured' };
  }

  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const endpoint = options.endpoint ?? FREE_TOOL_FEEDBACK_ENDPOINT;
  const trimmedMessage = input.message?.trim().slice(0, FREE_TOOL_FEEDBACK_MESSAGE_MAX_LENGTH);
  const trimmedEmail = input.email?.trim().slice(0, FREE_TOOL_FEEDBACK_EMAIL_MAX_LENGTH);

  const safeContext: FreeToolFeedbackContext = {};
  if (input.context) {
    for (const [key, value] of Object.entries(input.context)) {
      if (
        typeof value === 'string' ||
        (typeof value === 'number' && Number.isFinite(value)) ||
        typeof value === 'boolean'
      ) {
        safeContext[key] = value;
      }
    }
  }

  const properties: Record<string, string | number | boolean> = {
    ...safeContext,
    $process_person_profile: false,
    $geoip_disable: true,
    $lib: 'ssm-usor-free-tool-feedback',
    tool: input.tool,
    rating: input.rating,
    trigger: input.trigger,
  };

  if (input.action) properties.action = input.action;
  if (trimmedMessage) properties.message = trimmedMessage;
  if (trimmedEmail) properties.email = trimmedEmail;
  if (input.pagePath) properties.page_path = input.pagePath;

  try {
    const response = await fetchImpl(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        api_key: token,
        event: FREE_TOOL_FEEDBACK_EVENT,
        distinct_id: createEphemeralDistinctId(),
        properties,
      }),
    });
    if (!response.ok) {
      return { ok: false, reason: 'http', status: response.status };
    }
    return { ok: true };
  } catch {
    return { ok: false, reason: 'network' };
  }
}
