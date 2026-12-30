/**
 * DOM element creation and prop application shared by mounting, patching
 * and (partially) hydration.
 */
import {
  BOOLEAN_ATTRS,
  eventNameFromProp,
  isDangerousUrl,
  isEventHandlerProp,
  mapAttrName,
  type Props,
  SVG_TAGS,
  serializeStyleObject,
} from '@fumaly/jango-shared';

export const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';

export function createDomElement(tag: string, svg: boolean): Element {
  if (svg) {
    return document.createElementNS(SVG_NAMESPACE, tag);
  }
  return document.createElement(tag);
}

/** DOM properties assigned directly instead of via setAttribute. */
const DOM_PROPERTIES = new Set([
  'value',
  'checked',
  'selected',
  'disabled',
  'readOnly',
  'multiple',
  'indeterminate',
  'noValidate',
]);

function setAttr(el: Element, name: string, value: string): void {
  if (value === '') {
    el.setAttribute(name, '');
  } else {
    el.setAttribute(name, value);
  }
}

/** Apply a non-event prop to a DOM element. */
export function setDomProp(el: Element, rawName: string, value: unknown, svg: boolean): void {
  if (rawName === 'key' || rawName === 'children') {
    return;
  }
  if (isDangerousUrl(mapAttrName(rawName, svg), typeof value === 'string' ? value : '')) {
    return; // dangerous URLs are never applied
  }
  if (rawName === 'style') {
    if (typeof value === 'object' && value !== null) {
      el.setAttribute(
        'style',
        serializeStyleObject(value as Record<string, string | number | undefined>),
      );
    } else if (value !== null && value !== undefined) {
      el.setAttribute('style', String(value));
    } else {
      el.removeAttribute('style');
    }
    return;
  }

  const name = mapAttrName(rawName, svg);

  if (value === null || value === undefined || value === false) {
    el.removeAttribute(name);
    return;
  }
  if (value === true) {
    if (BOOLEAN_ATTRS.has(name)) {
      el.setAttribute(name, '');
    } else {
      el.setAttribute(name, 'true');
    }
    return;
  }
  if (typeof value === 'function' || typeof value === 'object') {
    return; // objects other than style are not serializable to the DOM
  }
  if (!svg && DOM_PROPERTIES.has(name) && name in el) {
    // Live properties (input.value etc.) must be assigned, not set as
    // attributes, so updates are visible immediately.
    (el as unknown as Record<string, unknown>)[name] = value;
    return;
  }
  setAttr(el, name, String(value));
}

/** Remove a prop that no longer exists. */
export function removeDomProp(el: Element, rawName: string, svg: boolean): void {
  if (rawName === 'key' || rawName === 'children') {
    return;
  }
  if (rawName === 'style') {
    el.removeAttribute('style');
    return;
  }
  const name = mapAttrName(rawName, svg);
  if (!svg && DOM_PROPERTIES.has(name) && name in el) {
    const property = (el as unknown as Record<string, unknown>)[name];
    if (typeof property === 'boolean') {
      (el as unknown as Record<string, boolean>)[name] = false;
    } else {
      (el as unknown as Record<string, string>)[name] = '';
    }
    return;
  }
  el.removeAttribute(name);
}

/** Diff and apply props between two renders, updating listeners in place. */
export function applyElementProps(
  el: Element,
  oldProps: Props,
  newProps: Props,
  listeners: Map<string, EventListener>,
  svg: boolean,
): void {
  for (const [name, handler] of listeners) {
    const nextHandler = readHandler(newProps, name);
    if (nextHandler === undefined || nextHandler !== handler) {
      el.removeEventListener(name, handler);
      listeners.delete(name);
    }
  }
  for (const name of Object.keys(oldProps)) {
    if (!(name in newProps) && !isEventHandlerProp(name)) {
      removeDomProp(el, name, svg);
    }
  }
  for (const [name, value] of Object.entries(newProps)) {
    if (isEventHandlerProp(name)) {
      const eventName = eventNameFromProp(name);
      const handler = value as EventListener;
      if (typeof handler === 'function' && listeners.get(eventName) !== handler) {
        listeners.set(eventName, handler);
        el.addEventListener(eventName, handler);
      }
      continue;
    }
    if (Object.is(oldProps[name], value)) {
      continue;
    }
    setDomProp(el, name, value, svg);
  }
}

function readHandler(props: Props, eventName: string): EventListener | undefined {
  for (const [name, value] of Object.entries(props)) {
    if (isEventHandlerProp(name) && eventNameFromProp(name) === eventName) {
      return value as EventListener;
    }
  }
  return undefined;
}

/** Attach only event listeners (used during hydration; attributes already exist). */
export function attachListenersOnly(
  el: Element,
  props: Props,
  listeners: Map<string, EventListener>,
): void {
  for (const [name, value] of Object.entries(props)) {
    if (isEventHandlerProp(name) && typeof value === 'function') {
      const eventName = eventNameFromProp(name);
      listeners.set(eventName, value as EventListener);
      el.addEventListener(eventName, value as EventListener);
    }
  }
}

export function isSvgTag(tag: string): boolean {
  return SVG_TAGS.has(tag);
}
