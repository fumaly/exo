/**
 * VNode creation and child normalization.
 *
 * `createElement` / `h` is the classic API; the JSX runtime calls
 * `createJsxVNode` with the props object it already built.
 */
import {
  devWarn,
  Fragment,
  type Key,
  type Props,
  type RenderResult,
  Text,
  VNode,
  type VNodeType,
} from '@fumaly/exo-shared';

/**
 * Loosest component shape: accepts any props. Using `never` for the
 * parameter keeps specific component signatures assignable while still
 * rejecting non-functions at compile time.
 */
export type RenderFunction = (props: never) => RenderResult;

export {
  isComponentVNode,
  isElementVNode,
  isFragmentVNode,
  isTextVNode,
  isValidElement,
} from './validators';
export { Fragment, Text };

/** Anything that can appear as a child in `createElement(type, props, ...children)`. */
export type ChildInput = RenderResult;

function textVNode(text: string, key: Key = null): VNode {
  return new VNode(Text, { nodeValue: text }, key, []);
}

/**
 * Normalize any child value into a flat list of VNodes.
 * - null/undefined/boolean children are dropped
 * - string/number become text nodes
 * - arrays are flattened deeply
 * - invalid values produce a development warning and are dropped
 */
export function normalizeChildren(input: unknown): VNode[] {
  const out: VNode[] = [];
  normalizeInto(out, input);
  return out;
}

function normalizeInto(out: VNode[], input: unknown): void {
  if (input === null || input === undefined || typeof input === 'boolean') {
    return;
  }
  if (typeof input === 'string' || typeof input === 'number') {
    out.push(textVNode(String(input)));
    return;
  }
  if (Array.isArray(input)) {
    for (const child of input) {
      normalizeInto(out, child);
    }
    return;
  }
  if (
    typeof input === 'object' &&
    input !== null &&
    'type' in input &&
    'props' in input &&
    'children' in input &&
    Array.isArray((input as VNode).children)
  ) {
    out.push(input as VNode);
    return;
  }
  if (typeof input === 'function') {
    devWarn(
      'A function was passed as a child. If you meant to render a component, use its element: <Component /> instead of Component.',
    );
    return;
  }
  devWarn(
    `Invalid child of type ${typeof input} was ignored. Only elements, strings, numbers, arrays, fragments, null and booleans can be rendered.`,
  );
}

function splitSpecialProps(props: Props | null | undefined): Props {
  if (!props) {
    return {};
  }
  const rest: Props = {};
  let sawRef = false;
  let sawDangerous = false;
  for (const [key, value] of Object.entries(props)) {
    if (key === 'key' || key === 'children') {
      continue; // handled separately
    }
    if (key === 'ref') {
      sawRef = true;
      continue;
    }
    if (key === 'dangerouslySetInnerHTML') {
      sawDangerous = true;
      continue;
    }
    rest[key] = value;
  }
  if (sawRef) {
    devWarn('The "ref" prop is not supported in @fumaly/exo v0.1.0 and was ignored.');
  }
  if (sawDangerous) {
    devWarn(
      'dangerouslySetInnerHTML is intentionally not supported by @fumaly/exo. There is no raw HTML injection; build markup with elements instead.',
    );
  }
  return rest;
}

function extractKey(key: unknown): Key {
  if (key === undefined || key === null) {
    return null;
  }
  if (typeof key !== 'string' && typeof key !== 'number') {
    devWarn('A "key" must be a string or number and was ignored.');
    return null;
  }
  return key;
}

/** Create a VNode using the classic `h(type, props, ...children)` signature. */
export function createElement(
  type: string | RenderFunction | typeof Fragment,
  props?: Props | null,
  ...children: unknown[]
): VNode {
  const key = extractKey(props?.key);
  const cleaned = splitSpecialProps(props);
  const source = children.length > 0 ? children : (props?.children as unknown);
  return new VNode(type as VNodeType, cleaned, key, normalizeChildren(source));
}

export const h = createElement;

/** Create a VNode from an automatic-JSX-runtime call. */
export function createJsxVNode(
  type: string | RenderFunction | typeof Fragment,
  props: Props | null | undefined,
  key?: string | number | null,
): VNode {
  const cleaned = splitSpecialProps(props);
  const resolvedKey = extractKey(key !== undefined ? key : props?.key);
  return new VNode(type as VNodeType, cleaned, resolvedKey, normalizeChildren(props?.children));
}
