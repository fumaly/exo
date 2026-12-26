export {
  type DiscoveryOptions,
  type DiscoveryResult,
  discoverRoutes,
  fileToSegments,
} from './discover';
export {
  compareRoutePrecedence,
  matchRoute,
  matchSegments,
  type RouteMatch,
  splitPath,
} from './match';
export {
  type ApiRouteInfo,
  type ApiRouteRecord,
  type PageRouteInfo,
  type PageRouteRecord,
  type Routable,
  RouteConflictError,
  type RouteInfo,
  type RouteRecord,
} from './types';
