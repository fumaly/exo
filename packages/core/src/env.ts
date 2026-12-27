/**
 * Per-tree render environment.
 *
 * The environment carries values that flow down the component tree without
 * being passed as props: context provider values, the SSR head collector and
 * route data. It is created by the renderers (server serializer, client
 * instance tree) and threaded explicitly, so concurrent server renders never
 * share mutable state.
 */
import type { HeadCollector } from './head';

/** Minimal structural shape of a context created by `createContext()`. */
export interface ContextLike<T = unknown> {
  readonly id: symbol;
  readonly defaultValue: T;
}

export interface RenderEnvironment {
  readonly parent: RenderEnvironment | null;
  readonly contextId: symbol | null;
  readonly contextValue: unknown;
  readonly head: HeadCollector | null;
  /** Route loader data for the current route (see the router package). */
  readonly data: unknown;
  /** Route key the data belongs to (`/blog/:slug?x=1`). */
  readonly dataKey: string | null;
}

const ROOT_ENVIRONMENT: RenderEnvironment = {
  parent: null,
  contextId: null,
  contextValue: undefined,
  head: null,
  data: undefined,
  dataKey: null,
};

let currentEnvironment: RenderEnvironment = ROOT_ENVIRONMENT;

/** The environment of the component currently rendering. */
export function currentEnvironmentValue(): RenderEnvironment {
  return currentEnvironment;
}

export interface EnvironmentAdditions {
  head?: HeadCollector | null;
  data?: unknown;
  dataKey?: string | null;
}

/** Create a child environment extending `parent`. */
export function extendEnvironment(
  parent: RenderEnvironment,
  additions: EnvironmentAdditions = {},
): RenderEnvironment {
  return {
    parent,
    contextId: null,
    contextValue: undefined,
    head: additions.head !== undefined ? additions.head : parent.head,
    data: additions.data !== undefined ? additions.data : parent.data,
    dataKey: additions.dataKey !== undefined ? additions.dataKey : parent.dataKey,
  };
}

/** Create an environment that provides one context value to its subtree. */
export function provideContext<C extends ContextLike>(
  parent: RenderEnvironment,
  context: C,
  value: unknown,
): RenderEnvironment {
  return {
    parent,
    contextId: context.id,
    contextValue: value,
    head: parent.head,
    data: parent.data,
    dataKey: parent.dataKey,
  };
}

/** Run `fn` with the given environment active. Restores the previous one. */
export function withEnvironment<T>(env: RenderEnvironment, fn: () => T): T {
  const previous = currentEnvironment;
  currentEnvironment = env;
  try {
    return fn();
  } finally {
    currentEnvironment = previous;
  }
}

/** Look up a context value in the environment chain. */
export function readContextValue<C extends ContextLike>(
  env: RenderEnvironment,
  context: C,
): C['defaultValue'] {
  let node: RenderEnvironment | null = env;
  while (node !== null) {
    if (node.contextId === context.id) {
      return node.contextValue as C['defaultValue'];
    }
    node = node.parent;
  }
  return context.defaultValue;
}

/** The head collector of the active environment, if any. */
export function currentHeadCollector(): HeadCollector | null {
  return currentEnvironment.head;
}

/** Create the root environment for one render pass. */
export function createRootEnvironment(additions: EnvironmentAdditions = {}): RenderEnvironment {
  return extendEnvironment(ROOT_ENVIRONMENT, additions);
}
