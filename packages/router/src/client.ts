/**
 * The jango client router.
 *
 * - matches the same route pattern as the server
 * - fetches route data from `/_jango/data?path=…` and caches it
 * - patches the DOM through `RouterRoot` (nested layouts stay mounted)
 * - submits forms to page actions and follows redirects
 *
 * Data cache semantics: results are cached per path+query for `staleTime`
 * milliseconds (default 30s). `revalidate()` clears cached entries; the next
 * navigation or `refresh()` refetches.
 */

import type { ComponentFunction } from '@fumaly/jango-core';
import {
  applyHeadCollector,
  component,
  createElement,
  type Props,
  type RenderResult,
  type State,
  state,
} from '@fumaly/jango-core';
import { decodePayloadJson, encodePayloadJson } from '@fumaly/jango-shared';
import {
  type NavigationState,
  type Readable,
  type RouteContextValue,
  signalReadable,
} from './context';
import { matchRoute } from './match';
import { isRedirect, RedirectError } from './redirect';
import { createRouteTree, type RouteView, routePageProps } from './tree';
import type { PageMetadata, RouteData, RouteParams, WrapperComponent } from './types';

export interface ClientRouteModule {
  default?: unknown;
  metadata?: PageMetadata;
  ErrorComponent?: ComponentFunction;
  LoadingComponent?: ComponentFunction;
}

export interface ClientRoute {
  kind: 'page';
  path: string;
  segments: string[];
  /** Loader-boundary components, resolved when the route is loaded. */
  layouts: WrapperComponent[];
  loadPage: () => Promise<ClientRouteModule>;
  loadError?: () => Promise<ClientRouteModule>;
  loadLoading?: () => Promise<ClientRouteModule>;
  /** Modules already available (the hydrated route). */
  initialModule?: ClientRouteModule;
  initialErrorModule?: ClientRouteModule | null;
  initialLoadingModule?: ClientRouteModule | null;
}

export interface InitialRoute {
  path: string;
  params: RouteParams;
  query: Record<string, string>;
  data: RouteData;
  actionData: unknown;
  metadata: PageMetadata | null;
  status: number;
}

export interface ClientRouterOptions {
  routes: ClientRoute[];
  app: WrapperComponent | null;
  initial: InitialRoute;
  /** Data endpoint. Default: `/_jango/data`. */
  dataEndpoint?: string;
  /** Milliseconds a cached loader result stays fresh. Default: 30000. */
  staleTime?: number;
  fetcher?: typeof fetch;
  /** Rendered (inside the app shell) for 404 data responses. */
  notFoundComponent?: ComponentFunction | null;
  /** Document title fallback for pages without metadata. */
  appName?: string;
  /** Document description fallback for pages without metadata. */
  appDescription?: string;
  /** Called for navigation errors without a route error component. */
  onError?: (error: unknown) => void;
}

type LoadedView = RouteView & { metadata: PageMetadata | null };

export interface RouterSnapshot {
  status: 'idle' | 'loading' | 'error';
  current: LoadedView;
  pending: LoadedView | null;
  error: unknown;
}

interface CacheEntry {
  data: RouteData;
  actionData: unknown;
  metadata: PageMetadata | null;
  params: RouteParams;
  query: Record<string, string>;
  status: number;
  time: number;
}

export interface DataResponse {
  path: string;
  params: RouteParams;
  query: Record<string, string>;
  status: number;
  data: RouteData;
  actionData: unknown;
  metadata: PageMetadata | null;
  redirect?: string;
}

export interface NavigateOptions {
  replace?: boolean;
  /** Skip the data cache. */
  fresh?: boolean;
}

export interface SubmitOptions {
  method?: string;
  action?: string;
  replace?: boolean;
}

const DEFAULT_STALE_TIME = 30_000;

export function readCookie(name: string, cookieSource?: string): string | null {
  const source = cookieSource ?? (typeof document !== 'undefined' ? document.cookie : '');
  for (const part of source.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) {
      return decodeURIComponent(rest.join('='));
    }
  }
  return null;
}

export class Router {
  readonly routes: ClientRoute[];
  readonly app: WrapperComponent | null;
  readonly snapshot: State<RouterSnapshot>;
  readonly route: State<RouteContextValue>;
  readonly data: State<RouteData>;
  readonly action: State<unknown>;
  readonly metadata: State<PageMetadata | null>;
  readonly navigation: State<NavigationState>;
  readonly notFoundComponent: ComponentFunction | null;
  private readonly appName: string | undefined;
  private readonly appDescription: string | undefined;
  /** Incremented per navigation so late responses from older navigations are dropped. */
  private navigationToken = 0;
  private readonly dataEndpoint: string;
  private readonly staleTime: number;
  private readonly fetcher: typeof fetch;
  private readonly onError: ((error: unknown) => void) | null;
  private readonly cache = new Map<string, CacheEntry>();
  private readonly inFlight = new Map<string, Promise<DataResponse>>();
  private readonly popStateHandler: () => void;
  private destroyed = false;

  constructor(options: ClientRouterOptions) {
    this.routes = options.routes;
    this.app = options.app;
    this.dataEndpoint = options.dataEndpoint ?? '/_jango/data';
    this.staleTime = options.staleTime ?? DEFAULT_STALE_TIME;
    this.fetcher = options.fetcher ?? ((...args) => fetch(...args));
    this.notFoundComponent = options.notFoundComponent ?? null;
    this.appName = options.appName;
    this.appDescription = options.appDescription;
    this.onError = options.onError ?? null;

    const initialView = resolveInitialView(options.routes, options.initial, this.notFoundComponent);
    this.snapshot = state<RouterSnapshot>({
      status: 'idle',
      current: initialView,
      pending: null,
      error: null,
    });
    this.route = state<RouteContextValue>({
      path: options.initial.path,
      params: options.initial.params,
      query: options.initial.query,
      status: options.initial.status,
      isPending: false,
    });
    this.data = state<RouteData>(options.initial.data);
    this.action = state<unknown>(options.initial.actionData);
    this.metadata = state<PageMetadata | null>(options.initial.metadata);
    this.navigation = state<NavigationState>({
      state: 'idle',
      path: options.initial.path,
      method: null,
    });
    this.cache.set(initialKey(options.initial), {
      data: options.initial.data,
      actionData: options.initial.actionData,
      metadata: options.initial.metadata,
      params: options.initial.params,
      query: options.initial.query,
      status: options.initial.status,
      time: Date.now(),
    });

    this.popStateHandler = () => {
      void this.applyLocation({ replace: true, fromPop: true });
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('popstate', this.popStateHandler);
    }
  }

  /** The view currently rendered by RouterRoot. */
  currentView(): { view: LoadedView; pageOverride: ComponentFunction | null } {
    const snapshot = this.snapshot.value;
    if (snapshot.status === 'error') {
      return { view: snapshot.current, pageOverride: null };
    }
    if (snapshot.pending !== null && snapshot.pending.loadingComponent !== null) {
      return { view: snapshot.pending, pageOverride: snapshot.pending.loadingComponent };
    }
    return { view: snapshot.current, pageOverride: null };
  }

  /** Navigate to a URL within the app. */
  async navigate(to: string, options: NavigateOptions = {}): Promise<void> {
    if (this.destroyed) {
      return;
    }
    if (typeof window === 'undefined') {
      return;
    }
    const url = new URL(to, window.location.href);
    if (url.origin !== window.location.origin) {
      window.location.assign(url.href);
      return;
    }
    const route = this.findRoute(url.pathname);
    if (route === null) {
      // Unknown route: let the server render its not-found page.
      window.location.assign(url.href);
      return;
    }
    const key = `${url.pathname}${url.search}`;
    if (!options.replace) {
      window.history.pushState({ jango: true }, '', key);
    } else {
      window.history.replaceState({ jango: true }, '', key);
    }
    await this.loadRoute(route, key, { fresh: options.fresh === true });
  }

  /** Replace the route's action data (used after a direct server action call). */
  setActionData(value: unknown): void {
    this.action.value = value;
  }

  /** Reload data for the current URL. */
  async refresh(): Promise<void> {
    await this.applyLocation({ replace: true, fresh: true, fromPop: true });
  }

  /** Drop cached data, optionally only for paths starting with `prefix`. */
  revalidate(prefix?: string): void {
    if (prefix === undefined) {
      this.cache.clear();
      return;
    }
    for (const key of [...this.cache.keys()]) {
      if (key.startsWith(prefix)) {
        this.cache.delete(key);
      }
    }
  }

  /** Load modules and data for a URL without navigating. */
  async prefetch(to: string): Promise<void> {
    const url = new URL(to, window.location.href);
    const route = this.findRoute(url.pathname);
    if (route === null) {
      return;
    }
    const key = `${url.pathname}${url.search}`;
    try {
      await Promise.all([this.loadView(route), this.fetchData(key)]);
    } catch {
      // Prefetch failures are silent; navigation will surface real errors.
    }
  }

  /** Submit a form to the page action for a URL. */
  async submit(formData: FormData, options: SubmitOptions = {}): Promise<DataResponse> {
    const url = new URL(options.action ?? window.location.pathname, window.location.href);
    const method = (options.method ?? 'post').toUpperCase();
    if (method === 'GET' || method === 'HEAD') {
      // A GET form submission is a navigation: the fields become the query
      // string and no request body is sent (GET requests cannot have one).
      for (const key of new Set(formData.keys())) {
        for (const value of formData.getAll(key)) {
          if (typeof value === 'string') {
            url.searchParams.append(key, value);
          }
        }
      }
      await this.navigate(`${url.pathname}${url.search}`, { replace: options.replace });
      const cached = this.cache.get(`${url.pathname}${url.search}`);
      if (cached !== undefined) {
        return {
          path: url.pathname,
          params: cached.params,
          query: cached.query,
          status: cached.status,
          data: cached.data,
          actionData: cached.actionData,
          metadata: cached.metadata,
        };
      }
      return {
        path: url.pathname,
        params: {},
        query: Object.fromEntries(url.searchParams),
        status: 200,
        data: { page: undefined, layouts: [] },
        actionData: null,
        metadata: null,
      };
    }
    const token = readCookie('jango_csrf');
    const response = await this.fetcher(url.href, {
      method,
      body: formData,
      credentials: 'same-origin',
      headers: {
        accept: 'application/json',
        'x-jango-action': '1',
        ...(token !== null ? { 'x-jango-csrf': token } : {}),
      },
    });
    const payload = await readPayloadJson<DataResponse & { error?: string }>(response);
    if (!response.ok) {
      throw new Error(payload.error ?? `Action failed with status ${response.status}.`);
    }
    if (payload.redirect !== undefined) {
      await this.navigate(payload.redirect, { replace: options.replace });
      return payload;
    }
    const sameLocation =
      url.pathname === window.location.pathname && url.search === window.location.search;
    if (!sameLocation) {
      await this.navigate(`${url.pathname}${url.search}`, { replace: options.replace });
      this.applyDataResponse(payload);
      this.applyHead(payload.metadata);
      return payload;
    }
    this.applyDataResponse(payload);
    this.applyHead(payload.metadata);
    return payload;
  }

  private cacheEntryFor(payload: DataResponse): CacheEntry {
    return {
      data: payload.data,
      actionData: payload.actionData,
      metadata: payload.metadata,
      params: payload.params,
      query: payload.query,
      status: payload.status,
      time: Date.now(),
    };
  }

  /** Apply a data payload returned by an action or the data endpoint. */
  applyDataResponse(payload: DataResponse): void {
    if (payload.redirect !== undefined) {
      void this.navigate(payload.redirect);
      return;
    }
    this.route.value = {
      path: payload.path,
      params: payload.params,
      query: payload.query,
      status: payload.status,
      isPending: false,
    };
    this.data.value = payload.data;
    this.action.value = payload.actionData;
    this.metadata.value = payload.metadata;
    this.cache.set(`${payload.path}${queryString(payload.query)}`, this.cacheEntryFor(payload));
  }

  /** Follow a redirect (used by server actions). */
  async followRedirect(location: string): Promise<void> {
    await this.navigate(location, { replace: true });
  }

  private findRoute(pathname: string): ClientRoute | null {
    const match = matchRoute(this.routes, pathname);
    return match === null ? null : match.record;
  }

  private async loadView(route: ClientRoute): Promise<LoadedView> {
    const module = route.initialModule ?? (await route.loadPage());
    const Page = module.default;
    if (typeof Page !== 'function') {
      throw new Error(
        `[jango] Route "${route.path}" did not export a component as its default export.`,
      );
    }
    let errorComponent: ComponentFunction | null = null;
    if (route.initialErrorModule !== undefined) {
      errorComponent = componentOf(route.initialErrorModule);
    } else if (route.loadError !== undefined) {
      errorComponent = componentOf(await route.loadError());
    }
    let loadingComponent: ComponentFunction | null = null;
    if (route.initialLoadingModule !== undefined) {
      loadingComponent = componentOf(route.initialLoadingModule);
    } else if (route.loadLoading !== undefined) {
      loadingComponent = componentOf(await route.loadLoading());
    }
    return {
      page: Page as unknown as ComponentFunction,
      layouts: route.layouts,
      errorComponent,
      loadingComponent,
      metadata: module.metadata ?? null,
    };
  }

  private async fetchData(key: string, fresh = false): Promise<DataResponse> {
    const cached = this.cache.get(key);
    if (!fresh && cached !== undefined && Date.now() - cached.time < this.staleTime) {
      return {
        path: key.split('?')[0] ?? key,
        params: cached.params,
        query: cached.query,
        status: cached.status,
        data: cached.data,
        actionData: cached.actionData,
        metadata: cached.metadata,
      };
    }
    const existing = this.inFlight.get(key);
    if (existing !== undefined) {
      return existing;
    }
    const promise = (async (): Promise<DataResponse> => {
      const url = `${this.dataEndpoint}?path=${encodeURIComponent(key)}`;
      const response = await this.fetcher(url, {
        headers: { accept: 'application/json', 'x-jango-data': '1' },
        credentials: 'same-origin',
      });
      if (!response.ok) {
        throw new Error(`Failed to load route data for ${key} (status ${response.status}).`);
      }
      const payload = await readPayloadJson<DataResponse>(response);
      if (payload.redirect !== undefined) {
        await this.navigate(payload.redirect, { replace: true });
      }
      this.cache.set(key, this.cacheEntryFor(payload));
      return payload;
    })();
    this.inFlight.set(key, promise);
    try {
      return await promise;
    } finally {
      this.inFlight.delete(key);
    }
  }

  private async applyLocation(options: {
    replace: boolean;
    fresh?: boolean;
    fromPop?: boolean;
  }): Promise<void> {
    const route = this.findRoute(window.location.pathname);
    if (route === null) {
      window.location.reload();
      return;
    }
    await this.loadRoute(route, `${window.location.pathname}${window.location.search}`, {
      fresh: options.fresh === true,
    });
  }

  private async loadRoute(
    route: ClientRoute,
    key: string,
    options: { fresh: boolean },
  ): Promise<void> {
    const token = ++this.navigationToken;
    this.navigation.value = { state: 'loading', path: key, method: null };
    const previous = this.snapshot.value;
    this.snapshot.value = { ...previous, status: 'loading', pending: null };
    try {
      const view = await this.loadView(route);
      if (this.isStaleNavigation(token)) {
        return;
      }
      this.snapshot.value = {
        status: 'loading',
        current: previous.current,
        pending: view,
        error: null,
      };
      const payload = await this.fetchData(key, options.fresh);
      if (this.isStaleNavigation(token)) {
        return;
      }
      this.applyDataResponse(payload);
      const url = new URL(payload.redirect ?? key, window.location.href);
      const resolvedView =
        payload.status === 404 && this.notFoundComponent !== null
          ? { ...view, page: this.notFoundComponent }
          : view;
      this.snapshot.value = {
        status: 'idle',
        current: resolvedView,
        pending: null,
        error: null,
      };
      this.metadata.value = payload.metadata ?? view.metadata;
      this.setNavigationIdle(url.pathname);
      if (payload.redirect === undefined) {
        this.applyHead(payload.metadata ?? view.metadata);
      }
    } catch (error) {
      if (this.isStaleNavigation(token)) {
        return;
      }
      if (isRedirect(error)) {
        await this.navigate(error.location, { replace: true });
        return;
      }
      this.navigation.value = { state: 'idle', path: key, method: null };
      this.snapshot.value = {
        status: 'error',
        current: previous.current,
        pending: null,
        error,
      };
      if (this.onError !== null) {
        this.onError(error);
      } else {
        console.error('[jango] Navigation failed:', error);
      }
    }
  }

  /** True when a newer navigation (or destroy) superseded this one. */
  private isStaleNavigation(token: number): boolean {
    return this.destroyed || token !== this.navigationToken;
  }

  private setNavigationIdle(path: string): void {
    this.navigation.value = { state: 'idle', path, method: null };
  }

  private applyHead(metadata: PageMetadata | null): void {
    // Always apply, even without page metadata: otherwise the previous page's
    // title survives a client-side navigation.
    applyHeadCollector({
      title: metadata?.title ?? this.appName,
      description: metadata?.description ?? this.appDescription,
      meta: [],
      link: [],
      htmlAttributes: {},
      bodyAttributes: {},
    });
  }

  destroy(): void {
    this.destroyed = true;
    if (typeof window !== 'undefined') {
      window.removeEventListener('popstate', this.popStateHandler);
    }
  }
}

/** Read an encoded JSON payload response. */
export async function readPayloadJson<T>(response: Response): Promise<T> {
  const text = await response.text();
  if (text.trim() === '') {
    return {} as T;
  }
  return decodePayloadJson(text) as T;
}

function componentOf(module: ClientRouteModule | null | undefined): ComponentFunction | null {
  const candidate = module?.default;
  return typeof candidate === 'function' ? (candidate as ComponentFunction) : null;
}

function resolveInitialView(
  routes: ClientRoute[],
  initial: InitialRoute,
  notFoundComponent: ComponentFunction | null,
): LoadedView {
  const matched = matchRoute(routes, initial.path);
  if (matched === null && notFoundComponent !== null) {
    return {
      page: notFoundComponent,
      layouts: [],
      errorComponent: null,
      loadingComponent: null,
      metadata: null,
    };
  }
  const route = matched?.record ?? routes[0];
  if (route === undefined) {
    throw new Error('[jango] The client router requires at least one route.');
  }
  const module = route.initialModule;
  const Page = module?.default;
  if (typeof Page !== 'function') {
    throw new Error(
      `[jango] The initial route "${route.path}" must be statically imported (initialModule).`,
    );
  }
  return {
    page: Page as unknown as ComponentFunction,
    layouts: route.layouts,
    errorComponent: componentOf(route.initialErrorModule),
    loadingComponent: componentOf(route.initialLoadingModule),
    metadata: module?.metadata ?? initial.metadata,
  };
}

function initialKey(initial: InitialRoute): string {
  return `${initial.path}${queryString(initial.query)}`;
}

function queryString(query: Record<string, string>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    params.set(key, value);
  }
  const serialized = params.toString();
  return serialized === '' ? '' : `?${serialized}`;
}

// ---------------------------------------------------------------------------
// Active router + RouterRoot + Link
// ---------------------------------------------------------------------------

let activeRouter: Router | null = null;

/** Create and activate the client router. */
export function createRouter(options: ClientRouterOptions): Router {
  const router = new Router(options);
  activeRouter = router;
  return router;
}

/** The active router, or null when rendered on the server. */
export function getRouter(): Router | null {
  return activeRouter;
}

/** Navigation helpers bound to the active router. */
export function useRouter(): {
  navigate: (to: string, options?: NavigateOptions) => Promise<void>;
  refresh: () => Promise<void>;
  revalidate: (prefix?: string) => void;
  prefetch: (to: string) => Promise<void>;
} {
  return {
    navigate: (to, options) => activeRouter?.navigate(to, options) ?? Promise.resolve(),
    refresh: () => activeRouter?.refresh() ?? Promise.resolve(),
    revalidate: (prefix) => activeRouter?.revalidate(prefix),
    prefetch: (to) => activeRouter?.prefetch(to) ?? Promise.resolve(),
  };
}

/** `navigate('/dashboard')`: client navigation from an event handler. */
export function navigate(to: string, options?: NavigateOptions): Promise<void> {
  if (activeRouter !== null) {
    return activeRouter.navigate(to, options);
  }
  if (typeof window !== 'undefined') {
    window.location.assign(to);
  }
  return Promise.resolve();
}

/**
 * RouterRoot renders the current route tree. Hydrate it with
 * `createRouter(...)` + `createElement(RouterRoot, { router })`.
 */
export const RouterRoot = component(
  (props: Props): RenderResult => {
    const router = props.router as Router;
    const snapshot = router.snapshot.value;
    const { view, pageOverride } = router.currentView();
    const route = router.route.value;
    const url = `${route.path}${queryString(route.query)}`;
    const pageProps = routePageProps(route.path, route.params, queryString(route.query), url);
    const tree = createRouteTree(
      router.app,
      view,
      {
        route: signalReadable(router.route) as Readable<RouteContextValue>,
        data: signalReadable(router.data) as Readable<RouteData>,
        action: signalReadable(router.action),
        metadata: signalReadable(router.metadata),
        navigation: signalReadable(router.navigation),
      },
      pageProps,
      pageOverride ?? undefined,
    );
    return snapshot.status === 'error' ? renderRouterError(router, snapshot.error) : tree;
  },
  { name: 'RouterRoot' },
);

function renderRouterError(router: Router, error: unknown): RenderResult {
  const view = router.snapshot.value.current;
  if (view.errorComponent !== null) {
    return createElement(view.errorComponent, { error, reset: () => void router.refresh() });
  }
  return createElement('div', { class: 'jango-router-error', role: 'alert' }, [
    createElement('h1', null, 'Navigation error'),
    createElement('p', null, error instanceof Error ? error.message : String(error)),
  ]);
}

export interface LinkProps {
  href: string;
  replace?: boolean;
  prefetch?: boolean;
  children?: RenderResult;
  onClick?: (event: MouseEvent) => void;
  target?: string;
  [key: string]: unknown;
}

/** Client-navigating anchor. Renders a plain `<a>` during SSR. */
export const Link = component(
  (props: LinkProps): RenderResult => {
    const { href, replace, prefetch, children, onClick, ...rest } = props;
    const handleClick = (event: MouseEvent): void => {
      onClick?.(event);
      if (event.defaultPrevented || activeRouter === null) {
        return;
      }
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
        return;
      }
      const target = props.target;
      if (target !== undefined && target !== '' && target !== '_self') {
        return;
      }
      const url = new URL(href, window.location.href);
      if (url.origin !== window.location.origin) {
        return;
      }
      if (url.pathname === window.location.pathname && url.search === window.location.search) {
        event.preventDefault();
        return;
      }
      event.preventDefault();
      void activeRouter.navigate(href, { replace });
    };
    const handlePrefetch = (): void => {
      if (prefetch === false || activeRouter === null) {
        return;
      }
      void activeRouter.prefetch(href);
    };
    return createElement(
      'a',
      {
        ...rest,
        href,
        onClick: handleClick,
        onMouseEnter: handlePrefetch,
        onFocus: handlePrefetch,
      },
      children,
    );
  },
  { name: 'Link' },
);

export { decodePayloadJson, encodePayloadJson, RedirectError };
