/**
 * Instance creation, patching and unmounting for the browser DOM renderer.
 *
 * Components are wrapped in render effects: re-rendering happens when their
 * reactive dependencies change, and the resulting VNode tree is diffed
 * against the previous one. Keyed children are matched by key, unkeyed
 * children positionally.
 *
 * Hydration mismatch policy: when the server HTML does not match the client
 * VNode at a position, that node is replaced by a client-rendered subtree
 * and a development warning is emitted.
 */
import {
  createRenderEffect,
  getComponentName,
  normalizeChildren,
  runEffectNow,
} from '@exo-js/core';
import {
  type ComponentFunction,
  devWarn,
  Fragment,
  isFragmentVNode,
  isTextVNode,
  type Props,
  shallowEqual,
  Text,
  VNode,
} from '@exo-js/shared';
import { applyElementProps, attachListenersOnly, createDomElement, isSvgTag } from './dom';
import type {
  ComponentInstance,
  ElementInstance,
  FragmentInstance,
  Instance,
  TextInstance,
} from './types';

/** Cursor over existing DOM nodes used during hydration. */
export interface HydrationCursor {
  node: ChildNode | null;
}

// ---------------------------------------------------------------------------
// Creation
// ---------------------------------------------------------------------------

export function instantiate(
  vnode: VNode,
  parentDom: Node,
  svg: boolean,
  cursor: HydrationCursor | null = null,
): Instance {
  if (isTextVNode(vnode)) {
    return instantiateText(vnode, parentDom, cursor);
  }
  if (isFragmentVNode(vnode)) {
    return instantiateFragment(vnode, parentDom, svg, cursor);
  }
  if (typeof vnode.type === 'string') {
    return instantiateElement(vnode, parentDom, svg, cursor);
  }
  return instantiateComponent(vnode, parentDom, svg, cursor);
}

function instantiateText(
  vnode: VNode,
  parentDom: Node,
  cursor: HydrationCursor | null,
): TextInstance {
  const text = String(vnode.props.nodeValue ?? '');
  if (cursor !== null) {
    const node = cursor.node;
    if (node !== null && node.nodeType === Node.TEXT_NODE && node.textContent === text) {
      cursor.node = node.nextSibling;
      return { kind: 'text', key: vnode.key, disposed: false, dom: node as Text, text };
    }
    const dom = document.createTextNode(text);
    if (node !== null) {
      const next = node.nextSibling;
      parentDom.insertBefore(dom, node);
      node.remove();
      cursor.node = next;
    } else {
      parentDom.appendChild(dom);
    }
    return { kind: 'text', key: vnode.key, disposed: false, dom, text };
  }
  return {
    kind: 'text',
    key: vnode.key,
    disposed: false,
    dom: document.createTextNode(text),
    text,
  };
}

function instantiateFragment(
  vnode: VNode,
  parentDom: Node,
  svg: boolean,
  cursor: HydrationCursor | null,
): FragmentInstance {
  const inst: FragmentInstance = {
    kind: 'fragment',
    key: vnode.key,
    disposed: false,
    parentDom,
    svg,
    children: [],
  };
  inst.children = instantiateChildren(vnode.children, parentDom, svg, cursor);
  return inst;
}

function instantiateChildren(
  vnodes: VNode[],
  parentDom: Node,
  svg: boolean,
  cursor: HydrationCursor | null,
): Instance[] {
  const children: Instance[] = [];
  if (cursor !== null) {
    for (const child of vnodes) {
      children.push(instantiate(child, parentDom, svg, cursor));
    }
  } else {
    for (const child of vnodes) {
      const childInst = instantiate(child, parentDom, svg, null);
      insertTree(childInst, parentDom, null);
      children.push(childInst);
    }
  }
  return children;
}

function instantiateElement(
  vnode: VNode,
  parentDom: Node,
  svg: boolean,
  cursor: HydrationCursor | null,
): ElementInstance {
  const tag = vnode.type as string;
  const isSvg = svg || isSvgTag(tag);

  if (cursor !== null) {
    const node = cursor.node;
    const matches =
      node !== null &&
      node.nodeType === Node.ELEMENT_NODE &&
      (node as Element).tagName.toLowerCase() === tag.toLowerCase();
    if (matches) {
      const existing = node as Element;
      cursor.node = existing.nextSibling;
      const listeners = new Map<string, EventListener>();
      const inst: ElementInstance = {
        kind: 'element',
        key: vnode.key,
        disposed: false,
        tag,
        dom: existing,
        props: vnode.props,
        listeners,
        svg: isSvg,
        children: [],
      };
      // Attributes are already in the SSR HTML; attach only listeners.
      attachListenersOnly(existing, vnode.props, listeners);
      // Children hydrate against the element's own children, not the parent
      // cursor.
      const childCursor: HydrationCursor = { node: existing.firstChild };
      inst.children = instantiateChildren(vnode.children, existing, isSvg, childCursor);
      return inst;
    }
    // Mismatch: replace the server node with a client-rendered subtree.
    if (node !== null) {
      devWarn(
        `Hydration mismatch: expected <${tag}> but server HTML contains ${
          node.nodeType === Node.ELEMENT_NODE
            ? `<${(node as Element).tagName.toLowerCase()}>`
            : 'a text node'
        }. Falling back to client rendering for this subtree.`,
      );
    }
    const inst = buildElement(vnode, tag, isSvg);
    const next = node === null ? null : node.nextSibling;
    if (node !== null) {
      parentDom.insertBefore(inst.dom, node);
      node.remove();
      cursor.node = next;
    } else {
      parentDom.appendChild(inst.dom);
    }
    return inst;
  }

  const inst = buildElement(vnode, tag, isSvg);
  parentDom.appendChild(inst.dom);
  return inst;
}

function buildElement(vnode: VNode, tag: string, isSvg: boolean): ElementInstance {
  const dom = createDomElement(tag, isSvg);
  const listeners = new Map<string, EventListener>();
  const inst: ElementInstance = {
    kind: 'element',
    key: vnode.key,
    disposed: false,
    tag,
    dom,
    props: vnode.props,
    listeners,
    svg: isSvg,
    children: [],
  };
  applyElementProps(dom, {}, vnode.props, listeners, isSvg);
  for (const child of vnode.children) {
    const childInst = instantiate(child, dom, isSvg, null);
    insertTree(childInst, dom, null);
    inst.children.push(childInst);
  }
  return inst;
}

function instantiateComponent(
  vnode: VNode,
  parentDom: Node,
  svg: boolean,
  cursor: HydrationCursor | null,
): ComponentInstance {
  const fn = vnode.type as ComponentFunction;
  const inst: ComponentInstance = {
    kind: 'component',
    key: vnode.key,
    disposed: false,
    fn,
    props: vnode.props,
    pendingChildren: vnode.children,
    child: null,
    renderEffect: null,
    parentDom,
    svg,
    children: [],
  };

  // Only the first render may consume the hydration cursor.
  let firstRender = true;

  const render = (): void => {
    if (inst.disposed) {
      return;
    }
    const props: Props = { ...inst.props, children: inst.pendingChildren };
    let result: unknown;
    try {
      result = fn(props);
    } catch (error) {
      throw new Error(
        `[exo] Component <${getComponentName(fn)}> threw while rendering on the client: ${
          error instanceof Error ? error.message : String(error)
        }`,
        { cause: error },
      );
    }
    const output = resultToVNode(result);
    if (inst.child === null) {
      if (cursor !== null && firstRender) {
        inst.child = instantiate(output, parentDom, svg, cursor);
      } else {
        inst.child = instantiate(output, parentDom, svg, null);
        insertTree(inst.child, parentDom, null);
      }
    } else {
      inst.child = patch(inst.child, output, parentDom, null);
    }
    firstRender = false;
  };

  inst.renderEffect = createRenderEffect(render, getComponentName(fn));
  inst.renderEffect.run();
  return inst;
}

/** True when a value looks like a VNode (structural, cross-bundle safe). */
function isVNodeLike(value: unknown): value is VNode {
  return (
    typeof value === 'object' &&
    value !== null &&
    'type' in value &&
    'props' in value &&
    'children' in value &&
    Array.isArray((value as VNode).children)
  );
}

/**
 * Normalize a component return value into a single VNode
 * (arrays become fragments).
 */
export function resultToVNode(result: unknown): VNode {
  if (isVNodeLike(result)) {
    return result;
  }
  if (result === null || result === undefined || typeof result === 'boolean') {
    return new VNode(Fragment, {}, null, []);
  }
  if (typeof result === 'string' || typeof result === 'number') {
    return new VNode(Text, { nodeValue: String(result) }, null, []);
  }
  if (Array.isArray(result)) {
    return new VNode(Fragment, {}, null, normalizeChildren(result));
  }
  devWarn(`A component returned an invalid value of type ${typeof result}; rendering nothing.`);
  return new VNode(Fragment, {}, null, []);
}

// ---------------------------------------------------------------------------
// DOM positioning helpers
// ---------------------------------------------------------------------------

/** The first DOM node rendered by an instance subtree, if any. */
export function firstDom(inst: Instance | null): ChildNode | null {
  if (inst === null) {
    return null;
  }
  if (inst.kind === 'element' || inst.kind === 'text') {
    return inst.dom;
  }
  for (const child of inst.children) {
    const dom = firstDom(child);
    if (dom !== null) {
      return dom;
    }
  }
  return null;
}

/** Insert an instance subtree into the DOM before the given anchor. */
export function insertTree(inst: Instance, parentDom: Node, anchor: ChildNode | null): void {
  if (inst.kind === 'element' || inst.kind === 'text') {
    parentDom.insertBefore(inst.dom, anchor);
    return;
  }
  for (const child of inst.children) {
    insertTree(child, parentDom, anchor);
  }
}

// ---------------------------------------------------------------------------
// Unmounting
// ---------------------------------------------------------------------------

/** Tear down an instance: dispose effects, remove listeners and DOM nodes. */
export function unmountInstance(inst: Instance): void {
  if (inst.disposed) {
    return;
  }
  inst.disposed = true;
  switch (inst.kind) {
    case 'text': {
      inst.dom.remove();
      return;
    }
    case 'element': {
      for (const [event, handler] of inst.listeners) {
        inst.dom.removeEventListener(event, handler);
      }
      for (const child of inst.children) {
        unmountInstance(child);
      }
      inst.dom.remove();
      return;
    }
    case 'fragment': {
      for (const child of inst.children) {
        unmountInstance(child);
      }
      return;
    }
    case 'component': {
      if (inst.renderEffect !== null) {
        inst.renderEffect.dispose();
      }
      if (inst.child !== null) {
        unmountInstance(inst.child);
      }
      return;
    }
  }
}

// ---------------------------------------------------------------------------
// Patching
// ---------------------------------------------------------------------------

export function sameType(inst: Instance, vnode: VNode): boolean {
  switch (inst.kind) {
    case 'text':
      return isTextVNode(vnode);
    case 'fragment':
      return isFragmentVNode(vnode);
    case 'element':
      return typeof vnode.type === 'string' && vnode.type === inst.tag;
    case 'component':
      return typeof vnode.type === 'function' && vnode.type === inst.fn;
  }
}

/**
 * Patch an instance against a new VNode. Returns the instance to keep,
 * which may be a replacement when the types differ.
 *
 * `nextDom` is the DOM node the patched subtree must stay before
 * (null = end); it makes positional replacement exact.
 */
export function patch(
  inst: Instance,
  vnode: VNode,
  parentDom: Node,
  nextDom: ChildNode | null,
): Instance {
  if (inst.disposed) {
    return insertNew(vnode, parentDom, nextDom);
  }
  if (!sameType(inst, vnode)) {
    const anchor = firstDom(inst) ?? nextDom;
    unmountInstance(inst);
    return insertNew(vnode, parentDom, anchor);
  }

  switch (inst.kind) {
    case 'text': {
      const text = String(vnode.props.nodeValue ?? '');
      if (inst.text !== text) {
        inst.text = text;
        inst.dom.textContent = text;
      }
      return inst;
    }
    case 'element': {
      applyElementProps(inst.dom, inst.props, vnode.props, inst.listeners, inst.svg);
      inst.props = vnode.props;
      patchChildrenOf(inst, vnode.children);
      return inst;
    }
    case 'fragment': {
      patchChildrenOf(inst, vnode.children);
      return inst;
    }
    case 'component': {
      const propsChanged = !shallowEqual(inst.props, vnode.props);
      const childrenChanged = !childrenEqual(inst.pendingChildren, vnode.children);
      inst.props = vnode.props;
      inst.pendingChildren = vnode.children;
      if ((propsChanged || childrenChanged) && inst.renderEffect !== null) {
        runEffectNow(inst.renderEffect);
      }
      return inst;
    }
  }
}

function insertNew(vnode: VNode, parentDom: Node, anchor: ChildNode | null): Instance {
  const inst = instantiate(vnode, parentDom, false, null);
  insertTree(inst, parentDom, anchor);
  return inst;
}

function childrenEqual(a: VNode[], b: VNode[]): boolean {
  if (a === b) {
    return true;
  }
  if (a.length !== b.length) {
    return false;
  }
  for (let i = 0; i < a.length; i++) {
    const va = a[i];
    const vb = b[i];
    if (va === undefined || vb === undefined) {
      return false;
    }
    if (va === vb) {
      continue;
    }
    if (va.type !== vb.type || va.key !== vb.key || !shallowEqual(va.props, vb.props)) {
      return false;
    }
  }
  return true;
}

/** Patch children of an element or fragment with keyed/positional matching. */
function patchChildrenOf(parent: ElementInstance | FragmentInstance, newChildren: VNode[]): void {
  const parentDom = parent.kind === 'element' ? parent.dom : parent.parentDom;
  const svg = parent.svg;
  const oldChildren = parent.children;

  // Phase 1: match old instances to new vnodes (keyed first, then positional).
  const keyed = new Map<string | number, Instance>();
  for (const old of oldChildren) {
    if (old.key !== null) {
      keyed.set(old.key, old);
    }
  }
  const unkeyed = oldChildren.filter((child) => child.key === null);

  const matched: Array<Instance | null> = new Array(newChildren.length).fill(null);
  let uIdx = 0;
  for (let i = 0; i < newChildren.length; i++) {
    const vnode = newChildren[i]!;
    if (vnode.key !== null) {
      const byKey = keyed.get(vnode.key);
      if (byKey !== undefined) {
        keyed.delete(vnode.key);
        if (sameType(byKey, vnode)) {
          matched[i] = byKey;
        } else {
          unmountInstance(byKey);
        }
      }
      continue;
    }
    const candidate = unkeyed[uIdx];
    if (candidate !== undefined && sameType(candidate, vnode)) {
      matched[i] = candidate;
      uIdx++;
    } else if (candidate !== undefined) {
      unmountInstance(candidate);
      uIdx++;
    }
  }

  // Unmount leftovers.
  for (const leftover of keyed.values()) {
    unmountInstance(leftover);
  }
  for (; uIdx < unkeyed.length; uIdx++) {
    unmountInstance(unkeyed[uIdx]!);
  }

  // Phase 2: patch matched instances, create and append new ones.
  // Positions are normalized afterwards by the reorder pass.
  const result: Instance[] = new Array(newChildren.length);
  for (let i = 0; i < newChildren.length; i++) {
    const vnode = newChildren[i]!;
    const existing = matched[i];
    if (existing === null || existing === undefined) {
      const created = instantiate(vnode, parentDom, svg, null);
      insertTree(created, parentDom, null);
      result[i] = created;
    } else {
      result[i] = patch(existing, vnode, parentDom, null);
    }
  }

  // Phase 3: reorder — walk the new order backwards and move every
  // instance's top-level DOM nodes before the running anchor. Matched
  // instances that were claimed out of order (keyed moves) get relocated
  // here; node identity is preserved.
  let anchor: ChildNode | null = null;
  for (let i = result.length - 1; i >= 0; i--) {
    const inst = result[i];
    if (inst === undefined) {
      continue;
    }
    for (const node of domNodesOf(inst)) {
      if (node !== anchor && node.nextSibling !== anchor) {
        parentDom.insertBefore(node, anchor);
      }
      anchor = node;
    }
  }
  parent.children = result;
}

/** All top-level DOM nodes rendered by an instance, in order. */
function domNodesOf(inst: Instance): ChildNode[] {
  if (inst.kind === 'element' || inst.kind === 'text') {
    return [inst.dom];
  }
  const out: ChildNode[] = [];
  for (const child of inst.children) {
    out.push(...domNodesOf(child));
  }
  return out;
}
