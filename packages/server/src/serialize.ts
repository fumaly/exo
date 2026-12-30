/**
 * VNode serialization to HTML. The server renderer produces exactly the DOM
 * structure the client renderer would build, which is what makes the output
 * hydratable.
 *
 * Three render modes share the same element/attribute rules:
 * - `serializeVNode`      synchronous (async components are rejected)
 * - `serializeVNodeAsync` awaits async components
 * - `streamVNode`         async generator used by `renderToStream`
 *
 * Security rules:
 * - all text is HTML-escaped
 * - all attribute values are escaped
 * - event handler props are never serialized
 * - `javascript:`-style URLs are refused
 * - there is no raw HTML injection (no dangerouslySetInnerHTML)
 */
import {
  createRootEnvironment,
  describeError,
  getComponentName,
  isContextProvider,
  isErrorBoundary,
  provideContext,
  type RenderEnvironment,
  renderBoundaryFallback,
  withEnvironment,
} from '@fumaly/jango-core';
import {
  BOOLEAN_ATTRS,
  devWarn,
  isDangerousUrl,
  isEventHandlerProp,
  isFragmentVNode,
  isTextVNode,
  mapAttrName,
  type Props,
  SVG_TAGS,
  serializeStyleObject,
  type VNode,
  VOID_ELEMENTS,
} from '@fumaly/jango-shared';

export const ASYNC_START_MARKER = 'jango-async';
export const ASYNC_END_MARKER = 'jango-async-end';

/** Escape text content. */
export function escapeText(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** Escape an attribute value. */
export function escapeAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function isPromiseLike(value: unknown): value is Promise<unknown> {
  return typeof (value as { then?: unknown })?.then === 'function';
}

interface SerializeState {
  env: RenderEnvironment;
  svg: boolean;
}

const ROOT_ENV = createRootEnvironment();

function rootState(isSvg: boolean): SerializeState {
  return { env: ROOT_ENV, svg: isSvg };
}

// ---------------------------------------------------------------------------
// Synchronous
// ---------------------------------------------------------------------------

/** Serialize a VNode (or any render result) to an HTML string. */
export function serializeVNode(
  node: VNode,
  isSvg = false,
  env: RenderEnvironment = ROOT_ENV,
): string {
  return serializeNodeSync(node, { env, svg: isSvg });
}

function serializeNodeSync(node: VNode, state: SerializeState): string {
  if (isTextVNode(node)) {
    return escapeText(String(node.props.nodeValue ?? ''));
  }
  if (isFragmentVNode(node)) {
    return serializeChildrenSync(node.children, state);
  }
  if (typeof node.type === 'string') {
    return serializeElementSync(node, state);
  }
  if (typeof node.type === 'function') {
    return serializeComponentSync(node, state);
  }
  devWarn(`Cannot serialize VNode of type ${String(node.type)}; it was ignored.`);
  return '';
}

function serializeChildrenSync(children: VNode[], state: SerializeState): string {
  let out = '';
  for (const child of children) {
    out += serializeNodeSync(child, state);
  }
  return out;
}

function serializeComponentSync(node: VNode, state: SerializeState): string {
  const fn = node.type as (props: Props) => unknown;
  const name = getComponentName(fn);

  if (isErrorBoundary(fn)) {
    try {
      return serializeChildrenSync(node.children, state);
    } catch (error) {
      notifyBoundary(node, error);
      return serializeResultSync(
        renderBoundaryFallback(node.props as never, error, () => {}),
        state,
      );
    }
  }
  if (isContextProvider(fn)) {
    const childEnv = provideContext(state.env, fn.__jangoContextProvider, node.props.value);
    return serializeChildrenSync(node.children, { env: childEnv, svg: state.svg });
  }

  const props: Props = { ...node.props, children: node.children };
  let result: unknown;
  try {
    result = withEnvironment(state.env, () => fn(props));
  } catch (error) {
    throw new Error(
      `[jango] Component <${name}> threw while rendering on the server: ${describeError(error)}`,
      { cause: error },
    );
  }
  if (isPromiseLike(result)) {
    throw new Error(
      `[jango] Component <${name}> is async. Use renderPageToString()/renderToStream() (which await async components) or make the component synchronous.`,
    );
  }
  return serializeResultSync(result, state);
}

function notifyBoundary(node: VNode, error: unknown): void {
  const onError = node.props.onError;
  if (typeof onError === 'function') {
    try {
      (onError as (error: unknown) => void)(error);
    } catch (hookError) {
      console.error('[jango] ErrorBoundary onError handler failed:', hookError);
    }
  }
}

/** Serialize a component's return value (element, text, array, ...). */
export function serializeRenderResult(result: unknown, isSvg = false): string {
  return serializeResultSync(result, rootState(isSvg));
}

function serializeResultSync(result: unknown, state: SerializeState): string {
  if (result === null || result === undefined || typeof result === 'boolean') {
    return '';
  }
  if (typeof result === 'string' || typeof result === 'number') {
    return escapeText(String(result));
  }
  if (Array.isArray(result)) {
    let out = '';
    for (const child of result) {
      out += serializeResultSync(child, state);
    }
    return out;
  }
  if (isVNodeLike(result)) {
    return serializeNodeSync(result, state);
  }
  if (isPromiseLike(result)) {
    throw new Error(
      '[jango] Async render results require renderPageToString() or renderToStream(). renderToString() is synchronous.',
    );
  }
  devWarn(`A component returned an invalid value of type ${typeof result}; it was ignored.`);
  return '';
}

// ---------------------------------------------------------------------------
// Asynchronous
// ---------------------------------------------------------------------------

/** Serialize any render result, awaiting async components. */
export async function serializeRenderResultAsync(
  result: unknown,
  isSvg = false,
  env: RenderEnvironment = ROOT_ENV,
): Promise<string> {
  return serializeResultAsync(result, { env, svg: isSvg });
}

/** Serialize a VNode tree, awaiting async components. */
export async function serializeVNodeAsync(
  node: VNode,
  isSvg = false,
  env: RenderEnvironment = ROOT_ENV,
): Promise<string> {
  return serializeNodeAsync(node, { env, svg: isSvg });
}

async function serializeNodeAsync(node: VNode, state: SerializeState): Promise<string> {
  if (isTextVNode(node)) {
    return escapeText(String(node.props.nodeValue ?? ''));
  }
  if (isFragmentVNode(node)) {
    return serializeChildrenAsync(node.children, state);
  }
  if (typeof node.type === 'string') {
    return serializeElementAsync(node, state);
  }
  if (typeof node.type === 'function') {
    return serializeComponentAsync(node, state);
  }
  devWarn(`Cannot serialize VNode of type ${String(node.type)}; it was ignored.`);
  return '';
}

async function serializeChildrenAsync(children: VNode[], state: SerializeState): Promise<string> {
  let out = '';
  for (const child of children) {
    out += await serializeNodeAsync(child, state);
  }
  return out;
}

async function serializeComponentAsync(node: VNode, state: SerializeState): Promise<string> {
  const fn = node.type as (props: Props) => unknown;
  const name = getComponentName(fn);

  if (isErrorBoundary(fn)) {
    try {
      return await serializeChildrenAsync(node.children, state);
    } catch (error) {
      notifyBoundary(node, error);
      return serializeResultSync(
        renderBoundaryFallback(node.props as never, error, () => {}),
        state,
      );
    }
  }
  if (isContextProvider(fn)) {
    const childEnv = provideContext(state.env, fn.__jangoContextProvider, node.props.value);
    return serializeChildrenAsync(node.children, { env: childEnv, svg: state.svg });
  }

  const props: Props = { ...node.props, children: node.children };
  let result: unknown;
  let asyncComponent = false;
  try {
    result = withEnvironment(state.env, () => fn(props));
  } catch (error) {
    throw new Error(
      `[jango] Component <${name}> threw while rendering on the server: ${describeError(error)}`,
      { cause: error },
    );
  }
  if (isPromiseLike(result)) {
    asyncComponent = true;
    result = await withEnvironment(state.env, () => result as Promise<unknown>);
  }
  const html = await serializeResultAsync(result, state);
  // Async components are marked so the client can find and replace their
  // server-rendered range during hydration.
  return asyncComponent ? `<!--${ASYNC_START_MARKER}-->${html}<!--${ASYNC_END_MARKER}-->` : html;
}

async function serializeResultAsync(result: unknown, state: SerializeState): Promise<string> {
  if (result === null || result === undefined || typeof result === 'boolean') {
    return '';
  }
  if (typeof result === 'string' || typeof result === 'number') {
    return escapeText(String(result));
  }
  if (Array.isArray(result)) {
    let out = '';
    for (const child of result) {
      out += await serializeResultAsync(child, state);
    }
    return out;
  }
  if (isVNodeLike(result)) {
    return serializeNodeAsync(result, state);
  }
  if (isPromiseLike(result)) {
    return serializeResultAsync(await result, state);
  }
  devWarn(`A component returned an invalid value of type ${typeof result}; it was ignored.`);
  return '';
}

// ---------------------------------------------------------------------------
// Streaming
// ---------------------------------------------------------------------------

/** Stream any render result (see `streamVNode`). */
export async function* streamRenderResult(
  result: unknown,
  isSvg = false,
  env: RenderEnvironment = ROOT_ENV,
): AsyncGenerator<string> {
  yield* streamResult(result, { env, svg: isSvg });
}

/**
 * Serialize a tree as a stream of HTML chunks. Synchronous subtrees are
 * emitted as soon as they are produced; async components suspend the stream
 * until they resolve (no out-of-order flushing).
 */
export async function* streamVNode(
  node: VNode,
  isSvg = false,
  env: RenderEnvironment = ROOT_ENV,
): AsyncGenerator<string> {
  yield* streamNode(node, { env, svg: isSvg });
}

async function* streamNode(node: VNode, state: SerializeState): AsyncGenerator<string> {
  if (isTextVNode(node)) {
    yield escapeText(String(node.props.nodeValue ?? ''));
    return;
  }
  if (isFragmentVNode(node)) {
    yield* streamChildren(node.children, state);
    return;
  }
  if (typeof node.type === 'string') {
    yield* streamElement(node, state);
    return;
  }
  if (typeof node.type === 'function') {
    yield* streamComponent(node, state);
    return;
  }
  devWarn(`Cannot serialize VNode of type ${String(node.type)}; it was ignored.`);
}

async function* streamChildren(children: VNode[], state: SerializeState): AsyncGenerator<string> {
  for (const child of children) {
    yield* streamNode(child, state);
  }
}

async function* streamComponent(node: VNode, state: SerializeState): AsyncGenerator<string> {
  const fn = node.type as (props: Props) => unknown;
  if (isErrorBoundary(fn)) {
    // Errors must be caught before anything is flushed, so boundaries buffer.
    let buffered = '';
    try {
      for await (const chunk of streamChildren(node.children, state)) {
        buffered += chunk;
      }
    } catch (error) {
      notifyBoundary(node, error);
      buffered = serializeResultSync(
        renderBoundaryFallback(node.props as never, error, () => {}),
        state,
      );
    }
    yield buffered;
    return;
  }
  if (isContextProvider(fn)) {
    const childEnv = provideContext(state.env, fn.__jangoContextProvider, node.props.value);
    yield* streamChildren(node.children, { env: childEnv, svg: state.svg });
    return;
  }
  const props: Props = { ...node.props, children: node.children };
  const name = getComponentName(fn);
  let result: unknown;
  let asyncComponent = false;
  try {
    result = withEnvironment(state.env, () => fn(props));
  } catch (error) {
    throw new Error(
      `[jango] Component <${name}> threw while rendering on the server: ${describeError(error)}`,
      { cause: error },
    );
  }
  if (isPromiseLike(result)) {
    asyncComponent = true;
    result = await withEnvironment(state.env, () => result as Promise<unknown>);
  }
  if (asyncComponent) {
    yield `<!--${ASYNC_START_MARKER}-->`;
    yield* streamResult(result, state);
    yield `<!--${ASYNC_END_MARKER}-->`;
    return;
  }
  yield* streamResult(result, state);
}

async function* streamResult(result: unknown, state: SerializeState): AsyncGenerator<string> {
  if (result === null || result === undefined || typeof result === 'boolean') {
    return;
  }
  if (typeof result === 'string' || typeof result === 'number') {
    yield escapeText(String(result));
    return;
  }
  if (Array.isArray(result)) {
    for (const child of result) {
      yield* streamResult(child, state);
    }
    return;
  }
  if (isVNodeLike(result)) {
    yield* streamNode(result, state);
    return;
  }
  if (isPromiseLike(result)) {
    yield* streamResult(await result, state);
    return;
  }
  devWarn(`A component returned an invalid value of type ${typeof result}; it was ignored.`);
}

// ---------------------------------------------------------------------------
// Elements
// ---------------------------------------------------------------------------

function serializeElementSync(node: VNode, state: SerializeState): string {
  const tag = node.type as string;
  const nextSvg = state.svg || SVG_TAGS.has(tag.toLowerCase());
  const attrs = serializeAttributes(node.props, nextSvg);
  const open = attrs ? `<${tag} ${attrs}>` : `<${tag}>`;
  const lower = tag.toLowerCase();

  if (VOID_ELEMENTS.has(lower)) {
    if (node.children.length > 0) {
      devWarn(
        `Void element <${tag}> cannot have children; child nodes were ignored during server rendering.`,
      );
    }
    return open;
  }
  if (lower === 'textarea' && node.props.value !== undefined && node.children.length === 0) {
    const { value: _value, ...restProps } = node.props;
    const valueAttrs = serializeAttributes(restProps, state.svg);
    const valueOpen = valueAttrs ? `<${tag} ${valueAttrs}>` : `<${tag}>`;
    return `${valueOpen}${escapeText(String(node.props.value))}</${tag}>`;
  }
  const children = serializeChildrenSync(node.children, { env: state.env, svg: nextSvg });
  return `${open}${children}</${tag}>`;
}

async function serializeElementAsync(node: VNode, state: SerializeState): Promise<string> {
  const tag = node.type as string;
  const nextSvg = state.svg || SVG_TAGS.has(tag.toLowerCase());
  const attrs = serializeAttributes(node.props, nextSvg);
  const open = attrs ? `<${tag} ${attrs}>` : `<${tag}>`;
  const lower = tag.toLowerCase();

  if (VOID_ELEMENTS.has(lower)) {
    if (node.children.length > 0) {
      devWarn(
        `Void element <${tag}> cannot have children; child nodes were ignored during server rendering.`,
      );
    }
    return open;
  }
  if (lower === 'textarea' && node.props.value !== undefined && node.children.length === 0) {
    const { value: _value, ...restProps } = node.props;
    const valueAttrs = serializeAttributes(restProps, state.svg);
    const valueOpen = valueAttrs ? `<${tag} ${valueAttrs}>` : `<${tag}>`;
    return `${valueOpen}${escapeText(String(node.props.value))}</${tag}>`;
  }
  const children = await serializeChildrenAsync(node.children, { env: state.env, svg: nextSvg });
  return `${open}${children}</${tag}>`;
}

async function* streamElement(node: VNode, state: SerializeState): AsyncGenerator<string> {
  const tag = node.type as string;
  const nextSvg = state.svg || SVG_TAGS.has(tag.toLowerCase());
  const attrs = serializeAttributes(node.props, nextSvg);
  const open = attrs ? `<${tag} ${attrs}>` : `<${tag}>`;
  const lower = tag.toLowerCase();

  if (VOID_ELEMENTS.has(lower)) {
    if (node.children.length > 0) {
      devWarn(
        `Void element <${tag}> cannot have children; child nodes were ignored during server rendering.`,
      );
    }
    yield open;
    return;
  }
  if (lower === 'textarea' && node.props.value !== undefined && node.children.length === 0) {
    const { value: _value, ...restProps } = node.props;
    const valueAttrs = serializeAttributes(restProps, state.svg);
    yield valueAttrs ? `<${tag} ${valueAttrs}>` : `<${tag}>`;
    yield escapeText(String(node.props.value));
    yield `</${tag}>`;
    return;
  }
  yield open;
  for (const child of node.children) {
    yield* streamNode(child, { env: state.env, svg: nextSvg });
  }
  yield `</${tag}>`;
}

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

function serializeAttributes(props: Props, isSvg: boolean): string {
  let out = '';
  for (const [rawName, value] of Object.entries(props)) {
    if (rawName === 'key' || rawName === 'children') {
      continue;
    }
    if (isEventHandlerProp(rawName)) {
      // Event handlers never reach HTML. They are client-only and are
      // attached by the DOM renderer during hydration.
      continue;
    }
    const name = mapAttrName(rawName, isSvg);
    if (isDangerousUrl(name, typeof value === 'string' ? value : '')) {
      devWarn(
        `Refused to serialize a dangerous URL for "${name}". javascript:/vbscript: URLs and non-image data: URLs are blocked.`,
      );
      continue;
    }
    if (value === null || value === undefined || value === false) {
      continue;
    }
    if (name === 'style') {
      const style =
        typeof value === 'object' && value !== null
          ? serializeStyleObject(value as Record<string, string | number | undefined>)
          : String(value);
      out += ` style="${escapeAttr(style)}"`;
      continue;
    }
    if (value === true) {
      out += BOOLEAN_ATTRS.has(name) ? ` ${name}=""` : ` ${name}="true"`;
      continue;
    }
    if (typeof value === 'string' || typeof value === 'number') {
      out += ` ${name}="${escapeAttr(String(value))}"`;
      continue;
    }
    devWarn(
      `Attribute "${rawName}" of type ${typeof value} was ignored during server rendering. Only strings, numbers and booleans are serializable.`,
    );
  }
  return out.trim();
}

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
