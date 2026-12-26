/** Server-side rendering entry point. */
import { setSSRMode } from '@exo-js/core';
import type { RenderResult, VNode } from '@exo-js/shared';
import { serializeRenderResult } from './serialize';

/**
 * Render a VNode tree to an HTML string.
 *
 * Components run synchronously; async components are rejected. Reactive
 * reads return their current values and effects are disabled, so the output
 * is deterministic for a given tree.
 */
export function renderToString(input: VNode | RenderResult): string {
  setSSRMode(true);
  try {
    return serializeRenderResult(input, false);
  } finally {
    setSSRMode(false);
  }
}

export { escapeAttr, escapeText, serializeVNode } from './serialize';
