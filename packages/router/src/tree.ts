/**
 * Route tree composition. The same function builds the tree on the server and
 * on the client, which is what keeps SSR and hydration structurally
 * identical.
 *
 * ```text
 * App > Layout0 > Layout1 > Page
 * ```
 *
 * Each level is wrapped in a `LayoutIndexContext` provider and a route-level
 * `ErrorBoundary`, and the whole tree is wrapped in the route contexts.
 */
import {
  type ComponentFunction,
  createElement,
  ErrorBoundary,
  type VNode,
} from '@fumaly/jango-core';
import {
  ActionDataContext,
  LayoutIndexContext,
  NavigationContext,
  type NavigationState,
  type Readable,
  RouteContext,
  type RouteContextValue,
  RouteDataContext,
  RouteMetadataContext,
} from './context';
import type { PageMetadata, RouteData, RouteParams } from './types';

export interface RouteView {
  page: ComponentFunction;
  layouts: ComponentFunction[];
  errorComponent: ComponentFunction | null;
  loadingComponent: ComponentFunction | null;
}

export interface RouteTreeState {
  route: Readable<RouteContextValue>;
  data: Readable<RouteData>;
  action: Readable<unknown>;
  metadata: Readable<PageMetadata | null>;
  navigation: Readable<NavigationState>;
}

export interface RoutePageProps {
  params: RouteParams;
  query: URLSearchParams;
  url: string;
  route: { path: string };
  [key: string]: unknown;
}

/** Build the route props passed to pages and layouts. */
export function routePageProps(
  path: string,
  params: RouteParams,
  query: string,
  url = path,
): RoutePageProps {
  return {
    params,
    query: new URLSearchParams(query),
    url,
    route: { path },
  };
}

/** Build app > layouts > error component (used for loader failures). */
export function createRouteErrorTree(
  app: ComponentFunction | null,
  errorComponent: ComponentFunction,
  layouts: ComponentFunction[],
  state: RouteTreeState,
  props: RoutePageProps,
  error: unknown,
): VNode {
  let node: unknown = createElement(
    LayoutIndexContext.Provider,
    { value: -1 },
    createElement(errorComponent, { error, reset: () => {} }),
  );
  for (let i = layouts.length - 1; i >= 0; i--) {
    node = createElement(
      LayoutIndexContext.Provider,
      { value: i },
      createElement(layouts[i]!, props, node as VNode),
    );
  }
  if (app !== null) {
    node = createElement(app, props, node as VNode);
  }
  let tree = node as VNode;
  tree = createElement(RouteMetadataContext.Provider, { value: state.metadata }, tree);
  tree = createElement(ActionDataContext.Provider, { value: state.action }, tree);
  tree = createElement(NavigationContext.Provider, { value: state.navigation }, tree);
  tree = createElement(RouteDataContext.Provider, { value: state.data }, tree);
  tree = createElement(RouteContext.Provider, { value: state.route }, tree);
  return tree;
}

/**
 * Build the app tree for a route view.
 *
 * `pageOverride` lets the router render a loading component in the page slot
 * while data is in flight.
 */
export function createRouteTree(
  app: ComponentFunction | null,
  view: RouteView,
  state: RouteTreeState,
  props: RoutePageProps,
  pageOverride?: ComponentFunction,
): VNode {
  const page = pageOverride ?? view.page;
  let node: unknown = createElement(
    LayoutIndexContext.Provider,
    { value: -1 },
    createElement(page, props),
  );

  if (view.errorComponent !== null) {
    const errorComponent = view.errorComponent;
    node = createElement(
      ErrorBoundary,
      {
        fallback: (error: unknown, reset: () => void) =>
          createElement(errorComponent, { error, reset }),
      },
      node as VNode,
    );
  }

  for (let i = view.layouts.length - 1; i >= 0; i--) {
    const layout = view.layouts[i]!;
    node = createElement(
      LayoutIndexContext.Provider,
      { value: i },
      createElement(layout, props, node as VNode),
    );
  }

  if (app !== null) {
    node = createElement(app, props, node as VNode);
  }

  let tree = node as VNode;
  tree = createElement(RouteMetadataContext.Provider, { value: state.metadata }, tree);
  tree = createElement(ActionDataContext.Provider, { value: state.action }, tree);
  tree = createElement(NavigationContext.Provider, { value: state.navigation }, tree);
  tree = createElement(RouteDataContext.Provider, { value: state.data }, tree);
  tree = createElement(RouteContext.Provider, { value: state.route }, tree);
  return tree;
}
