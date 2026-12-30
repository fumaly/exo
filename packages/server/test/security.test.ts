/**
 * Security tests for the request pipeline: CSRF/origin checks, body limits,
 * action ids, redirects and error responses that must not leak internals.
 */
import { h } from '@fumaly/jango-core';
import type { PageRouteRecord, RouteParams, RouteRecord } from '@fumaly/jango-router';
import { createRequestHandler, type HandlerOptions, type PageAssets } from '@fumaly/jango-server';
import type { ComponentFunction, Props } from '@fumaly/jango-shared';
import { notFound } from '@fumaly/jango-shared';
import { describe, expect, it } from 'vitest';

const Hello: ComponentFunction<Props> = () => h('h1', null, 'Hello');

interface ActionOutcome {
  calls: FormData[];
}

function pageWithAction(outcome: ActionOutcome): PageRouteRecord {
  const action = async (input: { formData: FormData }): Promise<{ ok: boolean }> => {
    outcome.calls.push(input.formData);
    return { ok: true };
  };
  return {
    kind: 'page',
    path: '/form',
    segments: ['form'],
    file: 'virtual:/form',
    layouts: [],
    errorFile: null,
    loadingFile: null,
    notFoundFile: null,
    group: null,
    layoutModules: [],
    errorModule: null,
    loadingModule: null,
    notFoundModule: null,
    load: async () => ({ default: Hello, action }),
  };
}

function options(routes: RouteRecord[], overrides: Partial<HandlerOptions> = {}): HandlerOptions {
  return {
    app: null,
    routes,
    assets: { pages: {} as Record<string, PageAssets> },
    mode: 'development',
    appName: 'Security Test',
    appDescription: '',
    staticDir: null,
    notFoundRoute: null,
    ...overrides,
  };
}

function formRequest(body: FormData, headers: Record<string, string> = {}): Request {
  return new Request('http://localhost/form', {
    method: 'POST',
    body,
    headers: {
      origin: 'http://localhost',
      ...headers,
    },
  });
}

describe('CSRF and origin checks', () => {
  it('accepts a same-origin form post', async () => {
    const outcome: ActionOutcome = { calls: [] };
    const handler = createRequestHandler(options([pageWithAction(outcome)]));
    const body = new FormData();
    body.set('name', 'Ada');
    const response = await handler(formRequest(body));
    expect(response.status).toBe(200);
    expect(outcome.calls[0]?.get('name')).toBe('Ada');
  });

  it('rejects a cross-origin form post', async () => {
    const outcome: ActionOutcome = { calls: [] };
    const handler = createRequestHandler(options([pageWithAction(outcome)]));
    const body = new FormData();
    body.set('name', 'Ada');
    const response = await handler(formRequest(body, { origin: 'https://evil.example' }));
    expect(response.status).toBe(403);
    expect(outcome.calls).toHaveLength(0);
    expect(await response.text()).toContain('Cross-origin');
  });

  it('rejects a post without Origin or Referer', async () => {
    const outcome: ActionOutcome = { calls: [] };
    const handler = createRequestHandler(options([pageWithAction(outcome)]));
    const request = new Request('http://localhost/form', { method: 'POST', body: new FormData() });
    const response = await handler(request);
    expect(response.status).toBe(403);
    expect(await response.text()).toContain('Missing Origin');
  });

  it('allows a missing Origin when allowNoOrigin is enabled', async () => {
    const outcome: ActionOutcome = { calls: [] };
    const handler = createRequestHandler(
      options([pageWithAction(outcome)], { allowNoOrigin: true }),
    );
    const response = await handler(
      new Request('http://localhost/form', { method: 'POST', body: new FormData() }),
    );
    expect(response.status).toBe(200);
  });

  it('requires the double-submit token for JSON action requests', async () => {
    const outcome: ActionOutcome = { calls: [] };
    const handler = createRequestHandler(options([pageWithAction(outcome)]));
    const body = new FormData();
    body.set('name', 'Ada');
    const withoutToken = await handler(
      formRequest(body, { 'x-jango-action': '1', 'x-jango-csrf': 'nope' }),
    );
    expect(withoutToken.status).toBe(403);
    expect(await withoutToken.text()).toContain('Missing CSRF cookie');
  });
});

describe('request body limits', () => {
  it('rejects an oversized form post with 413', async () => {
    const outcome: ActionOutcome = { calls: [] };
    const handler = createRequestHandler(
      options([pageWithAction(outcome)], { maxBodyBytes: 1024 }),
    );
    const body = new FormData();
    body.set('payload', 'x'.repeat(4096));
    const response = await handler(formRequest(body));
    expect(response.status).toBe(413);
    expect(outcome.calls).toHaveLength(0);
  });

  it('rejects an oversized JSON action request with 413', async () => {
    const outcome: ActionOutcome = { calls: [] };
    const handler = createRequestHandler(options([pageWithAction(outcome)], { maxBodyBytes: 512 }));
    const response = await handler(
      new Request('http://localhost/form', {
        method: 'POST',
        headers: {
          origin: 'http://localhost',
          'content-type': 'application/json',
          'x-jango-action': '1',
          'jango-token': 'x',
        },
        body: JSON.stringify({ fill: 'x'.repeat(4096) }),
      }),
    );
    expect(response.status).toBe(413);
  });

  it('rejects a form-encoded body that is not multipart', async () => {
    const outcome: ActionOutcome = { calls: [] };
    const handler = createRequestHandler(options([pageWithAction(outcome)]));
    const response = await handler(
      new Request('http://localhost/form', {
        method: 'POST',
        headers: { origin: 'http://localhost', 'content-type': 'text/plain' },
        body: 'not-a-form',
      }),
    );
    expect(response.status).toBe(400);
  });
});

describe('server actions', () => {
  it('rejects unknown action ids', async () => {
    const handler = createRequestHandler(
      options([pageWithAction({ calls: [] })], {
        actions: {},
      }),
    );
    const response = await handler(
      new Request('http://localhost/_jango/actions/nope', {
        method: 'POST',
        headers: { origin: 'http://localhost', 'content-type': 'application/json' },
        body: '{"args":[]}',
      }),
    );
    expect(response.status).toBe(404);
    const body = (await response.json()) as { code: string };
    expect(body.code).toBe('UNKNOWN_ACTION');
  });
});

describe('notFound()', () => {
  function notFoundRoute(): PageRouteRecord {
    const NotFoundPage: ComponentFunction<Props> = () => h('p', null, 'Nothing here');
    return {
      kind: 'page',
      path: '/404',
      segments: ['404'],
      file: 'virtual:/404',
      layouts: [],
      errorFile: null,
      loadingFile: null,
      notFoundFile: null,
      group: null,
      layoutModules: [],
      errorModule: null,
      loadingModule: null,
      notFoundModule: null,
      load: async () => ({ default: NotFoundPage }),
    };
  }

  const Article: PageRouteRecord = {
    kind: 'page',
    path: '/article/:slug',
    segments: ['article', ':slug'],
    file: 'virtual:/article',
    layouts: [],
    errorFile: null,
    loadingFile: null,
    notFoundFile: null,
    group: null,
    layoutModules: [],
    errorModule: null,
    loadingModule: null,
    notFoundModule: null,
    load: async () => ({
      default: Hello,
      loader: ({ params }: { params: RouteParams }) => {
        if (params.slug !== 'known') {
          notFound(`No article named "${params.slug}"`);
        }
        return { title: 'Known' };
      },
    }),
  };

  it('renders the not-found page for a loader that throws notFound()', async () => {
    const handler = createRequestHandler(
      options([Article, notFoundRoute()], { notFoundRoute: notFoundRoute() }),
    );
    const response = await handler(new Request('http://localhost/article/missing'));
    expect(response.status).toBe(404);
    expect(await response.text()).toContain('Nothing here');
  });

  it('renders the built-in 404 page without a custom one', async () => {
    const handler = createRequestHandler(options([Article]));
    const response = await handler(new Request('http://localhost/article/missing'));
    expect(response.status).toBe(404);
    expect(await response.text()).toContain('Page not found');
  });

  it('serves normal content for an existing resource', async () => {
    const handler = createRequestHandler(
      options([Article, notFoundRoute()], {
        notFoundRoute: notFoundRoute(),
      }),
    );
    const response = await handler(new Request('http://localhost/article/known'));
    expect(response.status).toBe(200);
    expect(await response.text()).toContain('Hello');
  });

  it('reports 404 in the data payload for client navigation', async () => {
    const handler = createRequestHandler(
      options([Article, notFoundRoute()], { notFoundRoute: notFoundRoute() }),
    );
    const response = await handler(
      new Request('http://localhost/_jango/data?path=%2Farticle%2Fmissing', {
        headers: { 'x-jango-data': '1' },
      }),
    );
    expect(response.status).toBe(404);
    const payload = (await response.json()) as { status: number };
    expect(payload.status).toBe(404);
  });
});

describe('error responses', () => {
  it('never leaks stack traces in production', async () => {
    const Boom: ComponentFunction<RouteParams & Props> = () => {
      throw new Error('secret internal detail');
    };
    const handler = createRequestHandler(
      options(
        [
          {
            kind: 'page',
            path: '/boom',
            segments: ['boom'],
            file: 'virtual:/boom',
            layouts: [],
            errorFile: null,
            loadingFile: null,
            notFoundFile: null,
            group: null,
            layoutModules: [],
            errorModule: null,
            loadingModule: null,
            notFoundModule: null,
            load: async () => ({ default: Boom }),
          },
        ],
        { mode: 'production' },
      ),
    );
    const response = await handler(new Request('http://localhost/boom'));
    expect(response.status).toBe(500);
    const html = await response.text();
    expect(html).not.toContain('secret internal detail');
    expect(html).not.toContain('at ');
  });

  it('shows the error message in development', async () => {
    const Boom: ComponentFunction<RouteParams & Props> = () => {
      throw new Error('visible in dev');
    };
    const handler = createRequestHandler(
      options([
        {
          kind: 'page',
          path: '/boom',
          segments: ['boom'],
          file: 'virtual:/boom',
          layouts: [],
          errorFile: null,
          loadingFile: null,
          notFoundFile: null,
          group: null,
          layoutModules: [],
          errorModule: null,
          loadingModule: null,
          notFoundModule: null,
          load: async () => ({ default: Boom }),
        },
      ]),
    );
    const response = await handler(new Request('http://localhost/boom'));
    expect(response.status).toBe(500);
    expect(await response.text()).toContain('visible in dev');
  });

  it('answers HEAD like GET (the Node layer strips the body)', async () => {
    const handler = createRequestHandler(options([pageWithAction({ calls: [] })]));
    const head = await handler(new Request('http://localhost/form', { method: 'HEAD' }));
    expect(head.status).toBe(200);
    expect(head.headers.get('content-type')).toBe('text/html; charset=utf-8');
  });
});
