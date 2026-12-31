/**
 * The jango request pipeline shared by the development server and the
 * production server bundle.
 *
 * Order:
 * 1. static assets
 * 2. middleware chain
 * 3. `/_jango/data` (client navigation data)
 * 4. `/_jango/actions/<id>` (server actions)
 * 5. file routes (API routes and pages)
 * 6. not-found and error handling
 *
 * All responses pass through the cookie jar so `Set-Cookie` headers written by
 * loaders, actions, API routes and middleware reach the browser.
 */
import {
  type ComponentFunction,
  createElement,
  createHeadCollector,
  type HeadCollector,
  mergeHead,
  type VNode,
} from '@fumaly/jango-core';
import {
  type ApiRouteRecord,
  buildRouteErrorTree,
  buildRouteTree,
  isRedirect,
  loadRouteModules,
  matchRoute,
  type PageMetadata,
  type PageRouteRecord,
  type RouteData,
  type RouteParams,
  type RouteRecord,
  runRouteLoaders,
} from '@fumaly/jango-router/node';
import {
  ACTION_ENDPOINT,
  ACTION_HEADER,
  CSRF_COOKIE,
  DATA_ENDPOINT,
  DATA_HEADER,
  decodePayload,
  encodePayload,
  isNotFound,
  type JangoMode,
  NotFoundError,
  normalizeUrlPath,
  PayloadError,
} from '@fumaly/jango-shared';
import { type ActionRegistry, invokeActionById } from './actions';
import { type ApiContext, type ApiModule, invokeApiModule } from './api';
import { readRequestFormData } from './body';
import { createRequestContext, type JangoRequestContext, runWithRequestContext } from './context';
import { type DocumentState, renderDocument, renderDocumentStream } from './document';
import { apiErrorJson, errorPageHtml, HttpError, RequestBodyTooLargeError } from './errors';
import { composeMiddleware, type Middleware, type MiddlewareContext } from './middleware';
import { renderPageToString, renderToStream } from './render';
import {
  ensureCsrfToken,
  errorBody,
  json,
  publicErrorMessage,
  readSubmittedCsrf,
  validateCsrf,
} from './security';
import { PathTraversalError, resolveStaticFile, staticFileResponse } from './static';

export interface PageAssets {
  js: string | null;
  css: string[];
}

export interface HandlerOptions {
  /** App wrapper module default export, or null for no layout. */
  app: ComponentFunction | null;
  routes: RouteRecord[];
  /** Client asset URLs per route path, from the build manifest. */
  assets: { pages: Record<string, PageAssets> };
  mode: JangoMode;
  appName: string;
  appDescription: string;
  /** Directory of built client output. Null in dev (the dev server serves it). */
  staticDir: string | null;
  /** Not-found route (legacy `404.tsx`). */
  notFoundRoute: PageRouteRecord | null;
  /** Root `not-found.tsx` boundary component for unmatched URLs. */
  notFoundComponent?: { file: string; load: () => Promise<Record<string, unknown>> } | null;
  /** Ordered middleware chain. */
  middleware?: Middleware[];
  /** Server action registry keyed by generated action id. */
  actions?: ActionRegistry;
  /** Authorization/validation hooks for server actions. */
  actionOptions?: {
    authorize?: (id: string, request: Request) => boolean | Promise<boolean>;
    validate?: (id: string, args: unknown[]) => void | Promise<void>;
  };
  /** Request body limit for JSON/action/API requests. */
  maxBodyBytes?: number;
  /** Development-only script injected into every page (HMR client). */
  devScriptUrl?: string | null;
  onError?: (error: unknown, request: Request) => void;
  /** Allow state-changing requests without Origin/Referer (non-browser clients). */
  allowNoOrigin?: boolean;
  /** Emit a nonce-based Content-Security-Policy header. Default false. */
  csp?: boolean;
  /** Stream page HTML as it renders instead of buffering the document. */
  streaming?: boolean;
  lang?: string;
}

export type RequestHandler = (request: Request) => Promise<Response>;

const PAGE_ALLOW = 'GET, HEAD, POST, OPTIONS';
const DEFAULT_MAX_BODY_BYTES = 1024 * 1024;

/** URL-safe random token using Web Crypto (available in Node and edge runtimes). */
function randomToken(bytes: number): string {
  const data = new Uint8Array(bytes);
  globalThis.crypto.getRandomValues(data);
  let binary = '';
  for (const byte of data) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function createRequestHandler(options: HandlerOptions): RequestHandler {
  const pageRoutes = options.routes.filter(
    (route): route is PageRouteRecord => route.kind === 'page',
  );
  const apiRoutes = options.routes.filter((route): route is ApiRouteRecord => route.kind === 'api');
  const middlewares = options.middleware ?? [];
  const maxBodyBytes = options.maxBodyBytes ?? DEFAULT_MAX_BODY_BYTES;

  return async (request: Request): Promise<Response> => {
    let url: URL;
    try {
      url = new URL(request.url);
    } catch {
      return new Response('Bad Request: invalid request URL.', {
        status: 400,
        headers: { 'content-type': 'text/plain; charset=utf-8' },
      });
    }
    const context = createRequestContext(request);
    try {
      const pipeline = composeMiddleware(middlewares, (middlewareContext) =>
        handleCore(middlewareContext, context),
      );
      const middlewareContext: MiddlewareContext = {
        request,
        url,
        cookies: context.cookies,
        locals: context.locals,
      };
      const response = await runWithRequestContext(context, () => pipeline(middlewareContext));
      return withCookies(response, context.cookies);
    } catch (error) {
      const response = await errorResponse(error, request, url, context, options);
      return withCookies(response, context.cookies);
    }
  };

  // -------------------------------------------------------------------------
  // Core pipeline
  // -------------------------------------------------------------------------

  async function handleCore(
    context: MiddlewareContext,
    requestContext: JangoRequestContext,
  ): Promise<Response> {
    const request = context.request;
    const url = context.url;
    const pathname = normalizeUrlPath(url.pathname);
    const method = request.method.toUpperCase();
    const isGetLike = method === 'GET' || method === 'HEAD';

    // 1. Static assets (production: dist/client on disk).
    if (options.staticDir !== null && isGetLike) {
      const file = await resolveStaticFile(options.staticDir, pathname);
      if (file !== null) {
        return staticFileResponse(file, pathname, method === 'HEAD');
      }
    }

    // 2. Client navigation data.
    if (pathname === DATA_ENDPOINT) {
      if (method !== 'GET') {
        return json(
          { error: 'Data requests require GET.' },
          { status: 405, headers: { Allow: 'GET' } },
        );
      }
      requestContext.isDataRequest = true;
      const response = await handleDataRequest(request, url, requestContext, pageRoutes);
      return response;
    }

    // 3. Server actions.
    if (pathname.startsWith(`${ACTION_ENDPOINT}/`)) {
      const id = decodeURIComponent(pathname.slice(ACTION_ENDPOINT.length + 1));
      return invokeActionById(id, {
        registry: options.actions ?? {},
        request,
        cookies: requestContext.cookies,
        mode: options.mode,
        authorize: options.actionOptions?.authorize,
        validate: options.actionOptions?.validate,
        onError: (error, _actionId) => options.onError?.(error, request),
      });
    }

    // 4. Routes.
    const match = matchRoute<RouteRecord>([...pageRoutes, ...apiRoutes], pathname);
    if (match === null) {
      return notFoundResponse(request, url, requestContext);
    }
    requestContext.params = match.params;

    if (match.record.kind === 'api') {
      const module = (await match.record.load()) as ApiModule;
      const apiContext: ApiContext = {
        request,
        params: match.params,
        query: url.searchParams,
        url,
        context: requestContext,
      };
      return invokeApiModule(match.record.file, module, method, apiContext);
    }

    const record = match.record;
    if (method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: { Allow: PAGE_ALLOW } });
    }
    if (isGetLike) {
      return renderPageResponse(record, match.params, url, requestContext, request, {
        status: 200,
      });
    }
    if (method === 'POST') {
      return handlePageAction(record, match.params, url, requestContext, request);
    }
    return pageMethodNotAllowed(method);
  }

  // -------------------------------------------------------------------------
  // Data endpoint
  // -------------------------------------------------------------------------

  async function handleDataRequest(
    request: Request,
    url: URL,
    _context: JangoRequestContext,
    pageRoutes: PageRouteRecord[],
  ): Promise<Response> {
    if (request.headers.get(DATA_HEADER) === null) {
      return json(
        { error: 'Data requests must include the x-jango-data header.' },
        { status: 400 },
      );
    }
    const targetRaw = url.searchParams.get('path') ?? '/';
    let target: URL;
    try {
      target = new URL(targetRaw, url.origin);
    } catch {
      return json({ error: 'Invalid data path.' }, { status: 400 });
    }
    if (target.origin !== url.origin) {
      return json({ error: 'Data paths must be same-origin.' }, { status: 400 });
    }
    const pathname = normalizeUrlPath(target.pathname);
    const match = matchRoute(pageRoutes, pathname);
    if (match === null) {
      const payload = {
        path: pathname,
        params: {},
        query: Object.fromEntries(target.searchParams),
        status: 404,
        data: { page: undefined, layouts: [] },
        actionData: null,
        metadata: null,
      };
      return json(encodePayload(payload), { status: 200 });
    }
    const record = match.record;
    try {
      const modules = await loadRouteModules(record);
      const data = await runRouteLoaders(record, modules, {
        params: match.params,
        query: target.searchParams,
        request,
        url: target,
      });
      const metadata = (modules.pageModule.metadata as PageMetadata | undefined) ?? null;
      const payload = {
        path: pathname,
        params: match.params,
        query: Object.fromEntries(target.searchParams),
        status: 200,
        data,
        actionData: null,
        metadata,
      };
      return json(encodePayload(payload), { status: 200 });
    } catch (error) {
      if (isRedirect(error)) {
        return json(encodePayload({ redirect: error.location, status: error.status }), {
          status: 200,
        });
      }
      if (error instanceof HttpError) {
        return json(encodePayload({ error: error.message, status: error.status }), {
          status: error.status,
        });
      }
      if (isNotFound(error)) {
        return json(
          encodePayload({
            path: pathname,
            params: match.params,
            query: Object.fromEntries(target.searchParams),
            status: 404,
            data: { page: undefined, layouts: [] },
            actionData: null,
            metadata: null,
          }),
          { status: 404 },
        );
      }
      throw error;
    }
  }

  // -------------------------------------------------------------------------
  // Pages
  // -------------------------------------------------------------------------

  async function renderPageResponse(
    record: PageRouteRecord,
    params: RouteParams,
    url: URL,
    context: JangoRequestContext,
    request: Request,
    pageOptions: { status: number; actionData?: unknown; pageOverride?: ComponentFunction },
  ): Promise<Response> {
    const modules = await loadRouteModules(record);
    let data: RouteData = { page: undefined, layouts: [] };
    try {
      data = await runRouteLoaders(record, modules, {
        params,
        query: url.searchParams,
        request,
        url,
      });
    } catch (error) {
      if (isRedirect(error)) {
        return redirectResponse(error.location, error.status, false);
      }
      if (isNotFound(error) || (error instanceof HttpError && error.status === 404)) {
        return await notFoundResponse(request, url, context);
      }
      if (error instanceof HttpError) {
        return httpErrorResponse(error, request, url, options);
      }
      const errorTree = buildRouteErrorTree(
        options.app,
        modules,
        record.path,
        params,
        url.search,
        url.href,
        error,
        500,
      );
      if (errorTree !== null) {
        return renderHtmlResponse(errorTree, record, url, context, request, {
          status: 500,
          data,
          actionData: undefined,
          metadata: (modules.pageModule.metadata as PageMetadata | undefined) ?? null,
        });
      }
      throw error;
    }

    const tree = buildRouteTree({
      app: options.app,
      modules,
      path: record.path,
      params,
      query: url.search,
      url: url.href,
      data,
      actionData: pageOptions.actionData,
      status: pageOptions.status,
      pageOverride: pageOptions.pageOverride,
    });
    return renderHtmlResponse(tree, record, url, context, request, {
      status: pageOptions.status,
      data,
      actionData: pageOptions.actionData,
      metadata: (modules.pageModule.metadata as PageMetadata | undefined) ?? null,
    });
  }

  async function renderHtmlResponse(
    tree: VNode,
    record: PageRouteRecord,
    url: URL,
    context: JangoRequestContext,
    _request: Request,
    pageOptions: {
      status: number;
      data: RouteData;
      actionData: unknown;
      metadata: PageMetadata | null;
    },
  ): Promise<Response> {
    const metadata = pageOptions.metadata;
    const head = {
      title: metadata?.title ?? options.appName,
      description: metadata?.description ?? options.appDescription,
    };
    ensureCsrfToken(context.cookies, url.protocol === 'https:');
    const assets = options.assets.pages[record.path] ?? { js: null, css: [] };
    const state: DocumentState = {
      path: normalizeUrlPath(url.pathname),
      params: context.params,
      query: Object.fromEntries(url.searchParams),
      status: pageOptions.status,
      data: encodePayload(pageOptions.data) as unknown as RouteData,
      actionData: encodePayload(pageOptions.actionData) as unknown,
      metadata,
    };
    const nonce = options.csp === true ? randomToken(16) : null;
    const headers = htmlHeaders(options.mode, nonce);

    if (options.streaming === true) {
      // Streaming cannot wait for useHead() values collected during render, so
      // the document head is built from the route metadata instead.
      const parts = renderDocumentStream({
        title: options.appName,
        description: options.appDescription,
        css: assets.css,
        script: assets.js,
        devScript: options.devScriptUrl ?? null,
        head: metadataHeadCollector(head),
        state,
        nonce,
        lang: options.lang,
      });
      const encoder = new TextEncoder();
      const body = renderToStream(tree);
      const stream = new ReadableStream<Uint8Array>({
        async start(controller) {
          controller.enqueue(encoder.encode(parts.prefix));
          const reader = body.getReader();
          try {
            for (;;) {
              const { done, value } = await reader.read();
              if (done) {
                break;
              }
              controller.enqueue(value);
            }
            controller.enqueue(encoder.encode(parts.suffix));
            controller.close();
          } catch (error) {
            controller.error(error);
          }
        },
        cancel(reason) {
          void body.cancel(reason);
        },
      });
      return new Response(stream, { status: pageOptions.status, headers });
    }

    const rendered = await renderPageToString(tree, { head });
    const html = renderDocument({
      title: options.appName,
      description: options.appDescription,
      css: assets.css,
      body: rendered.html,
      script: assets.js,
      devScript: options.devScriptUrl ?? null,
      head: rendered.head,
      state,
      nonce,
      lang: options.lang,
    });
    return new Response(html, { status: pageOptions.status, headers });
  }

  // -------------------------------------------------------------------------
  // Page actions
  // -------------------------------------------------------------------------

  async function handlePageAction(
    record: PageRouteRecord,
    params: RouteParams,
    url: URL,
    context: JangoRequestContext,
    request: Request,
  ): Promise<Response> {
    const wantsJson = request.headers.get(ACTION_HEADER) === '1';
    const modules = await loadRouteModules(record);
    const action = modules.pageModule.action;
    if (typeof action !== 'function') {
      if (wantsJson) {
        return json({ error: 'This route does not define an action.' }, { status: 405 });
      }
      return pageMethodNotAllowed(request.method);
    }

    let formData: FormData;
    try {
      // The limit applies here too: a page form POST is an untrusted body.
      formData = await readRequestFormData(request, maxBodyBytes);
    } catch (error) {
      if (error instanceof RequestBodyTooLargeError) {
        return wantsJson
          ? json(errorBody(error.message, 'BODY_TOO_LARGE'), { status: 413 })
          : new Response(error.message, {
              status: 413,
              headers: { 'content-type': 'text/plain; charset=utf-8' },
            });
      }
      return wantsJson
        ? json({ error: 'Request body must be form data.' }, { status: 400 })
        : new Response(null, { status: 400 });
    }

    const cookieToken = context.cookies.get(CSRF_COOKIE);
    if (wantsJson && cookieToken === undefined) {
      // A JSON action call must double-submit the CSRF cookie; without the
      // cookie the token check would have nothing to compare against.
      return json(errorBody('Missing CSRF cookie. Reload the page first.', 'CSRF_MISSING'), {
        status: 403,
      });
    }
    const csrfFailure = validateCsrf(request, {
      allowNoOrigin: options.allowNoOrigin === true,
      ...(wantsJson ? { token: cookieToken, submitted: readSubmittedCsrf(request, formData) } : {}),
    });
    if (csrfFailure !== null) {
      return wantsJson
        ? json({ error: csrfFailure, code: 'CSRF_FAILED' }, { status: 403 })
        : new Response(csrfFailure, { status: 403, headers: { 'content-type': 'text/plain' } });
    }

    let result: unknown;
    try {
      result = await action({
        params,
        query: url.searchParams,
        request,
        url,
        formData,
      });
    } catch (error) {
      if (isRedirect(error)) {
        return redirectResponse(error.location, error.status, wantsJson);
      }
      if (isNotFound(error) || (error instanceof HttpError && error.status === 404)) {
        return await notFoundResponse(request, url, context);
      }
      if (error instanceof HttpError) {
        return httpErrorResponse(error, request, url, options);
      }
      if (error instanceof PayloadError) {
        return wantsJson
          ? json({ error: error.message, code: 'INVALID_PAYLOAD' }, { status: 400 })
          : new Response(null, { status: 400 });
      }
      throw error;
    }

    if (result instanceof Response) {
      return result;
    }

    if (wantsJson) {
      try {
        const data = await runRouteLoaders(record, modules, {
          params,
          query: url.searchParams,
          request,
          url,
        });
        const metadata = (modules.pageModule.metadata as PageMetadata | undefined) ?? null;
        const payload = {
          path: normalizeUrlPath(url.pathname),
          params,
          query: Object.fromEntries(url.searchParams),
          status: 200,
          data,
          actionData: result ?? null,
          metadata,
        };
        return json(encodePayload(payload), { status: 200 });
      } catch (error) {
        if (isRedirect(error)) {
          return json(encodePayload({ redirect: error.location, status: error.status }), {
            status: 200,
          });
        }
        throw error;
      }
    }

    return renderPageResponse(record, params, url, context, request, {
      status: 200,
      actionData: result ?? null,
    });
  }

  // -------------------------------------------------------------------------
  // Not found
  // -------------------------------------------------------------------------

  async function notFoundResponse(
    request: Request,
    url: URL,
    context: JangoRequestContext,
  ): Promise<Response> {
    const pathname = normalizeUrlPath(url.pathname);
    const isData = request.headers.get(DATA_HEADER) !== null;
    if (pathname.startsWith('/api/')) {
      return new Response(apiErrorJson(`No API route matches ${pathname}.`), {
        status: 404,
        headers: { 'content-type': 'application/json; charset=utf-8' },
      });
    }
    if (isData) {
      return json(
        encodePayload({
          path: pathname,
          params: {},
          query: Object.fromEntries(url.searchParams),
          status: 404,
          data: { page: undefined, layouts: [] },
          actionData: null,
          metadata: null,
        }),
        { status: 200 },
      );
    }
    const notFound = options.notFoundRoute;
    if (notFound !== null) {
      try {
        return await renderPageResponse(notFound, {}, url, context, request, { status: 404 });
      } catch (error) {
        options.onError?.(error, request);
      }
    }
    if (options.notFoundComponent != null) {
      try {
        const module = await options.notFoundComponent.load();
        const Component = module.default;
        if (typeof Component === 'function') {
          const tree =
            options.app !== null
              ? createElement(options.app, {}, createElement(Component as ComponentFunction, {}))
              : createElement(Component as ComponentFunction, {});
          const firstPage = pageRoutes[0];
          const assetsRecord =
            firstPage !== undefined ? options.assets.pages[firstPage.path] : undefined;
          return renderNotFoundTree(
            tree,
            pathname,
            url,
            context,
            assetsRecord ?? { js: null, css: [] },
          );
        }
      } catch (error) {
        options.onError?.(error, request);
      }
    }
    return builtInNotFound(pathname);
  }

  async function renderNotFoundTree(
    tree: VNode,
    pathname: string,
    url: URL,
    context: JangoRequestContext,
    assets: PageAssets,
  ): Promise<Response> {
    const rendered = await renderPageToString(tree, {
      head: { title: options.appName, description: options.appDescription },
    });
    ensureCsrfToken(context.cookies, url.protocol === 'https:');
    return new Response(
      renderDocument({
        title: options.appName,
        description: options.appDescription,
        css: assets.css,
        body: rendered.html,
        script: assets.js,
        devScript: options.devScriptUrl ?? null,
        head: rendered.head,
        state: {
          path: pathname,
          params: {},
          query: Object.fromEntries(url.searchParams),
          status: 404,
          data: { page: undefined, layouts: [] },
          actionData: null,
          metadata: null,
        },
        nonce: null,
        lang: options.lang,
      }),
      {
        status: 404,
        headers: {
          'content-type': 'text/html; charset=utf-8',
          'cache-control': 'no-store',
          'x-content-type-options': 'nosniff',
        },
      },
    );
  }

  function builtInNotFound(pathname: string): Response {
    return new Response(
      errorPageHtml(
        404,
        'Page not found',
        `No page matches ${pathname}. Create src/pages${pathname === '/' ? '/index' : pathname}.tsx to add one.`,
      ),
      { status: 404, headers: { 'content-type': 'text/html; charset=utf-8' } },
    );
  }

  function pageMethodNotAllowed(method: string): Response {
    return new Response(
      errorPageHtml(405, 'Method Not Allowed', `Method ${method} is not supported for pages.`),
      { status: 405, headers: { 'content-type': 'text/html; charset=utf-8', Allow: PAGE_ALLOW } },
    );
  }

  function redirectResponse(location: string, status: number, wantsJson: boolean): Response {
    if (wantsJson) {
      return json(encodePayload({ redirect: location, status }), { status: 200 });
    }
    return new Response(null, { status, headers: { location } });
  }
}

// ---------------------------------------------------------------------------
// Response helpers
// ---------------------------------------------------------------------------
function htmlHeaders(mode: JangoMode, nonce: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    'content-type': 'text/html; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'strict-origin-when-cross-origin',
    'x-frame-options': 'SAMEORIGIN',
  };
  if (nonce !== null) {
    headers['content-security-policy'] = [
      "default-src 'self'",
      `script-src 'self' 'nonce-${nonce}'`,
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data:",
      "font-src 'self' data:",
      `connect-src 'self'${mode === 'development' ? ' ws: wss:' : ''}`,
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join('; ');
  }
  return headers;
}

function metadataHeadCollector(head: {
  title?: string | undefined;
  description?: string | undefined;
}): HeadCollector {
  const collector = createHeadCollector();
  mergeHead(collector, head);
  return collector;
}

function withCookies(response: Response, cookies: { setCookieHeaders(): string[] }): Response {
  const headers = cookies.setCookieHeaders();
  if (headers.length === 0) {
    return response;
  }
  const merged = new Headers(response.headers);
  for (const header of headers) {
    merged.append('set-cookie', header);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers: merged,
  });
}

function wantsJsonResponse(request: Request, url: URL): boolean {
  if (request.headers.get(ACTION_HEADER) === '1') {
    return true;
  }
  if (request.headers.get(DATA_HEADER) !== null) {
    return true;
  }
  if (url.pathname.startsWith('/api/')) {
    return true;
  }
  if (url.pathname.startsWith(`${ACTION_ENDPOINT}/`)) {
    return true;
  }
  return (request.headers.get('accept') ?? '').includes('application/json');
}

async function errorResponse(
  error: unknown,
  request: Request,
  url: URL,
  context: JangoRequestContext,
  options: HandlerOptions,
): Promise<Response> {
  if (isRedirect(error)) {
    const wantsJson = wantsJsonResponse(request, url);
    if (wantsJson) {
      return json(encodePayload({ redirect: error.location, status: error.status }), {
        status: 200,
      });
    }
    return new Response(null, { status: error.status, headers: { location: error.location } });
  }

  const status =
    error instanceof HttpError
      ? error.status
      : error instanceof NotFoundError || isNotFound(error)
        ? 404
        : error instanceof PayloadError
          ? 400
          : error instanceof RequestBodyTooLargeError
            ? 413
            : error instanceof PathTraversalError
              ? 403
              : 500;

  // Client errors are part of normal operation; only server failures are
  // reported to the configured error handler (or the console by default).
  if (status >= 500) {
    if (options.onError !== undefined) {
      options.onError(error, request);
    } else {
      console.error('[jango] Request failed:', error);
    }
  }

  if (error instanceof PathTraversalError) {
    return new Response('Forbidden', { status: 403, headers: { 'content-type': 'text/plain' } });
  }
  if (error instanceof RequestBodyTooLargeError) {
    return json({ error: error.message }, { status: 413 });
  }

  const isApi = url.pathname.startsWith('/api/') || url.pathname.startsWith(`${ACTION_ENDPOINT}/`);
  const isData = request.headers.get(DATA_HEADER) !== null;
  const isAction = request.headers.get(ACTION_HEADER) === '1';
  const message = publicErrorMessage(error, options.mode);

  if (isApi || isData || isAction) {
    return json(encodePayload({ error: message, status }), { status });
  }

  const stack = options.mode === 'development' && error instanceof Error ? error.stack : undefined;
  void context;
  return new Response(
    errorPageHtml(
      status,
      status === 500 ? 'Internal Server Error' : 'Request failed',
      options.mode === 'development' ? message : 'Something went wrong on our side.',
      stack,
    ),
    { status, headers: { 'content-type': 'text/html; charset=utf-8' } },
  );
}

function httpErrorResponse(
  error: HttpError,
  request: Request,
  url: URL,
  _options: HandlerOptions,
): Response {
  if (wantsJsonResponse(request, url)) {
    return json(encodePayload({ error: error.message, status: error.status }), {
      status: error.status,
    });
  }
  return new Response(errorPageHtml(error.status, 'Request failed', error.message), {
    status: error.status,
    headers: { 'content-type': 'text/html; charset=utf-8' },
  });
}

export { decodePayload };
