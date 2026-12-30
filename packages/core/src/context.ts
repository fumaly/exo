/**
 * Component context: values that flow down the tree without prop drilling.
 *
 * ```tsx
 * const Theme = createContext('light');
 * <Theme.Provider value="dark"><Button /></Theme.Provider>
 * const theme = useContext(Theme);
 * ```
 *
 * The renderers recognise provider components and extend the per-tree
 * environment, so context works identically during SSR, hydration and
 * client re-renders.
 */
import type { ComponentFunction, RenderResult } from '@fumaly/jango-shared';
import { currentEnvironmentValue, readContextValue } from './env';

export interface ContextProvider<T>
  extends ComponentFunction<{
    value: T;
    children?: RenderResult;
  }> {
  readonly __jangoContextProvider: Context<T>;
}

export interface Context<T> {
  readonly id: symbol;
  readonly defaultValue: T;
  readonly Provider: ContextProvider<T>;
}

export interface CreateContextOptions {
  /** Human-readable name shown in development diagnostics. */
  name?: string;
}

/** Create a context with a default value. */
export function createContext<T>(defaultValue: T, options: CreateContextOptions = {}): Context<T> {
  const context = {} as Context<T>;
  const id = Symbol(options.name ?? 'jango.context');
  const Provider = ((props: { value: T; children?: RenderResult }): RenderResult => {
    return props.children;
  }) as ContextProvider<T>;
  Object.defineProperty(Provider, '__jangoContextProvider', { value: context });
  Object.defineProperty(Provider, 'displayName', {
    value: `${options.name ?? 'Context'}.Provider`,
  });
  Object.assign(context, {
    id,
    defaultValue,
    Provider,
  });
  return context;
}

/** Read the nearest provided value for a context. */
export function useContext<T>(context: Context<T>): T {
  return readContextValue(currentEnvironmentValue(), context);
}

/** True when a component function is a context provider. */
export function isContextProvider(fn: unknown): fn is ContextProvider<unknown> {
  return (
    typeof fn === 'function' &&
    (fn as { __jangoContextProvider?: unknown }).__jangoContextProvider !== undefined
  );
}

/** The context a provider provides. */
export function contextOfProvider(fn: ContextProvider<unknown>): Context<unknown> {
  return fn.__jangoContextProvider;
}
