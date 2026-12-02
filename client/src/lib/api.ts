import type { ApiErrorShape } from '../types';
import { uid } from './utils';

const GUEST_KEY = 'svasthya.guestId';

export class ApiError extends Error {
  code: string;
  status: number;
  details?: ApiErrorShape['details'];

  constructor(status: number, code: string, message: string, details?: ApiErrorShape['details']) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

let tokenProvider: (() => Promise<string | null>) | null = null;

export function setApiTokenProvider(provider: (() => Promise<string | null>) | null) {
  tokenProvider = provider;
}

export function getOrCreateGuestId(): string {
  const existing = localStorage.getItem(GUEST_KEY);
  if (existing && /^guest_[a-zA-Z0-9-]{8,80}$/.test(existing)) return existing;
  const created = `guest_${uid()}`;
  localStorage.setItem(GUEST_KEY, created);
  return created;
}

export function getGuestId(): string | null {
  return localStorage.getItem(GUEST_KEY);
}

export function clearGuestId() {
  localStorage.removeItem(GUEST_KEY);
}

export async function apiFetch<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    body?: unknown;
    formData?: FormData;
    signal?: AbortSignal;
  } = {},
): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  let token: string | null = null;
  if (tokenProvider) {
    try {
      token = await tokenProvider();
    } catch {
      token = null;
    }
  }
  if (token) headers.Authorization = `Bearer ${token}`;
  else headers['x-guest-id'] = getOrCreateGuestId();

  let body: BodyInit | undefined;
  if (options.formData) {
    body = options.formData;
  } else if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(options.body);
  }

  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method: options.method ?? 'GET',
      headers,
      body,
      signal: options.signal,
    });
  } catch (error) {
    if ((error as Error).name === 'AbortError') throw error;
    throw new ApiError(0, 'NETWORK_ERROR', 'Could not reach the Svasthya server. Check your connection and make sure the API is running.');
  }

  const contentType = response.headers.get('content-type') ?? '';
  const payload = contentType.includes('application/json') ? await response.json().catch(() => ({})) : {};

  if (!response.ok) {
    const error = (payload as { error?: ApiErrorShape }).error;
    throw new ApiError(
      response.status,
      error?.code ?? 'REQUEST_FAILED',
      error?.message ?? `The request failed (${response.status}). Please try again.`,
      error?.details,
    );
  }

  return payload as T;
}

export function apiErrorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error) return error.message;
  return 'Something went wrong. Please try again.';
}
