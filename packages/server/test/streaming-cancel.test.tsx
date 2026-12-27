// @vitest-environment happy-dom
/** @jsxImportSource @fumaly/exo */

/**
 * Streaming SSR tests. Regression: a cancelled stream kept rendering the rest
 * of the tree (and could error on a closed controller) instead of stopping.
 */

import { component } from '@fumaly/exo';
import { renderToStream, renderToString } from '@fumaly/exo/server';
import type { ComponentFunction } from '@fumaly/exo-shared';
import { describe, expect, it } from 'vitest';

const decoder = new TextDecoder();

describe('renderToStream', () => {
  it('emits a shell followed by the async component markup', async () => {
    const Slow = component((async () => {
      await new Promise((resolve) => setTimeout(resolve, 5));
      return <p>slow</p>;
    }) as unknown as ComponentFunction);
    const response = new Response(
      renderToStream(
        <div>
          <p>fast</p>
          <Slow />
        </div>,
      ),
    );
    const html = await response.text();
    expect(html).toContain('<div>');
    expect(html).toContain('<p>fast</p>');
    expect(html).toContain('<p>slow</p>');
    expect(html).toContain('exo-async');
  });

  it('stops rendering after the consumer cancels', async () => {
    let renderedMarker = false;
    const Slow = component((async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
      return <p>slow</p>;
    }) as unknown as ComponentFunction);
    const Marker = component(() => {
      renderedMarker = true;
      return <p>marker</p>;
    });
    const reader = renderToStream(
      <div>
        <Slow />
        <Marker />
      </div>,
    ).getReader();

    const first = await reader.read();
    expect(first.done).toBe(false);
    expect(decoder.decode(first.value)).toContain('<div>');

    await reader.cancel();
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(renderedMarker).toBe(false);
  });

  it('does not throw when cancel races with a pending async component', async () => {
    const Slow = component((async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
      return <p>slow</p>;
    }) as unknown as ComponentFunction);
    const stream = renderToStream(
      <div>
        <Slow />
      </div>,
    );
    const reader = stream.getReader();
    await reader.read();
    await reader.cancel(new Error('client went away'));
    // The stream is closed for the consumer; a second read reports done.
    const next = await reader.read();
    expect(next.done).toBe(true);
  });

  it('streams the same total markup as renderToString for sync trees', async () => {
    const tree = (
      <ul>
        <li>one</li>
        <li>two</li>
      </ul>
    );
    const streamed = await new Response(renderToStream(tree)).text();
    expect(streamed).toBe(renderToString(tree));
  });
});
