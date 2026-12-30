/**
 * Route record types shared by discovery, matching, the server, the client
 * router and the CLI.
 */
import type { ComponentFunction, RenderResult } from '@fumaly/jango-shared';

/** Anything that can be matched: has a kind, a path and parsed segments. */
export interface Routable {
  kind: 'page' | 'api';
  /** URL pattern, e.g. `/blog/:slug`. */
  path: string;
  /**
   * Pattern segments:
   * - `literal`  static segment
   * - `:name`    dynamic segment
   * - `*name`    catch-all (one or more segments)
   * - `*name?`   optional catch-all (zero or more segments)
   */
  segments: string[];
}

export interface PageRouteInfo extends Routable {
  kind: 'page';
  /** Absolute file path of the page module. */
  file: string;
  /** Absolute layout module paths, outermost first. */
  layouts: string[];
  /** Nearest `error.tsx` module, or null. */
  errorFile: string | null;
  /** Nearest `loading.tsx` module, or null. */
  loadingFile: string | null;
  /** Nearest `not-found.tsx` module, or null. */
  notFoundFile: string | null;
  /** Route group `(name)` this route belongs to, or null. */
  group: string | null;
  /** True for the fallback 404 route. */
  isNotFound?: boolean;
}

export interface ApiRouteInfo extends Routable {
  kind: 'api';
  file: string;
}

export type RouteInfo = PageRouteInfo | ApiRouteInfo;

export interface RouteModuleRef {
  file: string;
  load: () => Promise<unknown>;
}

/** A route info plus module loaders, as consumed by the server handler. */
export interface PageRouteRecord extends PageRouteInfo {
  load: () => Promise<unknown>;
  layoutModules: RouteModuleRef[];
  errorModule: RouteModuleRef | null;
  loadingModule: RouteModuleRef | null;
  notFoundModule: RouteModuleRef | null;
}

export interface ApiRouteRecord extends ApiRouteInfo {
  load: () => Promise<unknown>;
}

export type RouteRecord = PageRouteRecord | ApiRouteRecord;

/** Route params. Catch-all params hold the remaining path as a string. */
export type RouteParams = Record<string, string>;

export interface RouteMatch<T extends Routable = Routable> {
  record: T;
  params: RouteParams;
}

/** Metadata exported by a page module. */
export interface PageMetadata {
  title?: string;
  description?: string;
}

export interface LoaderContext {
  params: RouteParams;
  query: URLSearchParams;
  request: Request;
  url: URL;
}

export type LoaderFunction = (context: LoaderContext) => unknown | Promise<unknown>;

export interface ActionContext extends LoaderContext {
  formData: FormData;
}

export type ActionFunction = (context: ActionContext) => unknown | Promise<unknown>;

/** Runtime shape of a page module. */
export interface PageModule {
  default?: unknown;
  loader?: LoaderFunction;
  action?: ActionFunction;
  metadata?: PageMetadata;
  /** Route-level error component. */
  ErrorComponent?: ComponentFunction;
  /** Route-level loading component. */
  LoadingComponent?: ComponentFunction;
}

/** Data returned by loaders for one route. */
export interface RouteData {
  page: unknown;
  /** Loader results aligned with the route's layout chain (outermost first). */
  layouts: unknown[];
}

/** Everything the client router stores for one route. */
export interface RouteSnapshot {
  path: string;
  params: RouteParams;
  query: Record<string, string>;
  data: RouteData;
  actionData: unknown;
  metadata: PageMetadata | null;
  status: number;
}

export class RouteConflictError extends Error {
  constructor(
    readonly path: string,
    readonly fileA: string,
    readonly fileB: string,
  ) {
    super(
      `Route conflict: "${fileA}" and "${fileB}" both resolve to "${path}". Remove one of them or move one into a route group.`,
    );
    this.name = 'RouteConflictError';
  }
}

/** A component that renders route children (app shell, layouts). */
export type WrapperComponent = ComponentFunction<{
  children?: RenderResult;
  params?: RouteParams;
  query?: Record<string, string>;
}>;
