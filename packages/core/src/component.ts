/**
 * The optional `component()` wrapper and component introspection.
 *
 * Plain function components work without it; `component()` keeps a
 * display name and marks the function for better diagnostics.
 */
import type { ComponentFunction, Props, RenderResult } from '@fumaly/exo-shared';

const _EXO_COMPONENT = Symbol.for('exo.component');

export interface ExoComponent<P extends Props = Props> {
  (props: P): RenderResult;
  readonly __exoComponent: true;
  readonly displayName: string;
}

/** Create an exo component from a render function. */
export function component<P extends Props = Props>(
  fn: ComponentFunction<P>,
  options?: { name?: string },
): ExoComponent<P> {
  if (typeof fn !== 'function') {
    throw new TypeError(
      `[exo] component() expects a function, received ${typeof fn}. The JSX runtime already creates elements; do not wrap elements.`,
    );
  }
  const wrapped = ((props: P) => fn(props)) as ExoComponent<P>;
  Object.defineProperty(wrapped, '__exoComponent', { value: true });
  Object.defineProperty(wrapped, 'displayName', {
    value: options?.name ?? fn.name ?? 'Anonymous',
  });
  return wrapped;
}

/** True when a function was created with `component()`. */
export function isExoComponent(value: unknown): value is ExoComponent {
  return (
    typeof value === 'function' && (value as { __exoComponent?: boolean }).__exoComponent === true
  );
}

/** Best-effort name for a component function. */
export function getComponentName(fn: unknown): string {
  if (typeof fn !== 'function') {
    return 'Unknown';
  }
  const named = fn as { displayName?: string; name?: string };
  return named.displayName || named.name || 'Anonymous';
}
