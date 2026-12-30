/**
 * Per-request server context.
 *
 * The context is exposed through AsyncLocalStorage so loaders, actions and
 * API handlers can call `getRequestContext()` without threading arguments
 * through every function.
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import type { RouteParams } from '@fumaly/jango-router';
import { type CookieJar, CookieJar as CookieJarClass } from './cookies';

export interface JangoRequestContext {
  request: Request;
  url: URL;
  /** Matched route params (empty for middleware/static requests). */
  params: RouteParams;
  cookies: CookieJar;
  /** Free-form per-request storage for middleware and application code. */
  locals: Map<string, unknown>;
  /** True while rendering the client-side data endpoint. */
  isDataRequest: boolean;
}

const storage = new AsyncLocalStorage<JangoRequestContext>();

/** Run `fn` with the given request context active. */
export function runWithRequestContext<T>(context: JangoRequestContext, fn: () => T): T {
  return storage.run(context, fn);
}

/** The active request context. Throws outside of a request. */
export function getRequestContext(): JangoRequestContext {
  const context = storage.getStore();
  if (context === undefined) {
    throw new Error(
      '[jango] getRequestContext() was called outside of a request. It is only available in loaders, actions, API routes and middleware.',
    );
  }
  return context;
}

/** The active request context, or null outside of a request. */
export function tryGetRequestContext(): JangoRequestContext | null {
  return storage.getStore() ?? null;
}

/** Create a context for a request with a cookie jar seeded from the header. */
export function createRequestContext(
  request: Request,
  params: RouteParams = {},
): JangoRequestContext {
  const url = new URL(request.url);
  const cookies = new CookieJarClass(request.headers.get('cookie'), {
    secure: url.protocol === 'https:',
  });
  return {
    request,
    url,
    params,
    cookies,
    locals: new Map(),
    isDataRequest: false,
  };
}
