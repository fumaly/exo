/**
 * @fumaly/exo client renderer public API.
 *
 * - `mount(App, container)` renders a fresh client-side tree
 * - `hydrate(App, container)` attaches to existing server-rendered HTML
 * - `unmount(container)` tears the tree down and runs cleanups
 */
import { createElement, flushEffects } from '@exo-js/core';
import type { ComponentFunction, RenderResult, VNode } from '@exo-js/shared';
import {
  firstDom,
  type HydrationCursor,
  instantiate,
  resultToVNode,
  unmountInstance,
} from './instance';

export interface MountHandle {
  unmount(): void;
}

const roots = new WeakMap<Element, InstanceHandle>();

interface InstanceHandle {
  root: Instance;
  container: Element;
}

type Instance = import('./types').Instance;

function ensureDom(): void {
  if (typeof document === 'undefined') {
    throw new Error(
      '[exo] mount/hydrate/unmount require a browser DOM. This module must run on the client; check that server-only code is not importing the client renderer.',
    );
  }
}

/**
 * Accept a component, a VNode or any render result; normalize to a VNode
 * (strings/numbers become text nodes, arrays become fragments).
 */
export function toVNode(app: ComponentFunction | RenderResult): VNode {
  if (typeof app === 'function') {
    return createElement(app);
  }
  return resultToVNode(app);
}

/**
 * Render an app (component or VNode) into a container, replacing its
 * existing content.
 */
export function mount(app: ComponentFunction | RenderResult, container: Element): MountHandle {
  ensureDom();
  const vnode = toVNode(app);
  unmount(container);
  container.replaceChildren();
  const root = instantiate(vnode, container, false, null);
  const handle: InstanceHandle = { root, container };
  roots.set(container, handle);
  flushEffects();
  return {
    unmount: () => {
      unmountInstance(root);
      roots.delete(container);
    },
  };
}

/** Alias of `mount` for VNode-level rendering. */
export function render(vnode: RenderResult, container: Element): MountHandle {
  ensureDom();
  return mount(vnode, container);
}

/**
 * Attach an app to existing server-rendered HTML inside a container.
 *
 * exo hydration attaches event listeners and reactive effects while keeping
 * the server's DOM nodes. When a node does not match the client VNode,
 * that subtree is re-rendered on the client (with a development warning).
 *
 * Note: state is re-created on the client from the same initial values; it
 * is not transferred from the server (v0.1.0 limitation).
 */
export function hydrate(app: ComponentFunction | RenderResult, container: Element): MountHandle {
  ensureDom();
  if (container.firstChild === null) {
    return mount(app, container);
  }
  const vnode = toVNode(app);
  const cursor: HydrationCursor = { node: container.firstChild };
  const root = instantiate(vnode, container, false, cursor);
  const leftovers: string[] = [];
  let node = cursor.node;
  while (node !== null) {
    leftovers.push(
      node.nodeType === Node.ELEMENT_NODE
        ? `<${(node as Element).tagName.toLowerCase()}>`
        : node.nodeType === Node.TEXT_NODE
          ? 'text node'
          : 'node',
    );
    node = node.nextSibling;
  }
  if (leftovers.length > 0) {
    console.warn(
      `[exo] Hydration finished with ${leftovers.length} unconsumed server node(s): ${leftovers.join(', ')}. They were removed.`,
    );
    let current = cursor.node;
    while (current !== null) {
      const next = current.nextSibling;
      current.remove();
      current = next;
    }
  }
  const handle: InstanceHandle = { root, container };
  roots.set(container, handle);
  flushEffects();
  return {
    unmount: () => {
      unmountInstance(root);
      roots.delete(container);
    },
  };
}

/** Unmount the app rendered into a container, running all cleanups. */
export function unmount(container: Element): boolean {
  ensureDom();
  const handle = roots.get(container);
  if (handle === undefined) {
    return false;
  }
  unmountInstance(handle.root);
  roots.delete(container);
  return true;
}

export { firstDom };
