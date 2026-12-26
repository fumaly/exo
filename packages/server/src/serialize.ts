/**
 * VNode to HTML serialization. The server renderer produces exactly the
 * DOM structure the client renderer would build, which is what makes the
 * output hydratable.
 *
 * Security rules:
 * - all text is HTML-escaped
 * - all attribute values are escaped
 * - event handler props are never serialized
 * - `javascript:`-style URLs are refused
 * - there is no raw HTML injection (no dangerouslySetInnerHTML)
 */

import { getComponentName } from '@exo-js/core';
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
} from '@exo-js/shared';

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

/** Serialize a VNode (or any render result) to an HTML string. */
export function serializeVNode(node: VNode, isSvg = false): string {
  if (isTextVNode(node)) {
    return escapeText(String(node.props.nodeValue ?? ''));
  }
  if (isFragmentVNode(node)) {
    return node.children.map((child) => serializeVNode(child, isSvg)).join('');
  }
  if (typeof node.type === 'string') {
    return serializeElement(node, isSvg);
  }
  if (typeof node.type === 'function') {
    return serializeComponent(node, isSvg);
  }
  devWarn(`Cannot serialize VNode of type ${String(node.type)}; it was ignored.`);
  return '';
}

function serializeComponent(node: VNode, isSvg: boolean): string {
  const fn = node.type as (props: Props) => unknown;
  const props: Props = { ...node.props, children: node.children };
  let result: unknown;
  try {
    result = fn(props);
  } catch (error) {
    throw new Error(
      `[exo] Component <${getComponentName(fn)}> threw while rendering on the server: ${
        error instanceof Error ? error.message : String(error)
      }`,
      { cause: error },
    );
  }
  if (isPromiseLike(result)) {
    throw new Error(
      `[exo] Component <${getComponentName(fn)}> returned a Promise. Async components and data streaming are not supported in @fumaly/exo v0.1.0.`,
    );
  }
  return serializeRenderResult(result, isSvg);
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

/** Serialize a component's return value (element, text, array, ...). */
export function serializeRenderResult(result: unknown, isSvg: boolean): string {
  if (result === null || result === undefined || typeof result === 'boolean') {
    return '';
  }
  if (typeof result === 'string' || typeof result === 'number') {
    return escapeText(String(result));
  }
  if (Array.isArray(result)) {
    return result.map((child) => serializeRenderResult(child, isSvg)).join('');
  }
  if (isVNodeLike(result)) {
    return serializeVNode(result, isSvg);
  }
  if (isPromiseLike(result)) {
    throw new Error(
      '[exo] Async render results are not supported in @fumaly/exo v0.1.0. Components must return elements synchronously.',
    );
  }
  devWarn(`A component returned an invalid value of type ${typeof result}; it was ignored.`);
  return '';
}

function serializeElement(node: VNode, isSvg: boolean): string {
  const tag = node.type as string;
  const nextSvg = isSvg || SVG_TAGS.has(tag.toLowerCase());
  const attrs = serializeAttributes(node.props, nextSvg);
  const open = attrs ? `<${tag} ${attrs}>` : `<${tag}>`;

  if (VOID_ELEMENTS.has(tag.toLowerCase())) {
    if (node.children.length > 0) {
      devWarn(
        `Void element <${tag}> cannot have children; child nodes were ignored during server rendering.`,
      );
    }
    return open;
  }

  // A `value` prop on <textarea> serializes as its text content.
  if (
    tag.toLowerCase() === 'textarea' &&
    node.props.value !== undefined &&
    node.children.length === 0
  ) {
    const { value: _value, ...restProps } = node.props;
    const valueAttrs = serializeAttributes(restProps, isSvg);
    const valueOpen = valueAttrs ? `<${tag} ${valueAttrs}>` : `<${tag}>`;
    return `${valueOpen}${escapeText(String(node.props.value))}</${tag}>`;
  }

  const children = node.children.map((child) => serializeVNode(child, nextSvg)).join('');
  return `${open}${children}</${tag}>`;
}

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
