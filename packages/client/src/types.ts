/** Client renderer instance tree. */
import type { EffectNode } from '@exo-js/core';
import type { ComponentFunction, Key, Props, VNode } from '@exo-js/shared';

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
  children: Instance[];
}

export type Instance = ElementInstance | TextInstance | FragmentInstance | ComponentInstance;
