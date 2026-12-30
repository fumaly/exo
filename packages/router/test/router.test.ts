import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  compareRoutePrecedence,
  discoverRoutes,
  fileToSegments,
  matchRoute,
  RouteConflictError,
} from '@fumaly/jango-router/node';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

let pagesDir: string;

beforeAll(async () => {
  pagesDir = await mkdtemp(path.join(tmpdir(), 'jango-pages-'));
  const write = async (rel: string, content = 'export default function P() {}'): Promise<void> => {
    const full = path.join(pagesDir, rel);
    await mkdir(path.dirname(full), { recursive: true });
    await writeFile(full, content, 'utf8');
  };
  await write('index.tsx');
  await write('about.tsx');
  await write('blog/index.tsx');
  await write('blog/[slug].tsx');
  await write('blog/new.tsx');
  await write('docs/guides/[id].tsx');
  await write('404.tsx');
  await write('api/users.ts');
  await write('api/users/[id].ts');
  await write('api/posts/index.ts');
  await write('_hidden.tsx'); // underscore: ignored
  await write('ignored.css'); // not a page extension: ignored
});

afterAll(async () => {
  await rm(pagesDir, { recursive: true, force: true });
});

describe('discovery', () => {
  it('finds pages and API routes with correct paths', () => {
    const { routes } = discoverRoutes({ pagesDir });
    const byPath = Object.fromEntries(routes.map((r) => [`${r.kind} ${r.path}`, r]));
    expect(byPath['page /']).toBeDefined();
    expect(byPath['page /about']).toBeDefined();
    expect(byPath['page /blog']).toBeDefined();
    expect(byPath['page /blog/:slug']).toBeDefined();
    expect(byPath['page /blog/new']).toBeDefined();
    expect(byPath['page /docs/guides/:id']).toBeDefined();
    expect(byPath['api /api/users']).toBeDefined();
    expect(byPath['api /api/users/:id']).toBeDefined();
    expect(byPath['api /api/posts']).toBeDefined();
  });

  it('detects the 404 page separately', () => {
    const { routes, notFoundRoute } = discoverRoutes({ pagesDir });
    expect(notFoundRoute?.path).toBe('/404');
    expect(routes.find((r) => r.path === '/404')).toBeUndefined();
  });

  it('ignores underscore-prefixed files', () => {
    const { routes } = discoverRoutes({ pagesDir });
    expect(routes.find((r) => r.path.includes('hidden'))).toBeUndefined();
  });

  it('sorts routes by precedence: static beats dynamic', () => {
    const { routes } = discoverRoutes({ pagesDir });
    const paths = routes.filter((r) => r.kind === 'page').map((r) => r.path);
    expect(paths.indexOf('/blog/new')).toBeLessThan(paths.indexOf('/blog/:slug'));
    // deeper static paths sort before shallower dynamic ones with equal score
    expect(paths.indexOf('/docs/guides/:id')).toBeGreaterThanOrEqual(0);
  });

  it('detects conflicting routes', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'jango-conflict-'));
    await writeFile(path.join(dir, 'about.tsx'), '', 'utf8');
    await mkdir(path.join(dir, 'about'), { recursive: true });
    await writeFile(path.join(dir, 'about', 'index.tsx'), '', 'utf8');
    expect(() => discoverRoutes({ pagesDir: dir })).toThrowError(RouteConflictError);
    await rm(dir, { recursive: true, force: true });
  });

  it('returns empty results for a missing directory', () => {
    const { routes, notFoundRoute } = discoverRoutes({ pagesDir: '/does/not/exist' });
    expect(routes).toEqual([]);
    expect(notFoundRoute).toBeNull();
  });
});

describe('fileToSegments', () => {
  it('maps file names to route segments', () => {
    expect(fileToSegments('index.tsx')).toEqual({ segments: [], kind: 'page' });
    expect(fileToSegments(path.join('about', 'index.tsx'))).toEqual({
      segments: ['about'],
      kind: 'page',
    });
    expect(fileToSegments('[slug].tsx')).toEqual({ segments: [':slug'], kind: 'page' });
    expect(fileToSegments(path.join('blog', '[slug].tsx'))).toEqual({
      segments: ['blog', ':slug'],
      kind: 'page',
    });
    expect(fileToSegments(path.join('api', 'users.ts'))).toEqual({
      segments: ['api', 'users'],
      kind: 'api',
    });
  });

  it('rejects invalid parameter names', () => {
    expect(() => fileToSegments('[bad name].tsx')).toThrowError(/Invalid dynamic route/);
    expect(() => fileToSegments('[].tsx')).toThrowError(/Invalid dynamic route/);
  });

  it('supports catch-all and optional catch-all routes', () => {
    expect(fileToSegments('[...slug].tsx').segments).toEqual(['*slug']);
    expect(fileToSegments('[[...slug]].tsx').segments).toEqual(['*slug?']);
  });
});

describe('matchRoute', () => {
  const routes = [
    { kind: 'page' as const, path: '/', segments: [] },
    { kind: 'page' as const, path: '/about', segments: ['about'] },
    { kind: 'page' as const, path: '/blog', segments: ['blog'] },
    { kind: 'page' as const, path: '/blog/new', segments: ['blog', 'new'] },
    { kind: 'page' as const, path: '/blog/:slug', segments: ['blog', ':slug'] },
    {
      kind: 'page' as const,
      path: '/docs/guides/:id',
      segments: ['docs', 'guides', ':id'],
    },
  ];

  it('matches static routes', () => {
    expect(matchRoute(routes, '/')?.record.path).toBe('/');
    expect(matchRoute(routes, '/about')?.record.path).toBe('/about');
    expect(matchRoute(routes, '/blog')?.record.path).toBe('/blog');
  });

  it('matches dynamic routes and extracts params', () => {
    const match = matchRoute(routes, '/blog/hello');
    expect(match?.record.path).toBe('/blog/:slug');
    expect(match?.params).toEqual({ slug: 'hello' });
  });

  it('prefers static over dynamic when both match', () => {
    expect(matchRoute(routes, '/blog/new')?.record.path).toBe('/blog/new');
  });

  it('matches nested dynamic segments', () => {
    const match = matchRoute(routes, '/docs/guides/setup');
    expect(match?.record.path).toBe('/docs/guides/:id');
    expect(match?.params).toEqual({ id: 'setup' });
  });

  it('handles trailing slashes', () => {
    expect(matchRoute(routes, '/about/')?.record.path).toBe('/about');
  });

  it('decodes percent-encoded segments', () => {
    const match = matchRoute(routes, '/blog/hello%20world');
    expect(match?.params).toEqual({ slug: 'hello world' });
  });

  it('returns null for unmatched paths', () => {
    expect(matchRoute(routes, '/missing')).toBeNull();
    expect(matchRoute(routes, '/blog/too/many/segments')).toBeNull();
  });

  it('does not partially match longer paths', () => {
    expect(matchRoute(routes, '/about/extra')).toBeNull();
  });
});

describe('compareRoutePrecedence', () => {
  it('orders routes deterministically', () => {
    const dynamic = { kind: 'page' as const, path: '/a/:x', segments: ['a', ':x'] };
    const staticRoute = { kind: 'page' as const, path: '/a/b', segments: ['a', 'b'] };
    const sorted = [dynamic, staticRoute].sort(compareRoutePrecedence);
    expect(sorted[0]?.path).toBe('/a/b');
  });
});
