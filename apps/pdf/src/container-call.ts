export type Fetcher = (request: Request) => Promise<Response>;

export type ContainerCall<T> = {
  /** Built again for each attempt; `signal` is there only with `abortOnTimeout`. */
  request: (signal?: AbortSignal) => Request;
  read: (response: Response) => Promise<T>;
  event: string;
  context?: Record<string, unknown>;
  failed: string;
  refusal?: (status: number, text: string) => Error;
  /** Wait before each retry; its length is the retry count. */
  pausesMs: readonly number[];
  /** Per-attempt timeout; not retried when it runs out, since the service may still be working on it. */
  timeoutMs?: number;
  /** Optional total budget across all attempts and pauses; caps each attempt and skips retries past it. */
  totalBudgetMs?: number;
  abortOnTimeout?: boolean;
  /** Any retry attempt fails with `failed` whatever went wrong, a refusal included. */
  collapseSecondFailure?: boolean;
};

/**
 * A container that was asleep sometimes fails its first start and comes up on the second,
 * and LibreOffice sometimes restarts mid-conversion, so a failure that is not about the
 * request is tried again after each pause in `pausesMs`.
 */
export async function callContainer<T>(fetcher: Fetcher, call: ContainerCall<T>): Promise<T> {
  const deadline = call.totalBudgetMs === undefined ? undefined : Date.now() + call.totalBudgetMs;
  for (let index = 0; ; index += 1) {
    const remainingBudget = deadline === undefined ? undefined : Math.max(0, deadline - Date.now());
    const limitMs =
      call.timeoutMs !== undefined && remainingBudget !== undefined
        ? Math.min(call.timeoutMs, remainingBudget)
        : (call.timeoutMs ?? remainingBudget);
    try {
      return await attempt(fetcher, call, limitMs);
    } catch (error) {
      const pauseMs = call.pausesMs[index];
      const hasBudget = deadline === undefined || Date.now() + (pauseMs ?? 0) < deadline;
      if (error instanceof RetryableFailure && pauseMs !== undefined && hasBudget) {
        await new Promise((resolve) => setTimeout(resolve, pauseMs));
        continue;
      }
      const retried = index > 0;
      const collapse = error instanceof RetryableFailure || (retried && call.collapseSecondFailure);
      throw collapse ? new Error(call.failed) : error;
    }
  }
}

class RetryableFailure extends Error {}
class TimedOut extends Error {}

async function attempt<T>(fetcher: Fetcher, call: ContainerCall<T>, limitMs?: number): Promise<T> {
  const { event, context, failed } = call;
  let response: Response;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const abandon = call.abortOnTimeout ? new AbortController() : undefined;
  try {
    // A timer rather than a request signal, so that it bounds any fetcher, the container's included.
    const timeout =
      limitMs === undefined
        ? undefined
        : new Promise<never>((_, reject) => {
            timer = setTimeout(() => {
              abandon?.abort();
              reject(new TimedOut());
            }, limitMs);
          });
    const request = call.request(abandon?.signal);
    response = await (timeout ? Promise.race([fetcher(request), timeout]) : fetcher(request));
  } catch (cause) {
    if (cause instanceof TimedOut) {
      const loggedTimeout = call.timeoutMs ?? call.totalBudgetMs;
      console.error(
        JSON.stringify({ event: `${event}_timeout`, ...context, timeoutMs: loggedTimeout })
      );
      throw new Error(failed, { cause });
    }
    console.error(
      JSON.stringify({ event: `${event}_unreachable`, ...context, cause: String(cause) })
    );
    throw new RetryableFailure(failed);
  } finally {
    clearTimeout(timer);
  }
  if (!response.ok) {
    const text = await response.text();
    console.error(
      JSON.stringify({
        event: `${event}_refused`,
        ...context,
        status: response.status,
        detail: text.slice(0, 500),
      })
    );
    // 4xx is the service about the request; anything else is the container or the service.
    if (response.status >= 500) throw new RetryableFailure(failed);
    throw call.refusal ? call.refusal(response.status, text) : new Error(failed);
  }
  return call.read(response);
}
