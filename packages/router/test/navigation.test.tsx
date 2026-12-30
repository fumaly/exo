// @vitest-environment happy-dom
/** @jsxImportSource jango-web */

/**
 * Client router regression tests:
 * - a slow navigation must not overwrite a newer navigation
 * - GET form submissions navigate with a query string and no request body
 * - the document title always follows the route (or the app name fallback)
 */

import { component, h, mount, unmount } from 'jango-web';
import { type ClientRoute, createRouter, Form, RouterRoot } from 'jango-web/router';
import { afterEach, describe, expect, it } from 'vitest';

const initial = {
  path: '/',
  params: {},
  query: {},
  data: { page: undefined, layouts: [] },
  actionData: null,
  metadata: null,
  status: 200,
};

function payloadResponse(
  path: string,
  body: { title?: string } | null,
  delay = 0,
  query: Record<string, string> = {},
): Promise<Response> {
  const payload = {
    path,
    params: {},
    query,
    status: 200,
    data: { page: { title: body?.title ?? null }, layouts: [] },
    actionData: null,
    metadata: body?.title !== undefined ? { title: body.title } : null,
  };
  return new Promise((resolve) => {
    setTimeout(() => resolve(new Response(JSON.stringify(payload), { status: 200 })), delay);
  });
}

function pageRoute(
  path: string,
  segments: string[],
  Page: ReturnType<typeof component>,
): ClientRoute {
  return {
    kind: 'page',
    path,
    segments,
    layouts: [],
    loadPage: async () => ({ default: Page }),
    initialModule: { default: Page },
  };
}

const mounted: Array<() => void> = [];

afterEach(() => {
  for (const dispose of mounted.splice(0)) {
    dispose();
  }
  document.body.innerHTML = '';
});

describe('navigation races', () => {
  it('keeps the latest navigation when an earlier one resolves later', async () => {
    const root = document.createElement('div');
    document.body.appendChild(root);
    const Home = component(() => <h1>home</h1>);
    const Slow = component(() => <h1>slow</h1>);
    const Fast = component(() => <h1>fast</h1>);
    const fetcher = (async (input: RequestInfo | URL) => {
      const url = decodeURIComponent(String(input));
      return url.includes('/slow')
        ? payloadResponse('/slow', { title: 'slow' }, 60)
        : payloadResponse('/fast', { title: 'fast' }, 1);
    }) as typeof fetch;

    const router = createRouter({
      routes: [
        pageRoute('/', [], Home),
        pageRoute('/slow', ['slow'], Slow),
        pageRoute('/fast', ['fast'], Fast),
      ],
      app: null,
      initial,
      fetcher,
    });
    mounted.push(() => {
      unmount(root);
      router.destroy();
    });
    mount(h(RouterRoot, { router }), root);

    void router.navigate('/slow');
    void router.navigate('/fast');
    await new Promise((resolve) => setTimeout(resolve, 120));

    expect(root.textContent).toBe('fast');
    expect(window.location.pathname).toBe('/fast');
    expect(document.title).toBe('fast');
    expect(router.snapshot.value.status).toBe('idle');
    expect(router.route.value.path).toBe('/fast');
  });
});

describe('GET forms', () => {
  it('navigates with the form fields in the query string and no body', async () => {
    const root = document.createElement('div');
    document.body.appendChild(root);
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, init });
      const parsed = new URL(url, 'http://localhost:3000');
      const query = Object.fromEntries(parsed.searchParams);
      const path = parsed.searchParams.get('path') ?? '/';
      return new Response(
        JSON.stringify({
          path: path.split('?')[0],
          params: {},
          query: q(query),
          status: 200,
          data: { page: undefined, layouts: [] },
          actionData: null,
          metadata: null,
        }),
        { status: 200 },
      );
    }) as typeof fetch;
    function q(record: Record<string, string>): Record<string, string> {
      return record;
    }
    const Page = component(() => (
      <Form method="get" action="/">
        <input name="q" />
        <button type="submit">search</button>
      </Form>
    ));
    const router = createRouter({
      routes: [pageRoute('/', [], Page)],
      app: null,
      initial,
      fetcher,
    });
    mounted.push(() => {
      unmount(root);
      router.destroy();
    });
    mount(h(RouterRoot, { router }), root);

    const field = root.querySelector('input') as HTMLInputElement;
    field.value = 'jango rocks';
    root
      .querySelector('form')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await new Promise((resolve) => setTimeout(resolve, 30));

    expect(calls).toHaveLength(1);
    expect(calls[0]?.init?.method ?? 'GET').toBe('GET');
    expect(calls[0]?.init?.body).toBeUndefined();
    expect(decodeURIComponent(String(calls[0]?.url))).toContain('q=jango+rocks');
    expect(window.location.search).toBe('?q=jango+rocks');
  });
});

describe('head updates', () => {
  it('falls back to the app name when a page has no metadata', async () => {
    const root = document.createElement('div');
    document.body.appendChild(root);
    const Home = component(() => <h1>home</h1>);
    const First = component(() => <h1>first</h1>);
    const Second = component(() => <h1>second</h1>);
    const fetcher = (async (input: RequestInfo | URL) => {
      const url = decodeURIComponent(String(input));
      return url.includes('/second')
        ? payloadResponse('/second', null, 1)
        : payloadResponse('/first', { title: 'First page' }, 1);
    }) as typeof fetch;

    const router = createRouter({
      routes: [
        pageRoute('/', [], Home),
        pageRoute('/first', ['first'], First),
        pageRoute('/second', ['second'], Second),
      ],
      app: null,
      initial,
      fetcher,
      appName: 'My jango App',
      appDescription: 'An jango application',
    });
    mounted.push(() => {
      unmount(root);
      router.destroy();
    });
    mount(h(RouterRoot, { router }), root);

    await router.navigate('/first');
    expect(document.title).toBe('First page');

    await router.navigate('/second');
    expect(document.title).toBe('My jango App');
  });
});
