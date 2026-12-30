/** Client renderer instance tree. */
import type { EffectNode, RenderEnvironment } from '@fumaly/jango-core';
import type { ComponentFunction, Key, Props, VNode } from '@fumaly/jango-shared';

export interface BaseInstance {
  kind: 'element' | 'text' | 'fragment' | 'component';
  key: Key | null;
  /** True once unmounted; unmount is idempotent. */
  disposed: boolean;
}

export interface ElementInstance extends BaseInstance {
  kind: 'element';
  tag: string;
  dom: Element;
  props: Props;
  /** Currently attached event listeners, by event name. */
  listeners: Map<string, EventListener>;
  svg: boolean;
  children: Instance[];
}

export interface TextInstance extends BaseInstance {
  kind: 'text';
  dom: Text;
  text: string;
}

export interface FragmentInstance extends BaseInstance {
  kind: 'fragment';
  /** The DOM node this fragment's children live in. */
  parentDom: Node;
  /** Whether this fragment renders inside an SVG subtree. */
  svg: boolean;
  children: Instance[];
}

/** State for a component whose render is asynchronous. */
export interface AsyncRenderState {
  /** Incremented on every new async render; stale resolutions are ignored. */
  token: number;
  /** Position marker for client-only mounts. */
  sentinel: Comment | null;
  /** Server-rendered range kept until the promise resolves (hydration). */
  hydrateRange: { start: Comment; end: Comment } | null;
}

export interface ComponentInstance extends BaseInstance {
  kind: 'component';
  fn: ComponentFunction;
  /** Current props, excluding children (children are in `pendingChildren`). */
  props: Props;
  /** Child VNodes passed through props.children at the last render. */
  pendingChildren: VNode[];
  /** The rendered output instance. */
  child: Instance | null;
  renderEffect: EffectNode | null;
  parentDom: Node;
  svg: boolean;
  /** Environment (context frames, head collector, route data) for this component. */
  env: RenderEnvironment;
  /** True for `<ErrorBoundary>` components. */
  boundary: boolean;
  /** Set when the boundary caught an error. */
  caught: unknown;
  async: AsyncRenderState | null;
  children: Instance[];
}

export type Instance = ElementInstance | TextInstance | FragmentInstance | ComponentInstance;
