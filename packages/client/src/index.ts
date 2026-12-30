/**
 * jango.js client renderer public API.
 *
 * - `mount(App, container)` renders a fresh client-side tree
 * - `hydrate(App, container)` attaches to existing server-rendered HTML
 * - `unmount(container)` tears the tree down and runs cleanups
 *
 * Mount options carry route data (`data`/`dataKey`) and an optional SSR head
 * collector into the render environment.
 */
import {
  createElement,
  createRootEnvironment,
  type HeadCollector,
  withEnvironment,
} from '@fumaly/jango-core';
import type { ComponentFunction, RenderResult, VNode } from '@fumaly/jango-shared';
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

export interface RenderOptions {
  /** Route loader data for the initial tree (see the router). */
  data?: unknown;
  /** Key the data belongs to (path + query). */
  dataKey?: string | null;
  /** Server head collector, used to keep client navigation in sync. */
  head?: HeadCollector | null;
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
      '[jango] mount/hydrate/unmount require a browser DOM. This module must run on the client; check that server-only code is not importing the client renderer.',
    );
  }
}

function rootEnvironment(options: RenderOptions) {
  return createRootEnvironment({
    data: options.data,
    dataKey: options.dataKey ?? null,
    head: options.head ?? null,
  });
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
export function mount(
  app: ComponentFunction | RenderResult,
  container: Element,
  options: RenderOptions = {},
): MountHandle {
  ensureDom();
  const vnode = toVNode(app);
  unmount(container);
  container.replaceChildren();
  const root = withEnvironment(rootEnvironment(options), () =>
    instantiate(vnode, container, false, null),
  );
  const handle: InstanceHandle = { root, container };
  roots.set(container, handle);
  return {
    unmount: () => {
      unmountInstance(root);
      roots.delete(container);
    },
  };
}

/** Alias of `mount` for VNode-level rendering. */
export function render(
  vnode: RenderResult,
  container: Element,
  options: RenderOptions = {},
): MountHandle {
  ensureDom();
  return mount(vnode, container, options);
}

/**
 * Attach an app to existing server-rendered HTML inside a container.
 *
 * jango hydration attaches event listeners and reactive effects while keeping
 * the server's DOM nodes. When a node does not match the client VNode,
 * that subtree is re-rendered on the client (with a development warning).
 *
 * Async components are server-rendered between `<!--jango-async-->` markers;
 * the server markup stays visible until the client promise resolves and is
 * then replaced. Streaming is not progressively hydrated: `hydrate()` runs
 * on fully received DOM.
 */
export function hydrate(
  app: ComponentFunction | RenderResult,
  container: Element,
  options: RenderOptions = {},
): MountHandle {
  ensureDom();
  if (container.firstChild === null) {
    return mount(app, container, options);
  }
  const vnode = toVNode(app);
  const cursor: HydrationCursor = { node: container.firstChild };
  const root = withEnvironment(rootEnvironment(options), () =>
    instantiate(vnode, container, false, cursor),
  );
  cleanupLeftovers(cursor);
  const handle: InstanceHandle = { root, container };
  roots.set(container, handle);
  return {
    unmount: () => {
      unmountInstance(root);
      roots.delete(container);
    },
  };
}

function cleanupLeftovers(cursor: HydrationCursor): void {
  const leftovers: string[] = [];
  let node = cursor.node;
  while (node !== null) {
    if (node.nodeType === Node.COMMENT_NODE) {
      node = node.nextSibling;
      continue;
    }
    leftovers.push(
      node.nodeType === Node.ELEMENT_NODE
        ? `<${(node as Element).tagName.toLowerCase()}>`
        : node.nodeType === Node.TEXT_NODE
          ? 'text node'
          : 'node',
    );
    node = node.nextSibling;
  }
  if (leftovers.length === 0) {
    return;
  }
  console.warn(
    `[jango] Hydration finished with ${leftovers.length} unconsumed server node(s): ${leftovers.join(', ')}. They were removed.`,
  );
  let current = cursor.node;
  while (current !== null) {
    const next = current.nextSibling;
    current.remove();
    current = next;
  }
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
