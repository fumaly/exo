/**
 * Instance creation, patching and unmounting for the browser DOM renderer.
 *
 * Components are wrapped in render effects: re-rendering happens when their
 * reactive dependencies change, and the resulting VNode tree is diffed
 * against the previous one. Keyed children are matched by key, unkeyed
 * children positionally.
 *
 * Context providers extend the render environment; error boundaries catch
 * render/patch failures in their subtree; async components render a sentinel
 * until their promise resolves.
 *
 * Hydration mismatch policy: when the server HTML does not match the client
 * VNode at a position, that node is replaced by a client-rendered subtree
 * and a development warning is emitted.
 */
import {
  createRenderEffect,
  currentEnvironmentValue,
  describeError,
  getComponentName,
  isContextProvider,
  isErrorBoundary,
  normalizeChildren,
  provideContext,
  renderBoundaryFallback,
  runEffectNow,
  withEnvironment,
} from '@fumaly/jango-core';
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
} from '@fumaly/jango-shared';
import { applyElementProps, attachListenersOnly, createDomElement, isSvgTag } from './dom';
import type {
  ComponentInstance,
  ElementInstance,
  FragmentInstance,
  Instance,
  TextInstance,
} from './types';

export const ASYNC_START_MARKER = 'jango-async';
export const ASYNC_END_MARKER = 'jango-async-end';

/** Cursor over existing DOM nodes used during hydration. */
export interface HydrationCursor {
  node: ChildNode | null;
}

function isPromiseLike(value: unknown): value is Promise<unknown> {
  return typeof (value as { then?: unknown })?.then === 'function';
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
  for (const child of vnodes) {
    children.push(instantiate(child, parentDom, svg, cursor));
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
      restoreFormValues(existing, vnode.props);
      const childCursor: HydrationCursor = { node: existing.firstChild };
      inst.children = instantiateChildren(vnode.children, existing, isSvg, childCursor);
      return inst;
    }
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

/**
 * Browsers reset form state while parsing HTML; restore the server-rendered
 * value/checked props so hydration keeps user-visible state identical.
 */
function restoreFormValues(el: Element, props: Props): void {
  if (el.tagName === 'INPUT') {
    const input = el as HTMLInputElement;
    if (typeof props.value === 'string' || typeof props.value === 'number') {
      const value = String(props.value);
      if (input.value !== value) {
        input.value = value;
      }
    }
    if (props.checked === true && !input.checked) {
      input.checked = true;
    }
  } else if (el.tagName === 'TEXTAREA') {
    const textarea = el as HTMLTextAreaElement;
    if (typeof props.value === 'string' && textarea.value !== props.value) {
      textarea.value = props.value;
    }
  } else if (el.tagName === 'SELECT' && typeof props.value === 'string') {
    (el as HTMLSelectElement).value = props.value;
  }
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
  const parentEnv = currentEnvironmentValue();
  const env = isContextProvider(fn)
    ? provideContext(parentEnv, fn.__jangoContextProvider, vnode.props.value)
    : parentEnv;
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
    env,
    boundary: isErrorBoundary(fn),
    caught: null,
    async: null,
    children: [],
  };

  let firstRender = true;

  const render = (): void => {
    if (inst.disposed) {
      return;
    }
    try {
      withEnvironment(env, () => renderComponent(inst, cursor, firstRender));
      firstRender = false;
    } catch (error) {
      if (!inst.boundary) {
        throw error instanceof Error
          ? error
          : new Error(`[jango] Component <${getComponentName(fn)}> failed: ${String(error)}`);
      }
      applyBoundaryFailure(inst, cursor, error);
    }
  };

  inst.renderEffect = createRenderEffect(render, getComponentName(fn), { adopt: false });
  inst.renderEffect.run();
  return inst;
}

function renderComponent(
  inst: ComponentInstance,
  cursor: HydrationCursor | null,
  firstRender: boolean,
): void {
  const fn = inst.fn;
  const props: Props = { ...inst.props, children: inst.pendingChildren };

  if (inst.boundary) {
    inst.caught = null;
    applyOutput(inst, resultToVNode(props.children), cursor, firstRender);
    return;
  }

  if (isContextProvider(fn)) {
    applyOutput(inst, resultToVNode(props.children), cursor, firstRender);
    return;
  }

  let result: unknown;
  try {
    result = fn(props);
  } catch (error) {
    throw new Error(
      `[jango] Component <${getComponentName(fn)}> threw while rendering on the client: ${describeError(error)}`,
      { cause: error },
    );
  }

  if (isPromiseLike(result)) {
    beginAsyncRender(inst, result as Promise<unknown>, cursor, firstRender);
    return;
  }
  applyOutput(inst, resultToVNode(result), cursor, firstRender);
}

function applyOutput(
  inst: ComponentInstance,
  output: VNode,
  cursor: HydrationCursor | null,
  firstRender: boolean,
): void {
  if (inst.child === null) {
    if (cursor !== null && firstRender) {
      inst.child = instantiate(output, inst.parentDom, inst.svg, cursor);
      return;
    }
    const created = instantiate(output, inst.parentDom, inst.svg, null);
    insertTree(created, inst.parentDom, anchorFor(inst));
    inst.child = created;
    return;
  }
  inst.child = patch(inst.child, output, inst.parentDom, anchorFor(inst));
}

/** Where a freshly created/patched subtree should be anchored. */
function anchorFor(inst: ComponentInstance): ChildNode | null {
  return inst.async?.sentinel ?? null;
}

function beginAsyncRender(
  inst: ComponentInstance,
  promise: Promise<unknown>,
  cursor: HydrationCursor | null,
  firstRender: boolean,
): void {
  if (inst.async === null) {
    inst.async = { token: 0, sentinel: null, hydrateRange: null };
  }
  const state = inst.async;
  state.token += 1;
  const token = state.token;

  if (firstRender && cursor !== null) {
    const range = findAsyncRange(cursor.node);
    if (range !== null) {
      state.hydrateRange = range;
      cursor.node = range.end.nextSibling;
    }
  }
  if (state.hydrateRange === null && state.sentinel === null) {
    const sentinel = document.createComment('jango:async');
    if (cursor !== null && cursor.node !== null) {
      inst.parentDom.insertBefore(sentinel, cursor.node);
    } else {
      inst.parentDom.appendChild(sentinel);
    }
    state.sentinel = sentinel;
  }

  promise.then(
    (resolved) => {
      if (inst.disposed || state.token !== token) {
        return;
      }
      try {
        const output = resultToVNode(resolved);
        const range = state.hydrateRange;
        if (range !== null) {
          state.hydrateRange = null;
          const anchor = range.end.nextSibling;
          const created = instantiate(output, inst.parentDom, inst.svg, null);
          insertTree(created, inst.parentDom, anchor);
          removeRange(range.start, range.end);
          inst.child = created;
          return;
        }
        withEnvironment(inst.env, () => {
          if (inst.child === null) {
            const created = instantiate(output, inst.parentDom, inst.svg, null);
            insertTree(created, inst.parentDom, state.sentinel);
            inst.child = created;
          } else {
            inst.child = patch(inst.child, output, inst.parentDom, state.sentinel);
          }
        });
      } catch (error) {
        handleAsyncError(inst, error);
      }
    },
    (error: unknown) => {
      if (inst.disposed || state.token !== token) {
        return;
      }
      handleAsyncError(inst, error);
    },
  );
}

function handleAsyncError(inst: ComponentInstance, error: unknown): void {
  if (inst.boundary) {
    applyBoundaryFailure(inst, null, error);
    return;
  }
  console.error(`[jango] Async component <${getComponentName(inst.fn)}> failed:`, error);
}

function removeRange(start: ChildNode, end: ChildNode): void {
  let node: ChildNode | null = start;
  while (node !== null) {
    const next: ChildNode | null = node.nextSibling;
    node.remove();
    if (node === end) {
      break;
    }
    node = next;
  }
}

/** Find the server-rendered `<!--jango-async-->…<!--jango-async-end-->` range. */
function findAsyncRange(node: ChildNode | null): { start: Comment; end: Comment } | null {
  if (node === null || node.nodeType !== Node.COMMENT_NODE) {
    return null;
  }
  if ((node as Comment).data !== ASYNC_START_MARKER) {
    return null;
  }
  const start = node as Comment;
  let depth = 1;
  let scan = node.nextSibling;
  while (scan !== null) {
    if (scan.nodeType === Node.COMMENT_NODE) {
      const data = (scan as Comment).data;
      if (data === ASYNC_START_MARKER) {
        depth += 1;
      } else if (data === ASYNC_END_MARKER) {
        depth -= 1;
        if (depth === 0) {
          return { start, end: scan as Comment };
        }
      }
    }
    scan = scan.nextSibling;
  }
  return null;
}

function applyBoundaryFailure(
  inst: ComponentInstance,
  cursor: HydrationCursor | null,
  error: unknown,
): void {
  inst.caught = error;
  notifyBoundary(inst, error);
  const reset = (): void => {
    if (inst.disposed) {
      return;
    }
    inst.caught = null;
    if (inst.renderEffect !== null) {
      runEffectNow(inst.renderEffect);
    }
  };
  const fallback = renderBoundaryFallback(
    { ...inst.props, fallback: inst.props.fallback as never } as never,
    error,
    reset,
  );
  const output = resultToVNode(fallback);
  withEnvironment(inst.env, () => {
    if (inst.child === null) {
      const created = instantiate(output, inst.parentDom, inst.svg, cursor);
      insertTree(created, inst.parentDom, anchorFor(inst));
      inst.child = created;
      return;
    }
    inst.child = patch(inst.child, output, inst.parentDom, anchorFor(inst));
  });
}

function notifyBoundary(inst: ComponentInstance, error: unknown): void {
  const onError = inst.props.onError;
  if (typeof onError === 'function') {
    try {
      (onError as (error: unknown) => void)(error);
    } catch (hookError) {
      console.error('[jango] ErrorBoundary onError handler failed:', hookError);
    }
  }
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

/** Normalize a component return value into a single VNode. */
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
  if (inst.kind === 'component') {
    const inner = firstDom(inst.child);
    return inner ?? inst.async?.sentinel ?? null;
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
  if (inst.kind === 'component') {
    if (inst.child !== null) {
      insertTree(inst.child, parentDom, anchor);
    }
    if (inst.async?.sentinel != null) {
      if (anchor !== null) {
        parentDom.insertBefore(inst.async.sentinel, anchor);
      } else if (inst.async.sentinel.parentNode !== parentDom) {
        parentDom.appendChild(inst.async.sentinel);
      }
    }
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
      inst.async?.sentinel?.remove();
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
  // A provider's value is baked into the render environment of its subtree,
  // so a changed value requires a fresh subtree (patched instances keep the
  // environment they were created with).
  if (
    inst.kind === 'component' &&
    isContextProvider(inst.fn) &&
    isContextProvider(vnode.type) &&
    !Object.is(inst.props.value, vnode.props.value)
  ) {
    const anchor = firstDom(inst) ?? nextDom;
    unmountInstance(inst);
    return insertNew(vnode, parentDom, anchor);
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
      inst.boundary = isErrorBoundary(vnode.type as ComponentFunction);
      // Providers and error boundaries only forward `children`. A deep child
      // change is invisible to the shallow comparison above, so they always
      // re-render; their output is diffed like any other component.
      const forwardsChildren = isContextProvider(vnode.type as ComponentFunction) || inst.boundary;
      if (propsChanged || childrenChanged || forwardsChildren) {
        if (inst.caught !== null) {
          // Retry a failed boundary when its props change.
          inst.caught = null;
        }
        if (inst.renderEffect !== null) {
          runEffectNow(inst.renderEffect);
        }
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

  for (const leftover of keyed.values()) {
    unmountInstance(leftover);
  }
  for (; uIdx < unkeyed.length; uIdx++) {
    unmountInstance(unkeyed[uIdx]!);
  }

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

  // Reorder: walk the new order backwards and move every instance's
  // top-level DOM nodes before the running anchor. Node identity is
  // preserved for keyed moves. Each instance's nodes are visited in reverse
  // so multi-root subtrees (fragments, component roots) keep their order.
  let anchor: ChildNode | null = null;
  for (let i = result.length - 1; i >= 0; i--) {
    const inst = result[i];
    if (inst === undefined) {
      continue;
    }
    const nodes = domNodesOf(inst);
    for (let j = nodes.length - 1; j >= 0; j--) {
      const node = nodes[j]!;
      if (node !== anchor && node.nextSibling !== anchor) {
        parentDom.insertBefore(node, anchor);
      }
      anchor = node;
    }
  }
  parent.children = result;
}

/** All top-level DOM nodes rendered by an instance, in document order. */
function domNodesOf(inst: Instance): ChildNode[] {
  if (inst.kind === 'element' || inst.kind === 'text') {
    return [inst.dom];
  }
  const out: ChildNode[] = [];
  if (inst.kind === 'component') {
    if (inst.child !== null) {
      out.push(...domNodesOf(inst.child));
    }
    // Async sentinels sit after the rendered child (see beginAsyncRender).
    if (inst.async?.sentinel != null) {
      out.push(inst.async.sentinel);
    }
    return out;
  }
  for (const child of inst.children) {
    out.push(...domNodesOf(child));
  }
  return out;
}
