/**
 * Node-only router entry: route discovery and server rendering helpers.
 * Imported by the bundler and the server handler, never by browser code.
 */

export {
  apiFileToSegments,
  type DiscoveryOptions,
  type DiscoveryResult,
  discoverRoutes,
  displayPath,
  fileSegmentToPattern,
  fileToSegments,
} from './discover';
export * from './index';
export {
  type BuildRouteTreeOptions,
  buildNotFoundTree,
  buildRouteErrorTree,
  buildRouteTree,
  type LoadedRoute,
  loadRouteModules,
  type RouteModules,
  type RouteView,
  routePageProps,
  runRouteLoaders,
} from './server';
