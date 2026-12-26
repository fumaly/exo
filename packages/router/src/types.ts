/** Route record types shared by discovery, matching, the server and the CLI. */

/** Anything that can be matched: has a kind, a path and parsed segments. */
export interface Routable {
  kind: 'page' | 'api';
  path: string;
  segments: string[];
}

export interface PageRouteInfo extends Routable {
  kind: 'page';
  /** Absolute file path of the route module. */
  file: string;
  isNotFound?: boolean;
}

export interface ApiRouteInfo extends Routable {
  kind: 'api';
  file: string;
}

export type RouteInfo = PageRouteInfo | ApiRouteInfo;

/** A route info plus its module loader, as consumed by the server handler. */
export interface PageRouteRecord extends PageRouteInfo {
  load: () => Promise<unknown>;
}

export interface ApiRouteRecord extends ApiRouteInfo {
  load: () => Promise<unknown>;
}

export type RouteRecord = PageRouteRecord | ApiRouteRecord;

export class RouteConflictError extends Error {
  constructor(
    readonly path: string,
    readonly fileA: string,
    readonly fileB: string,
  ) {
    super(
      `Route conflict: "${fileA}" and "${fileB}" both resolve to "${path}". Remove one of them.`,
    );
    this.name = 'RouteConflictError';
  }
}
