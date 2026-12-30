/**
 * jango.js automatic JSX dev runtime: adds development-time validation with
 * source locations on top of the production runtime.
 */

import { createJsxVNode } from '@fumaly/jango-core';
import { devWarn, Fragment, type Props, type VNode } from '@fumaly/jango-shared';

export { Fragment } from '@fumaly/jango-shared';
export type { ElementType } from './index';
export type { JSX } from './jsx-types';

export interface JsxDevSource {
  fileName?: string;
  lineNumber?: number;
  columnNumber?: number;
}

function assertType(
  type: unknown,
  source?: JsxDevSource,
): asserts type is string | ((props: Props) => unknown) | symbol {
  if (typeof type === 'string' || typeof type === 'function') {
    return;
  }
  if (type === Fragment) {
    return;
  }
  const where = source?.fileName
    ? ` (${source.fileName}:${source.lineNumber ?? 0}:${source.columnNumber ?? 0})`
    : '';
  throw new TypeError(
    `[jango] Invalid JSX element type: ${String(type)}.${where} Elements must be an HTML/SVG tag string, a component function, or Fragment. If you expected a component here, check that it is imported and referenced with an uppercase name.`,
  );
}

function checkDuplicateKeys(children: VNode[], source?: JsxDevSource): void {
  const seen = new Set<string | number>();
  for (const child of children) {
    if (child.key === null) {
      continue;
    }
    if (seen.has(child.key)) {
      devWarn(
        `Duplicate key "${child.key}" found among children.${
          source?.fileName ? ` Source: ${source.fileName}:${source.lineNumber ?? 0}` : ''
        } Keys must be unique among siblings.`,
      );
      return;
    }
    seen.add(child.key);
  }
}

/**
 * Development JSX element factory.
 * Called by compiled TSX when `development` is enabled for esbuild's
 * automatic JSX transform.
 */
export function jsxDEV(
  type: unknown,
  props: Props | null | undefined,
  key: string | number | null | undefined,
  isStaticChildren: boolean,
  source?: JsxDevSource,
  _self?: unknown,
): VNode {
  assertType(type, source);
  const node = createJsxVNode(type as Parameters<typeof createJsxVNode>[0], props, key);
  if (isStaticChildren) {
    checkDuplicateKeys(node.children, source);
  }
  return node;
}

export default { Fragment, jsxDEV };
