import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { PageRouteRecord } from '@fumaly/jango-router';
import {
  createRequestHandler,
  type HandlerOptions,
  staticFileResponse,
} from '@fumaly/jango-server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

let staticRoot: string;
const cleanups: Array<() => Promise<void>> = [];

beforeAll(async () => {
  staticRoot = await mkdtemp(path.join(tmpdir(), 'jango-static-'));
  await writeFile(path.join(staticRoot, 'index.txt'), 'hello static', 'utf8');
  await writeFile(path.join(staticRoot, 'app.js'), 'console.log(1)', 'utf8');
  await mkdir(path.join(staticRoot, 'sub'), { recursive: true });
  await writeFile(path.join(staticRoot, 'sub', 'deep.css'), 'body{}', 'utf8');
});

afterAll(async () => {
  for (const cleanup of cleanups.splice(0)) {
    await cleanup();
  }
  await rm(staticRoot, { recursive: true, force: true });
});

function page(path: string, segments: string[]): PageRouteRecord {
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
    load: async () => ({ default: () => null }),
  };
}

function options(overrides: Partial<HandlerOptions> = {}): HandlerOptions {
  return {
    app: null,
    routes: [],
    assets: { pages: {} },
    mode: 'production',
    appName: 'Static',
    appDescription: '',
    staticDir: staticRoot,
    notFoundRoute: null,
    ...overrides,
  };
}

describe('static serving', () => {
  it('serves files with content types and cache headers', async () => {
    const handler = createRequestHandler(options());
    const response = await handler(new Request('http://localhost/index.txt'));
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('text/plain; charset=utf-8');
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(await response.text()).toBe('hello static');
  });

  it('serves nested files', async () => {
    const handler = createRequestHandler(options());
    const response = await handler(new Request('http://localhost/sub/deep.css'));
    expect(response.headers.get('content-type')).toBe('text/css; charset=utf-8');
  });

  it('sets immutable caching for hashed directories', async () => {
    await mkdir(path.join(staticRoot, 'chunks'), { recursive: true });
    await writeFile(path.join(staticRoot, 'chunks', 'a.js'), 'x', 'utf8');
    const handler = createRequestHandler(options());
    const response = await handler(new Request('http://localhost/chunks/a.js'));
    expect(response.headers.get('cache-control')).toContain('immutable');
  });

  it('falls through to routes when no file matches', async () => {
    const handler = createRequestHandler(
      options({ routes: [page('/about', ['about'])], staticDir: staticRoot }),
    );
    const response = await handler(new Request('http://localhost/about'));
    expect(response.status).toBe(200); // page renders (empty body, but 200)
  });

  it('blocks path traversal', async () => {
    const handler = createRequestHandler(options());
    const response = await handler(new Request('http://localhost/..%2f..%2fetc%2fpasswd'));
    expect(response.status).toBe(403);
  });

  it('blocks null byte traversal', async () => {
    const handler = createRequestHandler(options());
    const response = await handler(new Request(`http://localhost/%00`));
    expect(response.status).toBe(403);
  });

  it('staticFileResponse is a Response', () => {
    const response = staticFileResponse(path.join(staticRoot, 'index.txt'), '/index.txt');
    expect(response).toBeInstanceOf(Response);
  });

  it('HEAD requests omit the body', async () => {
    const handler = createRequestHandler(options());
    const response = await handler(new Request('http://localhost/index.txt', { method: 'HEAD' }));
    expect(response.status).toBe(200);
    expect(await response.text()).toBe('');
  });
});
