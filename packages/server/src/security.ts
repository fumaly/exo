/**
 * Security primitives: CSRF protection, origin checks, response helpers and
 * safe JSON/HTML output.
 */
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { CSRF_COOKIE, CSRF_FIELD, CSRF_HEADER, type JangoMode } from '@fumaly/jango-shared';
import type { CookieJar } from './cookies';

/** Generate a random, URL-safe CSRF token. */
export function createCsrfToken(): string {
  return randomBytes(32).toString('base64url');
}

/**
 * Ensure the request has a CSRF cookie and return its value. The cookie is
 * client-readable because the double-submit check needs the value in JS.
 */
export function ensureCsrfToken(cookies: CookieJar, secure: boolean): string {
  const existing = cookies.get(CSRF_COOKIE);
  if (existing !== undefined && existing.length >= 16) {
    return existing;
  }
  const token = createCsrfToken();
  cookies.setClientReadable(CSRF_COOKIE, token, {
    path: '/',
    sameSite: 'Lax',
    secure,
    maxAge: 60 * 60 * 24 * 7,
  });
  return token;
}

/** Constant-time string comparison. */
export function safeEqual(a: string, b: string): boolean {
  const bufferA = Buffer.from(a);
  const bufferB = Buffer.from(b);
  if (bufferA.length !== bufferB.length) {
    return false;
  }
  return timingSafeEqual(bufferA, bufferB);
}

function hostOf(value: string): string | null {
  try {
    return new URL(value).host;
  } catch {
    return null;
  }
}

export interface CsrfValidationOptions {
  /** Allow requests with no Origin/Referer (non-browser clients). Default false. */
  allowNoOrigin?: boolean;
  /** Required token (omit to disable the double-submit check). */
  token?: string;
  /** Token supplied by the client (header or form field). */
  submitted?: string | null;
}

/**
 * Validate a state-changing request.
 *
 * 1. `Origin` (or `Referer`) must match the request host unless
 *    `allowNoOrigin` is enabled. This blocks classic cross-site form posts.
 * 2. When `token` is provided, the submitted value must match it
 *    (double-submit cookie), blocking JSON requests that bypass CORS.
 */
export function validateCsrf(request: Request, options: CsrfValidationOptions = {}): string | null {
  const url = new URL(request.url);
  const origin = request.headers.get('origin');
  const referer = request.headers.get('referer');

  if (origin === null && referer === null) {
    if (options.allowNoOrigin !== true) {
      return 'Missing Origin/Referer header on a state-changing request.';
    }
  } else {
    const host = origin !== null ? hostOf(origin) : hostOf(referer ?? '');
    if (host === null || host !== url.host) {
      return 'Cross-origin state-changing request rejected.';
    }
  }

  if (options.token !== undefined) {
    if (options.submitted === null || options.submitted === undefined) {
      return 'Missing CSRF token.';
    }
    if (!safeEqual(options.submitted, options.token)) {
      return 'Invalid CSRF token.';
    }
  }
  return null;
}

/** Extract the CSRF token from a header or form field. */
export function readSubmittedCsrf(request: Request, formData?: FormData | null): string | null {
  const header = request.headers.get(CSRF_HEADER);
  if (header !== null && header !== '') {
    return header;
  }
  if (formData !== undefined && formData !== null) {
    const field = formData.get(CSRF_FIELD);
    if (typeof field === 'string' && field !== '') {
      return field;
    }
  }
  return null;
}

/** JSON response helper. */
export function json(data: unknown, init: ResponseInit = {}): Response {
  const headers = new Headers(init.headers);
  if (!headers.has('content-type')) {
    headers.set('content-type', 'application/json; charset=utf-8');
  }
  return new Response(JSON.stringify(data), { ...init, headers });
}

/** Text response helper. */
export function text(body: string, init: ResponseInit = {}): Response {
  const headers = new Headers(init.headers);
  if (!headers.has('content-type')) {
    headers.set('content-type', 'text/plain; charset=utf-8');
  }
  return new Response(body, { ...init, headers });
}

/** Plain-object error body. */
export function errorBody(message: string, code?: string): { error: string; code?: string } {
  return code === undefined ? { error: message } : { error: message, code };
}

/**
 * Error message for a response: full details in development, generic in
 * production so internals never leak.
 */
export function publicErrorMessage(error: unknown, mode: JangoMode): string {
  if (mode === 'development') {
    return error instanceof Error ? error.message : String(error);
  }
  return 'Internal Server Error';
}
