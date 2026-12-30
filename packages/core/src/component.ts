/**
 * The optional `component()` wrapper and component introspection.
 *
 * Plain function components work without it; `component()` keeps a
 * display name and marks the function for better diagnostics.
 */
import type { ComponentFunction, Props, RenderResult } from '@fumaly/jango-shared';

const _JANGO_COMPONENT = Symbol.for('jango.component');

export interface JangoComponent<P extends Props = Props> {
  (props: P): RenderResult;
  readonly __jangoComponent: true;
  readonly displayName: string;
}

/** Create a Jango component from a render function. */
export function component<P extends Props = Props>(
  fn: ComponentFunction<P>,
  options?: { name?: string },
): JangoComponent<P> {
  if (typeof fn !== 'function') {
    throw new TypeError(
      `[jango] component() expects a function, received ${typeof fn}. The JSX runtime already creates elements; do not wrap elements.`,
    );
  }
  const wrapped = ((props: P) => fn(props)) as JangoComponent<P>;
  Object.defineProperty(wrapped, '__jangoComponent', { value: true });
  Object.defineProperty(wrapped, 'displayName', {
    value: options?.name ?? fn.name ?? 'Anonymous',
  });
  return wrapped;
}

/** True when a function was created with `component()`. */
export function isJangoComponent(value: unknown): value is JangoComponent {
  return (
    typeof value === 'function' &&
    (value as { __jangoComponent?: boolean }).__jangoComponent === true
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
