/** Server-side rendering entry points. */
import {
  beginSSR,
  createHeadCollector,
  createRootEnvironment,
  endSSR,
  type HeadCollector,
} from '@fumaly/jango-core';
import type { RenderResult, VNode } from '@fumaly/jango-shared';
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
  beginSSR();
  try {
    return serializeRenderResult(input, false);
  } finally {
    endSSR();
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
  beginSSR();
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
    endSSR();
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
  let cancelled = false;
  let iterator: AsyncIterator<string> | null = null;
  return new ReadableStream<Uint8Array>({
    async start(controller) {
      beginSSR();
      try {
        const env = createRootEnvironment();
        iterator = streamRenderResult(input, false, env)[Symbol.asyncIterator]();
        for (;;) {
          const next = await iterator.next();
          if (cancelled) {
            return;
          }
          if (next.done === true) {
            controller.close();
            return;
          }
          controller.enqueue(encoder.encode(next.value));
        }
      } catch (error) {
        // A cancelled stream must not surface render errors to the consumer.
        if (!cancelled) {
          controller.error(error);
        }
      } finally {
        endSSR();
      }
    },
    cancel() {
      cancelled = true;
      // Close the generator so the renderer stops producing chunks instead of
      // finishing work nobody will read.
      void iterator?.return?.(undefined).catch(() => undefined);
    },
  });
}
