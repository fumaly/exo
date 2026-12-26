/**
 * @fumaly/exo — public runtime entry.
 *
 * This module is the import surface of the "@fumaly/exo" package: components,
 * the JSX runtime, reactivity primitives and the client renderer.
 * Server APIs live in "@fumaly/exo/server".
 */

export { hydrate, type MountHandle, mount, render, unmount } from '@exo-js/client';
export {
  type Computed,
  cleanup,
  component,
  computed,
  createElement,
  createJsxVNode,
  type EffectHandle,
  type ExoComponent,
  effect,
  Fragment,
  flushEffects,
  getComponentName,
  h,
  isComponentVNode,
  isElementVNode,
  isExoComponent,
  isFragmentVNode,
  isTextVNode,
  isValidElement,
  type Memo,
  memo,
  normalizeChildren,
  type State,
  state,
  Text,
} from '@exo-js/core';
// The automatic JSX runtime resolves against the main entry when users
// compile with jsxImportSource "@fumaly/exo".
export { jsx, jsxs } from '@exo-js/jsx-runtime';
export { jsxDEV } from '@exo-js/jsx-runtime/dev';
export type {
  ComponentFunction,
  Key,
  Props,
  RenderResult,
  VNode,
} from '@exo-js/shared';
export { defineConfig, type UserConfig } from '@exo-js/shared';
export type { JSX } from './jsx-runtime';
