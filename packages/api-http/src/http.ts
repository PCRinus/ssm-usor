import type { ApiErrorReason, ApiErrorResponse } from '@ssm-usor/contracts';

export interface ApiRequestOptions extends RequestInit {
  baseUrl?: string;
  getAccessToken?: () => string | null | Promise<string | null>;
}

export class ApiHttpError<T = unknown> extends Error {
  constructor(
    readonly status: number,
    readonly body: T
  ) {
    super(`API request failed (${status}).`);
    this.name = 'ApiHttpError';
  }
}

export type ErrorType<T> = ApiHttpError<T> | Error;

// The body is whatever JSON the response carried, or undefined when it carried none, so every
// field is read as optional.
export function apiErrorBody(cause: unknown): Partial<ApiErrorResponse> | undefined {
  if (!(cause instanceof ApiHttpError)) return undefined;
  const body: unknown = cause.body;
  return typeof body === 'object' && body !== null && !Array.isArray(body)
    ? (body as Partial<ApiErrorResponse>)
    : undefined;
}

export function apiErrorReason(cause: unknown): ApiErrorReason | undefined {
  const reason: unknown = apiErrorBody(cause)?.reason;
  return typeof reason === 'string' ? (reason as ApiErrorReason) : undefined;
}

export function isClientOutdatedError(
  error: unknown
): error is ApiHttpError<{ error: 'client_outdated' }> {
  return (
    error instanceof ApiHttpError &&
    error.status === 426 &&
    apiErrorBody(error)?.error === 'client_outdated'
  );
}

// A request that never reaches the API leaves no trace there, so the browser reports it.
// The route has its ids replaced so failures group, and no query string: the public
// contract link carries its token in one.
export type ApiRequestFailure = {
  method: string;
  route: string;
  duration_ms: number;
} & FailureDetails;

type FailureDetails =
  { kind: 'network'; error: string } | { kind: 'status'; status: number; cf_ray: string | null };

export interface ApiHttpOptions {
  // `<client>:<fingerprint>`, sent as X-Client-Contract (ADR 040).
  clientContract?: string;
  // `method` tells a refused read from a refused write, whose change was not saved.
  onClientOutdated?: (request: { method: string }) => void;
  onFailure?: (failure: ApiRequestFailure) => void;
  // An API on the page's own origin behind Cloudflare Access needs the Access cookie; without it
  // the edge answers with a redirect to its sign-in page.
  credentials?: 'omit' | 'same-origin';
}

function apiUrl(baseUrl: string | undefined, path: string) {
  if (!baseUrl) throw new Error('The API URL is not configured.');
  const base = new URL(baseUrl);
  if (!['http:', 'https:'].includes(base.protocol)) throw new Error('Invalid API URL.');
  const url = new URL(path, `${base.href.replace(/\/$/, '')}/`);
  // Never send a bearer token to an origin chosen by an endpoint path or redirect.
  if (url.origin !== base.origin) throw new Error('API requests must use the configured origin.');
  return url;
}

const fileTypes = [
  'application/pdf',
  'application/zip',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
];

// `filename*` (RFC 8187) is the name with its diacritics; the API sends it beside the ASCII one.
function fileNameOf(disposition: string | null) {
  const encoded = disposition?.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
  if (!encoded) return null;
  try {
    return decodeURIComponent(encoded);
  } catch {
    return null;
  }
}

// Not the answers the forms handle (validation, conflicts, a missing record), only those
// that mean the service or the session failed.
const reportedStatus = (status: number) => status >= 500 || status === 401 || status === 429;

const clientContractHeader = 'X-Client-Contract';

const uuid = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

export function createApiHttp({
  clientContract,
  onClientOutdated,
  onFailure,
  credentials = 'omit',
}: ApiHttpOptions = {}) {
  function rejected(error: ApiHttpError, method: string | undefined) {
    if (isClientOutdatedError(error)) onClientOutdated?.({ method: method ?? 'GET' });
    return error;
  }

  function reportFailure(
    method: string | undefined,
    url: URL,
    started: number,
    details: FailureDetails
  ) {
    onFailure?.({
      method: method ?? 'GET',
      route: url.pathname.replace(uuid, ':id'),
      duration_ms: Math.round(performance.now() - started),
      ...details,
    });
  }

  async function apiFetch<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
    const { baseUrl, getAccessToken, ...request } = options;
    const url = apiUrl(baseUrl, path);
    request.signal?.throwIfAborted();
    const token = await getAccessToken?.();
    request.signal?.throwIfAborted();
    const headers = new Headers(request.headers);
    headers.set('Accept', 'application/json');
    if (token) headers.set('Authorization', `Bearer ${token}`);
    else headers.delete('Authorization');
    if (clientContract) headers.set(clientContractHeader, clientContract);

    const started = performance.now();
    let response: Response;
    try {
      response = await fetch(url, {
        ...request,
        headers,
        credentials,
        redirect: 'error',
      });
    } catch (error) {
      if (!request.signal?.aborted) {
        reportFailure(request.method, url, started, { kind: 'network', error: String(error) });
      }
      throw error;
    }
    if (reportedStatus(response.status)) {
      reportFailure(request.method, url, started, {
        kind: 'status',
        status: response.status,
        cf_ray: response.headers.get('cf-ray'),
      });
    }
    const type = response.headers.get('Content-Type') ?? '';
    if (response.ok && fileTypes.some((fileType) => type.startsWith(fileType))) {
      const file = await response.blob();
      const name = fileNameOf(response.headers.get('Content-Disposition'));
      return (name ? new File([file], name, { type: file.type }) : file) as T;
    }
    const text = await response.text();
    let body: unknown;
    try {
      body = text ? JSON.parse(text) : undefined;
    } catch {
      if (response.ok) throw new Error('The API returned invalid JSON.');
    }
    if (!response.ok) throw rejected(new ApiHttpError(response.status, body), request.method);
    // Generated types describe the OpenAPI contract; they are not runtime validators.
    return body as T;
  }

  // fetch cannot tell how much of a request body has been sent, so a file goes up through
  // XMLHttpRequest, under the same rules as `apiFetch`.
  async function apiUpload<T>(
    path: string,
    body: Blob,
    options: ApiRequestOptions & { onProgress?: (sent: number, total: number) => void }
  ): Promise<T> {
    const { baseUrl, getAccessToken, signal, onProgress, headers } = options;
    const url = apiUrl(baseUrl, path);
    signal?.throwIfAborted();
    const token = await getAccessToken?.();
    signal?.throwIfAborted();
    const started = performance.now();
    return new Promise<T>((resolve, reject) => {
      const request = new XMLHttpRequest();
      request.open('POST', url);
      new Headers(headers).forEach((value, name) => request.setRequestHeader(name, value));
      request.setRequestHeader('Accept', 'application/json');
      request.setRequestHeader('Content-Type', 'application/octet-stream');
      if (token) request.setRequestHeader('Authorization', `Bearer ${token}`);
      if (clientContract) request.setRequestHeader(clientContractHeader, clientContract);
      request.upload.onprogress = (event) => {
        if (event.lengthComputable) onProgress?.(event.loaded, event.total);
      };
      request.onerror = () => {
        reportFailure('POST', url, started, { kind: 'network', error: 'XMLHttpRequest failed' });
        reject(new TypeError('Failed to upload.'));
      };
      request.onabort = () => reject(signal?.reason ?? new DOMException('Aborted.', 'AbortError'));
      request.onload = () => {
        if (reportedStatus(request.status)) {
          reportFailure('POST', url, started, {
            kind: 'status',
            status: request.status,
            cf_ray: request.getResponseHeader('cf-ray'),
          });
        }
        // XMLHttpRequest follows redirects and cannot refuse them the way fetch does.
        if (request.responseURL && request.responseURL !== url.href) {
          reject(new Error('The API redirected an upload.'));
          return;
        }
        let answer: unknown;
        try {
          answer = request.responseText ? JSON.parse(request.responseText) : undefined;
        } catch {
          if (request.status >= 200 && request.status < 300) {
            reject(new Error('The API returned invalid JSON.'));
            return;
          }
        }
        if (request.status < 200 || request.status >= 300) {
          reject(rejected(new ApiHttpError(request.status, answer), 'POST'));
          return;
        }
        resolve(answer as T);
      };
      signal?.addEventListener('abort', () => request.abort(), { once: true });
      request.send(body);
    });
  }

  return { apiFetch, apiUpload };
}
