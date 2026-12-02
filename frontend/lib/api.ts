import type { ApiError, FieldError } from './types';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8000';
const API_PREFIX = '/api/v1';

let csrfToken: string | null = null;

export function setCsrfToken(token: string | null) {
  csrfToken = token;
}

export class ApiRequestError extends Error implements ApiError {
  code: string;
  details: unknown;
  status: number;

  constructor(error: ApiError) {
    super(error.message);
    this.name = 'ApiRequestError';
    this.code = error.code;
    this.details = error.details;
    this.status = error.status;
  }

  /** Field errors from a validation response, keyed by field name. */
  get fieldErrors(): Record<string, string> {
    if (!Array.isArray(this.details)) return {};
    const result: Record<string, string> = {};
    for (const item of this.details as FieldError[]) {
      if (item?.field && !(item.field in result))
        result[item.field] = item.message;
    }
    return result;
  }
}

let unauthorizedHandler: (() => void) | null = null;

/** Called when the session is gone and cannot be refreshed. */
export function setUnauthorizedHandler(handler: (() => void) | null) {
  unauthorizedHandler = handler;
}

interface RequestOptions {
  method?: string;
  body?: unknown;
  /** Do not try a token refresh or call the unauthorized handler on 401. */
  skipRefresh?: boolean;
  /** Return the whole response body (message, pagination) instead of `data`. */
  raw?: boolean;
}

interface Envelope {
  message?: string;
  success?: boolean;
  data?: unknown;
  error?: { code?: string; details?: unknown };
}

const UNSAFE = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
// A 401 on these never means "session expired, refresh and retry"
const NO_REFRESH_PATHS = [
  '/auth/login',
  '/auth/register',
  '/auth/refresh',
  '/auth/logout',
];

async function ensureCsrfToken(): Promise<string | null> {
  if (csrfToken) return csrfToken;
  try {
    const res = await fetch(`${API_URL}${API_PREFIX}/auth/csrf`, {
      credentials: 'include',
    });
    const json = (await res.json()) as Envelope;
    csrfToken = (json.data as { csrf_token?: string })?.csrf_token ?? null;
  } catch {
    csrfToken = null;
  }
  return csrfToken;
}

async function send(
  path: string,
  method: string,
  body: unknown,
): Promise<{ res: Response; json: Envelope | null }> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (UNSAFE.has(method)) {
    const token = await ensureCsrfToken();
    if (token) headers['X-CSRF-Token'] = token;
  }

  let res: Response;
  try {
    res = await fetch(`${API_URL}${API_PREFIX}${path}`, {
      method,
      headers,
      credentials: 'include',
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiRequestError({
      message: 'Unable to reach the server. Please try again.',
      code: 'NETWORK_ERROR',
      details: null,
      status: 0,
    });
  }

  let json: Envelope | null = null;
  try {
    json = (await res.json()) as Envelope;
  } catch {
    // non-JSON response
  }
  return { res, json };
}

// Only one refresh at a time: refresh tokens are single-use (rotation), so
// parallel refreshes would trip reuse detection and log the user out.
let refreshing: Promise<boolean> | null = null;

function refreshSession(): Promise<boolean> {
  refreshing ??= (async () => {
    try {
      const { res, json } = await send('/auth/refresh', 'POST', undefined);
      if (res.ok && json?.success) {
        csrfToken = (json.data as { csrf_token?: string }).csrf_token ?? null;
        return true;
      }
      return false;
    } catch {
      return false;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

export async function apiRequest<T>(
  path: string,
  {
    method = 'GET',
    body,
    skipRefresh = false,
    raw = false,
  }: RequestOptions = {},
): Promise<T> {
  let { res, json } = await send(path, method, body);

  const canRefresh =
    !skipRefresh && !NO_REFRESH_PATHS.some((p) => path.startsWith(p));
  if (res.status === 401 && canRefresh) {
    if (await refreshSession()) {
      ({ res, json } = await send(path, method, body));
    }
    if (res.status === 401) unauthorizedHandler?.();
  }

  if (!res.ok || !json || json.success === false) {
    throw new ApiRequestError({
      message: json?.message ?? 'Something went wrong',
      code: json?.error?.code ?? 'UNKNOWN_ERROR',
      details: json?.error?.details ?? null,
      status: res.status,
    });
  }

  // Unwrap: success responses return `data` unless the whole body is wanted
  return (raw ? json : json.data) as T;
}

export const api = {
  get: <T>(path: string, options?: RequestOptions) =>
    apiRequest<T>(path, options),
  post: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    apiRequest<T>(path, { ...options, method: 'POST', body }),
  put: <T>(path: string, body?: unknown) =>
    apiRequest<T>(path, { method: 'PUT', body }),
  patch: <T>(path: string, body?: unknown) =>
    apiRequest<T>(path, { method: 'PATCH', body }),
  delete: <T>(path: string) => apiRequest<T>(path, { method: 'DELETE' }),
};
