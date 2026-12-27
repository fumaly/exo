/** Server-side rendering entry points. */
import {
  createHeadCollector,
  createRootEnvironment,
  type HeadCollector,
  setSSRMode,
} from '@fumaly/exo-core';
import type { RenderResult, VNode } from '@fumaly/exo-shared';
import { serializeRenderResult, serializeRenderResultAsync, streamRenderResult } from './serialize';

export { escapeAttr, escapeText, serializeVNode } from './serialize';

/**
 * Render a VNode tree to an HTML string synchronously.
 *
 * Components must return synchronously; use `renderPageToString()` for async
 * components. Reactive reads return their current values and effects are
 * disabled, so the output is deterministic for a given tree.
 */
export function renderToString(input: VNode | RenderResult): string {
  setSSRMode(true);
  try {
    return serializeRenderResult(input, false);
  } finally {
    setSSRMode(false);
  }
}

export interface RenderPageOptions {
  head?: {
    title?: string;
    description?: string;
  };
}

export interface RenderedPage {
  html: string;
  head: HeadCollector;
}

/**
 * Render a page to HTML, awaiting async components and collecting head
 * values declared with `useHead()`.
 */
export async function renderPageToString(
  input: VNode | RenderResult,
  options: RenderPageOptions = {},
): Promise<RenderedPage> {
  setSSRMode(true);
  try {
    const head = createHeadCollector();
    if (options.head?.title !== undefined) {
      head.title = options.head.title;
    }
    if (options.head?.description !== undefined) {
      head.description = options.head.description;
    }
    const env = createRootEnvironment({ head });
    const html = await serializeRenderResultAsync(input, false, env);
    return { html, head };
  } finally {
    setSSRMode(false);
  }
}

/**
 * Stream a rendered tree as HTML chunks.
 *
 * Compatibility contract: the stream carries the application body only, and
 * `useHead()` values are not available while streaming (pass head values to
 * the document shell yourself). `hydrate()` runs on fully received DOM, so
 * progressive hydration is not implemented; streaming improves time to first
 * byte for slow async components.
 */
export function renderToStream(input: VNode | RenderResult): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    async start(controller) {
      setSSRMode(true);
      try {
        const env = createRootEnvironment();
        for await (const chunk of streamRenderResult(input, false, env)) {
          controller.enqueue(encoder.encode(chunk));
        }
        controller.close();
      } catch (error) {
        controller.error(error);
      } finally {
        setSSRMode(false);
      }
    },
  });
}
