/**
 * Head management: `useHead()` lets a page describe its document head from
 * inside the component tree.
 *
 * During SSR the values are collected into a `HeadCollector` and rendered by
 * the document template. On the client the values are applied to the live
 * document (`document.title`, `<meta>`, `<link>`), which is also what makes
 * client-side navigation update the head.
 */

import { devWarn } from '@fumaly/jango-shared';
import { currentHeadCollector } from './env';

export type HeadAttributes = Record<string, string>;

export interface HeadConfig {
  title?: string;
  description?: string;
  meta?: HeadAttributes[];
  link?: HeadAttributes[];
  htmlAttributes?: HeadAttributes;
  bodyAttributes?: HeadAttributes;
}

export interface HeadCollector {
  title: string | undefined;
  description: string | undefined;
  meta: HeadAttributes[];
  link: HeadAttributes[];
  htmlAttributes: HeadAttributes;
  bodyAttributes: HeadAttributes;
}

/** Create an empty collector. */
export function createHeadCollector(): HeadCollector {
  return {
    title: undefined,
    description: undefined,
    meta: [],
    link: [],
    htmlAttributes: {},
    bodyAttributes: {},
  };
}

function normalizeAttributes(attributes: HeadAttributes): HeadAttributes {
  return { ...attributes };
}

/** Merge a head config into a collector (later values win). */
export function mergeHead(collector: HeadCollector, config: HeadConfig): void {
  if (config.title !== undefined) {
    collector.title = config.title;
  }
  if (config.description !== undefined) {
    collector.description = config.description;
  }
  if (config.meta !== undefined) {
    collector.meta = [...collector.meta, ...config.meta.map(normalizeAttributes)];
  }
  if (config.link !== undefined) {
    collector.link = [...collector.link, ...config.link.map(normalizeAttributes)];
  }
  if (config.htmlAttributes !== undefined) {
    Object.assign(collector.htmlAttributes, config.htmlAttributes);
  }
  if (config.bodyAttributes !== undefined) {
    Object.assign(collector.bodyAttributes, config.bodyAttributes);
  }
}

/**
 * Declare document head values from a component.
 *
 * Called during SSR, the values are collected for the document template.
 * Called in the browser, they are applied to the document immediately.
 */
export function useHead(config: HeadConfig): void {
  const collector = currentHeadCollector();
  if (collector !== null) {
    mergeHead(collector, config);
    return;
  }
  if (typeof document !== 'undefined') {
    applyHeadConfig(config);
    return;
  }
  devWarn('useHead() was called outside of a render environment on the server; it was ignored.');
}

function escapeAttribute(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

/** Serialize collected head elements for the document template. */
export function serializeHead(collector: HeadCollector): {
  title: string;
  metaHtml: string;
  linkHtml: string;
  htmlAttributes: string;
  bodyAttributes: string;
} {
  const meta = collector.meta
    .map((attributes) => {
      const rendered = Object.entries(attributes)
        .filter(([, value]) => value !== undefined && value !== null)
        .map(([name, value]) => ` ${name}="${escapeAttribute(String(value))}"`)
        .join('');
      return `<meta data-jango-head${rendered}>`;
    })
    .join('');
  const description =
    collector.description !== undefined
      ? `<meta data-jango-head name="description" content="${escapeAttribute(collector.description)}">`
      : '';
  const link = collector.link
    .map((attributes) => {
      const rendered = Object.entries(attributes)
        .filter(([, value]) => value !== undefined && value !== null)
        .map(([name, value]) => ` ${name}="${escapeAttribute(String(value))}"`)
        .join('');
      return `<link data-jango-head${rendered}>`;
    })
    .join('');
  const attributes = (record: HeadAttributes): string =>
    Object.entries(record)
      .map(([name, value]) => ` ${name}="${escapeAttribute(String(value))}"`)
      .join('');
  return {
    title: collector.title ?? '',
    metaHtml: `${description}${meta}`,
    linkHtml: link,
    htmlAttributes: attributes(collector.htmlAttributes),
    bodyAttributes: attributes(collector.bodyAttributes),
  };
}

const MANAGED_ATTRIBUTE = 'data-jango-head';

/**
 * Apply a head config to the live document. Framework-managed meta/link tags
 * are removed first so navigation does not accumulate stale entries.
 */
export function applyHeadConfig(config: HeadConfig): void {
  if (typeof document === 'undefined') {
    return;
  }
  if (config.title !== undefined) {
    document.title = config.title;
  }
  const head = document.head;
  for (const element of [...head.querySelectorAll(`[${MANAGED_ATTRIBUTE}]`)]) {
    element.remove();
  }
  if (config.description !== undefined) {
    head.appendChild(
      createManagedElement('meta', {
        name: 'description',
        content: config.description,
      }),
    );
  }
  for (const attributes of config.meta ?? []) {
    head.appendChild(createManagedElement('meta', attributes));
  }
  for (const attributes of config.link ?? []) {
    head.appendChild(createManagedElement('link', attributes));
  }
  for (const [name, value] of Object.entries(config.htmlAttributes ?? {})) {
    document.documentElement.setAttribute(name, value);
  }
  for (const [name, value] of Object.entries(config.bodyAttributes ?? {})) {
    document.body.setAttribute(name, value);
  }
}

/** Apply a serialized head collector (from a navigation response). */
export function applyHeadCollector(collector: HeadCollector): void {
  applyHeadConfig({
    title: collector.title,
    description: collector.description,
    meta: collector.meta,
    link: collector.link,
    htmlAttributes: collector.htmlAttributes,
    bodyAttributes: collector.bodyAttributes,
  });
}

function createManagedElement(tag: 'meta' | 'link', attributes: HeadAttributes): Element {
  const element = document.createElement(tag);
  element.setAttribute(MANAGED_ATTRIBUTE, '');
  for (const [name, value] of Object.entries(attributes)) {
    if (value !== undefined && value !== null) {
      element.setAttribute(name, String(value));
    }
  }
  return element;
}
