/**
 * Server-side route rendering helpers: loader execution, layout flattening
 * and tree composition. Used by the jango request handler.
 */
import { type ComponentFunction, createElement, type VNode } from '@fumaly/jango-core';
import { type RouteContextValue, readable } from './context';
import { createRouteErrorTree, createRouteTree, type RouteView, routePageProps } from './tree';
import type {
  LoaderContext,
  PageMetadata,
  PageModule,
  PageRouteRecord,
  RouteData,
  RouteParams,
  WrapperComponent,
} from './types';

export interface RouteModules {
  pageModule: PageModule;
  layoutModules: Array<Record<string, unknown>>;
  errorModule: Record<string, unknown> | null;
  loadingModule: Record<string, unknown> | null;
  notFoundModule: Record<string, unknown> | null;
}

export interface LoadedRoute {
  modules: RouteModules;
  data: RouteData;
  metadata: PageMetadata | null;
}

function componentOf(module: Record<string, unknown> | null): ComponentFunction | null {
  const candidate = module?.default;
  return typeof candidate === 'function' ? (candidate as ComponentFunction) : null;
}

/** Load the modules for a route record (page, layouts and boundaries). */
export async function loadRouteModules(record: PageRouteRecord): Promise<RouteModules> {
  const [page, ...layoutModules] = await Promise.all([
    record.load(),
    ...record.layoutModules.map((ref) => ref.load()),
  ]);
  const errorModule = record.errorModule !== null ? await record.errorModule.load() : null;
  const loadingModule = record.loadingModule !== null ? await record.loadingModule.load() : null;
  const notFoundModule = record.notFoundModule !== null ? await record.notFoundModule.load() : null;
  return {
    pageModule: page as PageModule,
    layoutModules: layoutModules as Array<Record<string, unknown>>,
    errorModule: (errorModule as Record<string, unknown> | null) ?? null,
    loadingModule: (loadingModule as Record<string, unknown> | null) ?? null,
    notFoundModule: (notFoundModule as Record<string, unknown> | null) ?? null,
  };
}

/**
 * Run the page and layout loaders. Layout loaders run outermost first; the
 * page loader runs last. Loaders run sequentially so a layout can fail fast
 * (for example redirecting before an expensive page query).
 */
export async function runRouteLoaders(
  _record: PageRouteRecord,
  modules: RouteModules,
  context: LoaderContext,
): Promise<RouteData> {
  const layouts: unknown[] = [];
  for (const module of modules.layoutModules) {
    const loader = module.loader;
    layouts.push(
      typeof loader === 'function'
        ? await (loader as (ctx: LoaderContext) => unknown)(context)
        : undefined,
    );
  }
  const pageLoader = modules.pageModule.loader;
  const page =
    typeof pageLoader === 'function'
      ? await (pageLoader as (ctx: LoaderContext) => unknown)(context)
      : undefined;
  return { page, layouts };
}

export interface BuildRouteTreeOptions {
  app: ComponentFunction | null;
  modules: RouteModules;
  /** Route pattern, e.g. `/blog/:slug`. */
  path: string;
  params: RouteParams;
  query: string;
  url: string;
  data: RouteData;
  actionData: unknown;
  status?: number;
  /** Page component override (not-found or loading boundary). */
  pageOverride?: ComponentFunction;
}

/** Build the server tree for a matched route. */
export function buildRouteTree(options: BuildRouteTreeOptions): VNode {
  const { modules } = options;
  const page = (options.pageOverride ??
    (modules.pageModule.default as ComponentFunction | undefined)) as ComponentFunction;
  if (typeof page !== 'function') {
    throw new Error('[jango] The page module must export a component as its default export.');
  }
  const layouts: WrapperComponent[] = [];
  for (const module of modules.layoutModules) {
    const Layout = componentOf(module);
    if (Layout === null) {
      throw new Error('[jango] A layout module must export a component as its default export.');
    }
    layouts.push(Layout as WrapperComponent);
  }
  const view: RouteView = {
    page,
    layouts,
    errorComponent: componentOf(modules.errorModule),
    loadingComponent: componentOf(modules.loadingModule),
  };
  const routeContext: RouteContextValue = {
    path: options.path,
    params: options.params,
    query: Object.fromEntries(
      [...new URLSearchParams(options.query)].map(([key, value]) => [key, value]),
    ),
    status: options.status ?? 200,
    isPending: false,
  };
  const metadata = (modules.pageModule.metadata as PageMetadata | undefined) ?? null;
  return createRouteTree(
    options.app,
    view,
    {
      route: readable(routeContext),
      data: readable(options.data),
      action: readable(options.actionData),
      metadata: readable(metadata),
      navigation: readable({ state: 'idle' as const, path: routeContext.path, method: null }),
    },
    routePageProps(routeContext.path, options.params, options.query, options.url),
    options.pageOverride,
  );
}

/** Build app > layouts > route error component for a failed loader. */
export function buildRouteErrorTree(
  app: ComponentFunction | null,
  modules: RouteModules,
  path: string,
  params: RouteParams,
  query: string,
  url: string,
  error: unknown,
  status = 500,
): VNode | null {
  const ErrorComponent = componentOf(modules.errorModule);
  if (ErrorComponent === null) {
    return null;
  }
  const layouts: WrapperComponent[] = [];
  for (const module of modules.layoutModules) {
    const Layout = componentOf(module);
    if (Layout !== null) {
      layouts.push(Layout as WrapperComponent);
    }
  }
  const routeContext: RouteContextValue = {
    path,
    params,
    query: Object.fromEntries([...new URLSearchParams(query)]),
    status,
    isPending: false,
  };
  return createRouteErrorTree(
    app,
    ErrorComponent,
    layouts,
    {
      route: readable(routeContext),
      data: readable({ page: undefined, layouts: [] }),
      action: readable(undefined),
      metadata: readable(null),
      navigation: readable({ state: 'idle' as const, path, method: null }),
    },
    routePageProps(path, params, query, url),
    error,
  );
}

/** Build a tree for the not-found component of a route, if it has one. */
export function buildNotFoundTree(
  app: ComponentFunction | null,
  modules: RouteModules,
  params: RouteParams,
  query: string,
  url: string,
): VNode | null {
  const component = componentOf(modules.notFoundModule);
  if (component === null) {
    return null;
  }
  const inner = createElement(component, { params, query: new URLSearchParams(query), url });
  return app !== null ? createElement(app, {}, inner) : inner;
}

export type { RouteView };
export { createRouteTree, routePageProps };
