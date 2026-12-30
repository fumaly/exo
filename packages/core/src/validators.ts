/** VNode type predicates. */
import {
  type ComponentFunction,
  Fragment,
  type Props,
  type RenderResult,
  Text,
  type VNode,
} from '@fumaly/jango-shared';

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

export function isValidElement(value: unknown): value is VNode {
  return (
    typeof value === 'object' &&
    value !== null &&
    'type' in value &&
    'props' in value &&
    'children' in value &&
    Array.isArray((value as VNode).children)
  );
}

export type { ComponentFunction, Props, RenderResult };
