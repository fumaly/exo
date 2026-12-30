/**
 * Core virtual node data structures shared by the server and client renderers.
 *
 * Both renderers consume the exact same VNode representation, which is what
 * makes server-rendered HTML hydratable on the client.
 */

/** Marker for fragment nodes (`<></>` or `Fragment`). */
export const Fragment = Symbol.for('jango.fragment');

/** Marker for internal text nodes. Not part of the public authoring API. */
export const Text = Symbol.for('jango.text');

export type FragmentSymbol = typeof Fragment;
export type TextSymbol = typeof Text;

/** Anything a component may return from render. */
export type RenderResult =
  VNode | string | number | boolean | null | undefined | ReadonlyArray<RenderResult>;

/** A function component. Plain functions work; `component()` is optional. */
export type ComponentFunction<P extends Props = Props> = (props: P) => RenderResult;

export type VNodeType = string | ComponentFunction | FragmentSymbol | TextSymbol;

export type Props = Record<string, unknown>;

export type Key = string | number | null;

/**
 * A virtual node. `children` is always the normalized, flattened list of
 * child VNodes (booleans/null are dropped, text becomes a text VNode).
 */
export class VNode {
  readonly type: VNodeType;
  props: Props;
  readonly key: Key;
  children: VNode[];

  constructor(type: VNodeType, props: Props, key: Key, children: VNode[]) {
    this.type = type;
    this.props = props;
    this.key = key;
    this.children = children;
  }
}

export function isTextVNode(node: VNode): boolean {
  return node.type === Text;
}

export function isFragmentVNode(node: VNode): boolean {
  return node.type === Fragment;
}

export function isElementVNode(node: VNode): boolean {
  return typeof node.type === 'string';
}

export function isComponentVNode(node: VNode): boolean {
  return typeof node.type === 'function';
}
