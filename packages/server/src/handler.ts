/**
 * The exo request pipeline shared by the development server and the
 * production server bundle: static assets, API routes, page rendering,
 * 404/405 handling and safe error responses.
 */
import { createElement } from '@exo-js/core';
import { matchRoute, type PageRouteRecord, type RouteRecord } from '@exo-js/router';
import type { ComponentFunction } from '@exo-js/shared';
import { type ExoMode, normalizeUrlPath } from '@exo-js/shared';
import { type ApiContext, type ApiModule, invokeApiModule } from './api';
import { renderDocument } from './document';
import { apiErrorJson, errorPageHtml, RequestBodyTooLargeError } from './errors';
import { renderToString } from './render';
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
  mode: ExoMode;
  appName: string;
  appDescription: string;
  /** Directory of built client output. Null in dev (the dev server serves it). */
  staticDir: string | null;
  /** Optional custom 404 page route. */
  notFoundRoute: PageRouteRecord | null;
  maxBodyBytes?: number;
  /** Development-only script injected into every page (HMR client). */
  devScriptUrl?: string | null;
  onError?: (error: unknown, request: Request) => void;
}

export type RequestHandler = (request: Request) => Promise<Response>;

const PAGE_ALLOW = 'GET, HEAD, OPTIONS';

export function createRequestHandler(options: HandlerOptions): RequestHandler {
  return async (request: Request): Promise<Response> => {
    try {
      return await handleRequest(request, options);
    } catch (error) {
      return errorResponse(error, request, options);
    }
  };
}

async function handleRequest(request: Request, options: HandlerOptions): Promise<Response> {
  const url = new URL(request.url);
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

  // 2. Route matching.
  const match = matchRoute(options.routes, pathname);
  if (match === null) {
    return notFoundResponse(request, options, url);
  }

  if (match.record.kind === 'api') {
    const module = (await match.record.load()) as ApiModule;
    const ctx: ApiContext = {
      request,
      params: match.params,
      query: url.searchParams,
      url,
    };
    return invokeApiModule(match.record.file, module, method, ctx);
  }

  const pageRecord = match.record;

  if (method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: { Allow: PAGE_ALLOW } });
  }
  if (!isGetLike) {
    return new Response(
      errorPageHtml(405, 'Method Not Allowed', `Method ${method} is not supported for pages.`),
      { status: 405, headers: { 'content-type': 'text/html; charset=utf-8', Allow: PAGE_ALLOW } },
    );
  }

  return renderPageResponse(pageRecord, match.params, url, options);
}

export async function renderPageResponse(
  record: PageRouteRecord,
  params: Record<string, string>,
  url: URL,
  options: HandlerOptions,
  status = 200,
): Promise<Response> {
  const pageModule = (await record.load()) as {
    default?: unknown;
    metadata?: { title?: string; description?: string };
  };
  const Page = pageModule.default;
  if (typeof Page !== 'function') {
    throw new Error(
      `[exo] Page module "${record.file}" must export a component as its default export. Received ${typeof Page}.`,
    );
  }
  if (typeof Page === 'function' && (Page as { __exoElement?: boolean }).__exoElement) {
    throw new Error(
      `[exo] Page module "${record.file}" exported an element as default. Export the component function itself: export default function Page() { ... }`,
    );
  }

  const props = {
    params,
    query: url.searchParams,
    url: url.href,
    route: { path: record.path },
  };
  const tree = createElement(Page as ComponentFunction, props);
  const app = options.app;
  const fullTree = app !== null ? createElement(app, props, tree) : tree;
  const body = renderToString(fullTree);

  const assets = options.assets.pages[record.path] ?? { js: null, css: [] };
  const metadata = pageModule.metadata ?? {};
  const html = renderDocument({
    title: metadata.title ?? options.appName,
    description: metadata.description ?? options.appDescription,
    css: assets.css,
    body,
    script: assets.js,
    devScript: options.devScriptUrl ?? null,
  });

  return new Response(html, {
    status,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-cache',
    },
  });
}

function notFoundResponse(request: Request, options: HandlerOptions, url: URL): Promise<Response> {
  const pathname = normalizeUrlPath(url.pathname);
  if (pathname.startsWith('/api/')) {
    return Promise.resolve(
      new Response(apiErrorJson(`No API route matches ${pathname}.`), {
        status: 404,
        headers: { 'content-type': 'application/json; charset=utf-8' },
      }),
    );
  }
  if (options.notFoundRoute !== null) {
    return renderPageResponse(options.notFoundRoute, {}, url, options, 404).catch(
      (error: unknown) => {
        if (options.onError) {
          options.onError(error, request);
        }
        return builtInNotFound(pathname);
      },
    );
  }
  return Promise.resolve(builtInNotFound(pathname));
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

function errorResponse(error: unknown, request: Request, options: HandlerOptions): Response {
  if (options.onError) {
    options.onError(error, request);
  } else {
    console.error('[exo] Request failed:', error);
  }

  if (error instanceof PathTraversalError) {
    return new Response('Forbidden', { status: 403, headers: { 'content-type': 'text/plain' } });
  }
  if (error instanceof RequestBodyTooLargeError) {
    return new Response(apiErrorJson(error.message), {
      status: 413,
      headers: { 'content-type': 'application/json; charset=utf-8' },
    });
  }

  const url = new URL(request.url);
  const isApi = url.pathname.startsWith('/api/');
  const isDev = options.mode === 'development';
  const message = error instanceof Error ? error.message : String(error);

  if (isApi) {
    return new Response(apiErrorJson(isDev ? message : 'Internal Server Error'), {
      status: 500,
      headers: { 'content-type': 'application/json; charset=utf-8' },
    });
  }

  const stack =
    isDev && error instanceof Error && error.stack !== undefined ? error.stack : undefined;
  return new Response(
    errorPageHtml(
      500,
      'Internal Server Error',
      isDev ? message : 'Something went wrong on our side.',
      stack,
    ),
    { status: 500, headers: { 'content-type': 'text/html; charset=utf-8' } },
  );
}
