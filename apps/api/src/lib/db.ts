import {
  type ApiErrorReason,
  clientConflictReasons,
  employeesOverStepReason,
  offersNotInPlanReason,
} from '@ssm-usor/contracts';
import { createClient } from '@supabase/supabase-js';
import type { Context } from 'hono';

import type { Database } from '../database.types';
import { type ApiEnv, supabaseConfigSchema } from './env';
import { ApiError, type BrokenConstraint } from './errors';

const slowRequestMs = 2_000;

export function requestFetch(c: Context<ApiEnv>, timeoutMs: number): typeof fetch {
  return timedFetch(timeoutMs, c.req.raw.signal);
}

// Slow requests are logged whether or not they succeed: an upstream that wakes slowly after a
// quiet spell shows here before its requests start to time out.
export function timedFetch(timeoutMs: number, signal?: AbortSignal): typeof fetch {
  return async (input, init) => {
    const started = Date.now();
    let outcome = 'no response';
    try {
      const timeout = AbortSignal.timeout(timeoutMs);
      const response = await fetch(input, {
        ...init,
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      });
      outcome = `status ${response.status}`;
      return response;
    } finally {
      const elapsed = Date.now() - started;
      if (elapsed >= slowRequestMs) {
        console.warn(`Slow upstream request: ${upstream(input)} took ${elapsed} ms (${outcome})`);
      }
    }
  };
}

// The service and the resource only: the ids, filters and signed tokens after them stay out.
function upstream(input: RequestInfo | URL) {
  const url = new URL(input instanceof Request ? input.url : String(input));
  return url.host + url.pathname.split('/').slice(0, 4).join('/');
}

export function supabaseConfig(c: Context<ApiEnv>) {
  return supabaseConfigOf(c.env);
}

export function supabaseConfigOf(env: ApiEnv['Bindings']) {
  const config = supabaseConfigSchema.safeParse(env);
  if (!config.success) throw new ApiError('service_unavailable');
  return config.data;
}

// Row-level security in the database is the authorization layer: this client acts with the
// caller's token, never the secret key.
export function createDataClient(c: Context<ApiEnv>, options?: { detached?: boolean }) {
  const config = supabaseConfig(c);
  return createClient<Database>(config.SUPABASE_URL, config.SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: {
      headers: { Authorization: `Bearer ${c.get('accessToken')}` },
      fetch: timedFetch(8_000, options?.detached ? undefined : c.req.raw.signal),
    },
  });
}

export type DataClient = ReturnType<typeof createDataClient>;

interface PostgrestError {
  code?: string | null;
  message?: string;
}

// Raised by the triggers that keep everything under an archived client as it is.
const archivedClientCode = 'CLA01';

export const archivedClientError = () =>
  ApiError.conflict(
    clientConflictReasons.clientArchived,
    'The client is archived; nothing under it changes until it is restored.'
  );

// Raised for a token whose session has ended: signed out, or the account deleted (ADR 053).
const sessionEndedCode = 'SES01';

// Raised when an account with a verified MFA factor calls member data at aal1.
const mfaRequiredCode = 'MFA01';

// Raised by the triggers that keep employees, positions, workplaces and documents off a lead.
const leadCode = 'CLL01';

export const clientIsLeadError = () =>
  ApiError.conflict(
    clientConflictReasons.clientIsLead,
    'The company is still a lead; it has no safety records until it is promoted.'
  );

// Raised by the triggers that keep a lead as it is on a plan without offers.
const offersNotInPlanCode = 'CLL03';

// Raised by the triggers that refuse adding employees a month after passing the plan's step.
const employeesOverStepCode = 'STP01';

export const employeesOverStepError = () =>
  new ApiError(
    'forbidden',
    "The organization has been over its plan's step of employees for a month; no employee is added until the step covers them.",
    undefined,
    employeesOverStepReason
  );

// Raised by the signing schema (ADR 023); the message is the reason.
const signingErrors: Record<
  string,
  { code: 'conflict' | 'unprocessable' | 'validation_error'; message: string }
> = {
  SIG01: { code: 'conflict', message: 'The training record is signed; void its signatures first.' },
  SIG02: { code: 'conflict', message: 'This slot is signed already.' },
  SIG03: { code: 'unprocessable', message: 'The training record has no such slot.' },
  SIG04: { code: 'validation_error', message: 'A reason or a name is required.' },
  SIG05: { code: 'unprocessable', message: 'This person cannot sign this slot.' },
  SIG06: { code: 'conflict', message: 'A signature is written once.' },
  SIG07: {
    code: 'conflict',
    message: 'An agreement signed electronically is changed only by the signing flow.',
  },
  SIG08: { code: 'conflict', message: 'The signature request is no longer pending.' },
  SIG09: { code: 'conflict', message: 'The signing session does not cover this signature.' },
  SIG10: { code: 'conflict', message: 'The signing agreement does not take this change.' },
};

// Raised by the knowledge tests' schema (ADR 024); the message is the reason, as in
// `testErrorReasons` of the contracts.
const testErrors: Record<string, { code: 'conflict' | 'validation_error'; message: string }> = {
  TST01: {
    code: 'conflict',
    message: 'Un test trebuie să păstreze cel puțin zece întrebări active.',
  },
  TST02: {
    code: 'conflict',
    message: 'Numai o întrebare predefinită a aceluiași test se ascunde sau se înlocuiește.',
  },
  TST03: { code: 'conflict', message: 'Încercarea este încheiată și nu se mai schimbă.' },
  TST04: {
    code: 'validation_error',
    message: 'Răspunsul nu se potrivește cu întrebările testului.',
  },
  TST05: { code: 'conflict', message: 'Testul nu așteaptă acum lucrătorul.' },
  TST06: {
    code: 'conflict',
    message: 'Un rezultat din portal se schimbă numai în examinator și nu se șterge.',
  },
  TST07: {
    code: 'conflict',
    message: 'Examinatorul a semnat fișa de test, deci nu se mai schimbă.',
  },
  TST08: { code: 'conflict', message: 'Fișa de test nu se șterge și nu se întocmește din nou.' },
};

// Raised by the ITM report's signing (ADR 051); the message is the reason.
const itmReportErrors: Record<string, { code: 'conflict'; message: string }> = {
  ITM02: {
    code: 'conflict',
    message: 'The format no longer changes once signing has started or the report is marked sent.',
  },
  ITM04: { code: 'conflict', message: 'The report changed while signing was being started.' },
  ITM05: { code: 'conflict', message: 'The report is marked sent and no longer changes.' },
  ITM06: { code: 'conflict', message: 'The signing of the report has started already.' },
  ITM07: { code: 'conflict', message: 'Both slots of the report are signed.' },
};

const constraintPatterns: Record<string, RegExp> = {
  '23505': /violates unique constraint "([^"]+)"/,
  '23503': /violates foreign key constraint "([^"]+)"/,
  '23514': /violates check constraint "([^"]+)"/,
};

function brokenConstraint(error: PostgrestError): BrokenConstraint | undefined {
  const message = error.message ?? '';
  if (error.code === '23502') {
    const column = /null value in column "([^"]+)" of relation "([^"]+)"/.exec(message);
    return column ? { name: `${column[2]}_${column[1]}_not_null`, table: column[2]! } : undefined;
  }
  const name = error.code ? constraintPatterns[error.code]?.exec(message)?.[1] : undefined;
  if (!name) return undefined;
  return { name, table: /(?:relation|on table) "([^"]+)"/.exec(message)?.[1] ?? null };
}

// Translate PostgREST/Postgres failures into API errors without leaking details.
export function fromDatabaseError(error: PostgrestError, context: string): ApiError {
  const known = error.code
    ? (signingErrors[error.code] ?? testErrors[error.code] ?? itmReportErrors[error.code])
    : undefined;
  if (known) {
    return new ApiError(
      known.code,
      known.message,
      undefined,
      (error.message || undefined) as ApiErrorReason | undefined
    );
  }
  const rejected = (apiError: ApiError) => {
    const constraint = brokenConstraint(error);
    console.error(
      `Database request rejected (${context}): ${error.code}${constraint ? ` ${constraint.name}` : ''}`
    );
    apiError.constraint = constraint;
    apiError.diagnosticCode = 'database.rejected';
    return apiError;
  };
  switch (error.code) {
    case '23505':
      return rejected(new ApiError('conflict'));
    case '23503':
      return rejected(new ApiError('conflict', 'Other records depend on this one.'));
    case '23514':
      return rejected(new ApiError('validation_error'));
    case '23502':
      return rejected(new ApiError('internal_error'));
    case '22P02':
      return new ApiError('validation_error');
    case '42501':
      return new ApiError('forbidden');
    case 'PGRST301':
    case sessionEndedCode:
      return new ApiError('unauthorized');
    case mfaRequiredCode:
      return new ApiError(
        'forbidden',
        'Sign in with a second factor first.',
        undefined,
        'aal2_required'
      );
    case archivedClientCode:
      return archivedClientError();
    case leadCode:
      return clientIsLeadError();
    case employeesOverStepCode:
      return employeesOverStepError();
    case offersNotInPlanCode:
      return new ApiError(
        'forbidden',
        'Offers are part of the Profesional plan; this one is only read.',
        undefined,
        offersNotInPlanReason
      );
  }
  if (!error.code) {
    const failure = new ApiError('service_unavailable');
    failure.diagnosticCode = 'database.transport';
    console.error(`Database request failed (${context}): ${failure.diagnosticCode}`);
    return failure;
  }
  console.error(`Database request failed (${context}): ${error.code}`);
  const failure = new ApiError('internal_error');
  failure.diagnosticCode = 'database.internal';
  return failure;
}

const pageSize = 1000;

// PostgREST answers at most a thousand rows a request (`max_rows`), and drops the rest silently.
export async function everyRow<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
  context: string
) {
  const rows: T[] = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await page(from, from + pageSize - 1);
    if (error) throw fromDatabaseError(error as PostgrestError, context);
    rows.push(...(data ?? []));
    if ((data ?? []).length < pageSize) return rows;
  }
}

// The ids travel in the request's address, and the hosted data API refuses one of some 400 ids.
const idBatchSize = 100;

export function idBatches(ids: readonly string[]) {
  return Array.from({ length: Math.ceil(ids.length / idBatchSize) }, (_, index) =>
    ids.slice(index * idBatchSize, (index + 1) * idBatchSize)
  );
}

/** Every row of any number of ids, the batches read side by side and answered in order. */
export async function everyRowOf<T>(
  ids: readonly string[],
  page: (
    batch: string[],
    from: number,
    to: number
  ) => PromiseLike<{ data: T[] | null; error: unknown }>,
  context: string
) {
  const batches = await Promise.all(
    idBatches(ids).map((batch) => everyRow((from, to) => page(batch, from, to), context))
  );
  return batches.flat();
}

type Saved<T> = PromiseLike<{ data: T; error: PostgrestError | null }>;

// Not an upsert: PostgREST's would also set the keys, which members may not update.
export async function saveByKey<T>(save: {
  update: () => Saved<T>;
  insert: () => Saved<T>;
  refusal: (error: PostgrestError, step: 'update' | 'insert') => Error;
}): Promise<NonNullable<T>> {
  const updated = await save.update();
  if (updated.error) throw save.refusal(updated.error, 'update');
  if (updated.data) return updated.data;
  const inserted = await save.insert();
  if (inserted.error?.code === '23505') {
    // Another first save got there in between.
    const again = await save.update();
    if (again.error) throw save.refusal(again.error, 'update');
    if (again.data) return again.data;
  }
  if (inserted.error) throw save.refusal(inserted.error, 'insert');
  return inserted.data!;
}
