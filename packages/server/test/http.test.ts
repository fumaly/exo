import { component, h } from '@fumaly/jango-core';
import type { ApiRouteRecord, PageRouteRecord, RouteRecord } from '@fumaly/jango-router';
import {
  type ApiModule,
  createRequestHandler,
  createServer,
  type HandlerOptions,
  type PageAssets,
} from '@fumaly/jango-server';
import type { ComponentFunction, Props } from '@fumaly/jango-shared';
import { afterAll, describe, expect, it } from 'vitest';

const servers: Array<() => Promise<void>> = [];
afterAll(async () => {
  for (const close of servers.splice(0)) {
    await close();
  }
});

function page(
  path: string,
  segments: string[],
  // `never` parameter accepts components with any props (contravariance).
  render: (props: never) => unknown,
  metadata?: { title?: string; description?: string },
): PageRouteRecord {
  return {
    kind: 'page',
    path,
    segments,
    file: `virtual:${path}`,
    layouts: [],
    errorFile: null,
    loadingFile: null,
    notFoundFile: null,
    group: null,
    layoutModules: [],
    errorModule: null,
    loadingModule: null,
    notFoundModule: null,
    load: async () => ({ default: render, metadata }),
  };
}

function api(path: string, segments: string[], handlers: ApiModule): ApiRouteRecord {
  return {
    kind: 'api',
    path,
    segments,
    file: `virtual:${path}`,
    load: async () => handlers,
  };
}

function handlerOptions(
  routes: RouteRecord[],
  overrides: Partial<HandlerOptions> = {},
): HandlerOptions {
  return {
    app: null,
    routes,
    assets: { pages: {} as Record<string, PageAssets> },
    mode: 'development',
    appName: 'Test App',
    appDescription: '',
    staticDir: null,
    notFoundRoute: null,
    ...overrides,
  };
}

function request(path: string, init: RequestInit = {}): Request {
  return new Request(`http://localhost${path}`, init);
}

const Hello: ComponentFunction<Props> = () => h('div', null, h('h1', null, 'Hello'));

describe('request handler: pages', () => {
  it('renders a page at its route', async () => {
    const handler = createRequestHandler(handlerOptions([page('/', [], Hello)]));
    const response = await handler(request('/'));
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('text/html; charset=utf-8');
    const html = await response.text();
    expect(html).toContain('<!DOCTYPE html>');
    expect(html).toContain('<div><h1>Hello</h1></div>');
    expect(html).toContain('<title>Test App</title>');
  });

  it('renders nested routes and uses page metadata', async () => {
    const handler = createRequestHandler(
      handlerOptions([page('/about', ['about'], Hello, { title: 'About Us' })]),
    );
    const response = await handler(request('/about'));
    const html = await response.text();
    expect(html).toContain('<title>About Us</title>');
  });

  it('matches dynamic routes and passes params', async () => {
    const Blog: ComponentFunction<{ params: Record<string, string> }> = (props) =>
      h('p', null, `slug:${props.params.slug}`);
    const handler = createRequestHandler(
      handlerOptions([page('/blog/:slug', ['blog', ':slug'], Blog)]),
    );
    const response = await handler(request('/blog/hello-world'));
    const html = await response.text();
    expect(html).toContain('slug:hello-world');
  });

  it('prefers static routes over dynamic ones', async () => {
    const Static: ComponentFunction<Props> = () => h('p', null, 'static');
    const Dynamic: ComponentFunction<{ params: Record<string, string> }> = (props) =>
      h('p', null, `dyn:${props.params.slug}`);
    // Routes arrive sorted by precedence (static before dynamic).
    const handler = createRequestHandler(
      handlerOptions([
        page('/blog/new', ['blog', 'new'], Static),
        page('/blog/:slug', ['blog', ':slug'], Dynamic),
      ]),
    );
    expect(await (await handler(request('/blog/new'))).text()).toContain('static');
    expect(await (await handler(request('/blog/other'))).text()).toContain('dyn:other');
  });

  it('supports query strings', async () => {
    const Q: ComponentFunction<Props> = (props) =>
      h('p', null, `q=${(props.query as URLSearchParams | undefined)?.get('q')}`);
    const handler = createRequestHandler(handlerOptions([page('/', [], Q)]));
    const html = await (await handler(request('/?q=jango'))).text();
    expect(html).toContain('q=jango');
  });

  it('normalizes trailing slashes', async () => {
    const handler = createRequestHandler(handlerOptions([page('/about', ['about'], Hello)]));
    const response = await handler(request('/about/'));
    expect(response.status).toBe(200);
    expect(await response.text()).toContain('Hello');
  });

  it('wraps pages with the app component', async () => {
    const App: ComponentFunction<Props> = ({ children }) => h('div', { class: 'shell' }, children);
    const handler = createRequestHandler(handlerOptions([page('/', [], Hello)], { app: App }));
    const html = await (await handler(request('/'))).text();
    expect(html).toContain('<div class="shell"><div><h1>Hello</h1></div></div>');
  });

  it('includes client script and css from assets', async () => {
    const handler = createRequestHandler(
      handlerOptions([page('/', [], Hello)], {
        assets: {
          pages: {
            '/': {
              js: '/chunks/page-index-ABC.js',
              css: ['/chunks/page-index-CSS.css'],
            },
          },
        },
      }),
    );
    const html = await (await handler(request('/'))).text();
    expect(html).toContain('<script type="module" src="/chunks/page-index-ABC.js"></script>');
    expect(html).toContain(
      '<link rel="stylesheet" href="/chunks/page-index-CSS.css" data-jango-css>',
    );
  });

  it('uses the custom 404 page when configured', async () => {
    const NotFound: ComponentFunction<Props> = () => h('p', null, 'custom 404');
    const handler = createRequestHandler(
      handlerOptions([page('/', [], Hello)], {
        notFoundRoute: page('/404', ['404'], NotFound),
      }),
    );
    const response = await handler(request('/missing'));
    expect(response.status).toBe(404);
    expect(await response.text()).toContain('custom 404');
  });

  it('returns the built-in 404 page otherwise', async () => {
    const handler = createRequestHandler(handlerOptions([page('/', [], Hello)]));
    const response = await handler(request('/nope'));
    expect(response.status).toBe(404);
    expect(await response.text()).toContain('Page not found');
  });

  it('returns JSON 404 for unknown API paths', async () => {
    const handler = createRequestHandler(handlerOptions([page('/', [], Hello)]));
    const response = await handler(request('/api/missing'));
    expect(response.status).toBe(404);
    expect(response.headers.get('content-type')).toBe('application/json; charset=utf-8');
    expect(await response.json()).toEqual({ error: expect.stringContaining('/api/missing') });
  });

  it('rejects non-GET methods on pages with 405 + Allow', async () => {
    const handler = createRequestHandler(handlerOptions([page('/', [], Hello)]));
    const response = await handler(request('/', { method: 'POST' }));
    expect(response.status).toBe(405);
    expect(response.headers.get('allow')).toBe('GET, HEAD, POST, OPTIONS');
  });

  it('answers OPTIONS on pages', async () => {
    const handler = createRequestHandler(handlerOptions([page('/', [], Hello)]));
    const response = await handler(request('/', { method: 'OPTIONS' }));
    expect(response.status).toBe(204);
    expect(response.headers.get('allow')).toBe('GET, HEAD, POST, OPTIONS');
  });

  it('reports missing default exports with a helpful error', async () => {
    const handler = createRequestHandler(
      handlerOptions([
        {
          kind: 'page',
          path: '/',
          segments: [],
          file: 'src/pages/index.tsx',
          layouts: [],
          errorFile: null,
          loadingFile: null,
          notFoundFile: null,
          group: null,
          layoutModules: [],
          errorModule: null,
          loadingModule: null,
          notFoundModule: null,
          load: async () => ({}),
        },
      ]),
    );
    const response = await handler(request('/'));
    expect(response.status).toBe(500);
    expect(await response.text()).toContain('must export a component as its default export');
  });
});

describe('request handler: API routes', () => {
  it('supports every HTTP method', async () => {
    const methods = {
      GET: 200,
      POST: 201,
      PUT: 200,
      PATCH: 200,
      DELETE: 204,
      HEAD: 200,
      OPTIONS: 204,
    } as const;
    const handlers: Record<string, unknown> = {};
    for (const method of Object.keys(methods)) {
      handlers[method] = () =>
        new Response(method === 'DELETE' ? null : JSON.stringify({ method }), {
          status: methods[method as keyof typeof methods],
        });
    }
    const handler = createRequestHandler(
      handlerOptions([api('/api/all', ['api', 'all'], handlers as ApiModule)]),
    );
    for (const [method, status] of Object.entries(methods)) {
      const response = await handler(request('/api/all', { method }));
      expect(response.status).toBe(status);
    }
  });

  it('passes params, query and the request', async () => {
    const handler = createRequestHandler(
      handlerOptions([
        api('/api/users/:id', ['api', 'users', ':id'], {
          GET: async ({ params, query, request }) =>
            Response.json({ id: params.id, q: query.get('q'), url: request.url }),
        }),
      ]),
    );
    const response = await handler(request('/api/users/42?q=jango'));
    expect(await response.json()).toEqual({
      id: '42',
      q: 'jango',
      url: 'http://localhost/api/users/42?q=jango',
    });
  });

  it('parses JSON request bodies', async () => {
    const handler = createRequestHandler(
      handlerOptions([
        api('/api/echo', ['api', 'echo'], {
          POST: async ({ request }) => {
            const body = await request.json();
            return Response.json({ received: body });
          },
        }),
      ]),
    );
    const response = await handler(
      request('/api/echo', {
        method: 'POST',
        body: JSON.stringify({ a: 1 }),
        headers: { 'content-type': 'application/json' },
      }),
    );
    expect(await response.json()).toEqual({ received: { a: 1 } });
  });

  it('returns 405 with Allow when the method is not exported', async () => {
    const handler = createRequestHandler(
      handlerOptions([api('/api/users', ['api', 'users'], { GET: () => Response.json({}) })]),
    );
    const response = await handler(request('/api/users', { method: 'DELETE' }));
    expect(response.status).toBe(405);
    expect(response.headers.get('allow')).toBe('GET');
  });

  it('rejects handlers that do not return a Response', async () => {
    const handler = createRequestHandler(
      handlerOptions([
        api('/api/bad', ['api', 'bad'], {
          GET: () => 'not a response' as unknown as Response,
        }),
      ]),
    );
    const response = await handler(request('/api/bad'));
    expect(response.status).toBe(500);
    expect(await response.text()).toContain('must return a Response');
  });

  it('catches handler exceptions into a 500', async () => {
    const handler = createRequestHandler(
      handlerOptions([
        api('/api/boom', ['api', 'boom'], {
          GET: () => {
            throw new Error('kaboom');
          },
        }),
      ]),
    );
    const response = await handler(request('/api/boom'));
    expect(response.status).toBe(500);
    const json = await response.json();
    expect(json.error).toContain('kaboom'); // development mode includes the message
  });

  it('hides error messages in production', async () => {
    const handler = createRequestHandler(
      handlerOptions(
        [
          api('/api/boom', ['api', 'boom'], {
            GET: () => {
              throw new Error('secret-internal-detail');
            },
          }),
        ],
        { mode: 'production' },
      ),
    );
    const response = await handler(request('/api/boom'));
    expect(response.status).toBe(500);
    const json = await response.json();
    expect(json.error).toBe('Internal Server Error');
  });
});

describe('createServer', () => {
  it('listens, serves and shuts down gracefully', async () => {
    const server = createServer({
      port: 0,
      handler: async (request) => new Response(`path:${new URL(request.url).pathname}`),
    });
    const info = await server.listen();
    servers.push(() => server.close());
    expect(info.port).toBeGreaterThan(0);
    expect(info.url).toContain('http://localhost:');

    const response = await fetch(`http://localhost:${info.port}/hello`);
    expect(response.status).toBe(200);
    expect(await response.text()).toBe('path:/hello');
  });

  it('rejects listen when already listening', async () => {
    const server = createServer({
      port: 0,
      handler: async () => new Response('ok'),
    });
    await server.listen();
    servers.push(() => server.close());
    await expect(server.listen()).rejects.toThrowError(/already listening/);
  });

  it('finishes in-flight requests before close resolves', async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const server = createServer({
      port: 0,
      handler: async () => {
        await gate;
        return new Response('done');
      },
    });
    const info = await server.listen();
    servers.push(() => server.close());

    const pending = fetch(`http://localhost:${info.port}/slow`);
    await new Promise((resolve) => setTimeout(resolve, 50));
    const closing = server.close({ timeout: 2_000 });
    release();

    const response = await pending;
    expect(response.status).toBe(200);
    expect(await response.text()).toBe('done');
    await closing;
    expect(server.listening).toBe(false);
    await expect(fetch(`http://localhost:${info.port}/after`)).rejects.toThrow();
  });
});

describe('request handler: streaming', () => {
  it('streams the document with assets, state and a CSP nonce', async () => {
    const handler = createRequestHandler(
      handlerOptions([page('/', [], Hello, { title: 'Streamed' })], {
        streaming: true,
        csp: true,
        assets: {
          pages: { '/': { js: '/chunks/page.js', css: ['/chunks/page.css'] } },
        },
      }),
    );
    const response = await handler(request('/'));
    expect(response.headers.get('content-type')).toBe('text/html; charset=utf-8');
    const csp = response.headers.get('content-security-policy') ?? '';
    expect(csp).toMatch(/script-src 'self' 'nonce-[^']+'/);
    const html = await response.text();
    expect(html).toContain('<!DOCTYPE html>');
    expect(html).toContain('<title>Streamed</title>');
    expect(html).toContain('<link rel="stylesheet" href="/chunks/page.css"');
    expect(html).toContain('<script type="module" src="/chunks/page.js">');
    expect(html).toContain('window.__JANGO_DATA__');
    expect(html).toContain('<div><h1>Hello</h1></div>');
    const nonce = /nonce="([^"]+)"/.exec(html)?.[1];
    expect(nonce).toBeDefined();
    expect(csp).toContain(`'nonce-${nonce}'`);
  });

  it('streams the shell before async component markup resolves', async () => {
    const Slow = component((async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
      return h('p', null, 'slow');
    }) as unknown as ComponentFunction<Props>);
    const handler = createRequestHandler(
      handlerOptions(
        [page('/', [], (() => h('div', null, h('p', null, 'fast'), h(Slow, null))) as never)],
        { streaming: true },
      ),
    );
    const response = await handler(request('/'));
    const reader = response.body!.getReader();
    const decoder = new TextDecoder();
    let html = '';
    let firstChunk = '';
    for (let index = 0; index < 10; index += 1) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      const text = decoder.decode(value);
      if (index === 0) {
        firstChunk = text;
      }
      html += text;
      if (html.includes('<p>slow</p>')) {
        break;
      }
    }
    expect(firstChunk).toContain('<!DOCTYPE html>');
    expect(firstChunk).not.toContain('<p>slow</p>');
    expect(html).toContain('<p>fast</p>');
    expect(html).toContain('<p>slow</p>');
  });
});

describe('request handler: concurrency', () => {
  it('keeps params and query isolated between concurrent requests', async () => {
    const Echo: ComponentFunction<{ params: Record<string, string> }> = (props) =>
      h('p', null, `slug:${props.params.slug}`);
    const handler = createRequestHandler(
      handlerOptions([page('/p/:slug', ['p', ':slug'], Echo as never)]),
    );
    const responses = await Promise.all(
      Array.from({ length: 20 }, (_, index) => handler(request(`/p/item-${index}?n=${index}`))),
    );
    const bodies = await Promise.all(responses.map((response) => response.text()));
    bodies.forEach((body, index) => {
      expect(body).toContain(`slug:item-${index}`);
      expect(body).toContain(`"n":"${index}"`);
    });
  });
});

describe('toNodeHandler', () => {
  it('answers HEAD without a body and keeps concurrent requests apart', async () => {
    const handler = createRequestHandler(
      handlerOptions([
        page('/', [], Hello),
        page(
          '/slow/:slug',
          ['slow', ':slug'],
          ((props: { params: Record<string, string> }) =>
            new Promise((resolve) =>
              setTimeout(() => resolve(h('p', null, props.params.slug)), 5),
            )) as never,
        ),
      ]),
    );
    const server = createServer({ port: 0, handler });
    const info = await server.listen();
    servers.push(() => server.close());

    const head = await fetch(`${info.url}/`, { method: 'HEAD' });
    expect(head.status).toBe(200);
    expect(await head.text()).toBe('');

    const bodies = await Promise.all(
      Array.from({ length: 10 }, async (_, index) => {
        const response = await fetch(`${info.url}/slow/item-${index}`);
        return response.text();
      }),
    );
    bodies.forEach((body, index) => {
      expect(body).toContain(`item-${index}`);
    });
  });
});
