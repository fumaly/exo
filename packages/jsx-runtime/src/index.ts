/**
 * @fumaly/exo automatic JSX runtime.
 *
 * TypeScript/TSX compiled with `jsx: "react-jsx"` and
 * `jsxImportSource: "@fumaly/exo"` emits imports from `@fumaly/exo/jsx-runtime`
 * (production) or `@fumaly/exo/jsx-dev-runtime` (development).
 */
import { createJsxVNode } from '@fumaly/exo-core';
import { Fragment, type Props, type RenderResult, type VNode } from '@fumaly/exo-shared';

export type { JSX } from './jsx-types';
export { Fragment };

export type ElementType = string | ((props: Props) => RenderResult) | typeof Fragment;

function assertType(type: unknown): asserts type is ElementType {
  if (typeof type === 'string' || typeof type === 'function') {
    return;
  }
  if (type === Fragment) {
    return;
  }
  throw new TypeError(
    `[exo] Invalid JSX element type: ${String(
      type,
    )}. Elements must be an HTML/SVG tag string, a component function, or Fragment.`,
  );
}

/** JSX element with dynamic children (expressions). */
export function jsx(
  type: ElementType,
  props: Props | null | undefined,
  key?: string | number | null,
): VNode {
  assertType(type);
  return createJsxVNode(type, props, key);
}

/** JSX element with static children (JSX literal children). */
export function jsxs(
  type: ElementType,
  props: Props | null | undefined,
  key?: string | number | null,
): VNode {
  assertType(type);
  return createJsxVNode(type, props, key);
}

export default { Fragment, jsx, jsxs };
