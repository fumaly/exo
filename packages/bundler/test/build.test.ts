/**
 * Production build tests against the mini-app fixture:
 * builds the app, runs `node dist/server/entry.js` as a real process and
 * verifies pages, API routes, static assets and manifests over HTTP.
 */
import { spawn } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildProject, loadProjectConfig } from '../src/index';

const appDir = fileURLToPath(new URL('../../../tests/fixtures/mini-app', import.meta.url));
const outDir = path.join(appDir, 'dist');

let buildReport: Awaited<ReturnType<typeof buildProject>> | null = null;
let server: ReturnType<typeof spawn> | null = null;
let baseUrl = '';

beforeAll(async () => {
  const { config } = await loadProjectConfig(appDir, 'production', {});
  buildReport = await buildProject(config);
}, 120_000);

afterAll(() => {
  if (server !== null) {
    server.kill('SIGTERM');
    server = null;
  }
});

describe('production build', () => {
  it('creates the expected output layout', () => {
    expect(existsSync(path.join(outDir, 'server', 'entry.js'))).toBe(true);
    expect(existsSync(path.join(outDir, 'client', 'manifest.json'))).toBe(true);
    expect(existsSync(path.join(outDir, 'server', 'manifest.json'))).toBe(true);
    const chunks = path.join(outDir, 'client', 'chunks');
    const files = existsSync(chunks) ? statSync(chunks).isDirectory() : false;
    expect(files).toBe(true);
  });

  it('generates content-hashed page entries', () => {
    const outputs = buildReport!.outputs.filter((output) => output.kind === 'js');
    expect(outputs.length).toBeGreaterThan(0);
    const pageEntries = outputs.filter((output) => output.path.includes('page-'));
    expect(pageEntries.length).toBeGreaterThanOrEqual(3); // index, about, blog-slug
    for (const entry of pageEntries) {
      expect(entry.path).toMatch(/-\w{6,}\./);
    }
  });

  it('copies public files into the client output', () => {
    expect(existsSync(path.join(outDir, 'client', 'hello.txt'))).toBe(true);
  });

  it('bundles CSS imported by the app', () => {
    const cssOutputs = buildReport!.outputs.filter((output) => output.kind === 'css');
    expect(cssOutputs.length).toBeGreaterThan(0);
  });

  it('records routes in the server manifest', async () => {
    const { readFile } = await import('node:fs/promises');
    const manifest = JSON.parse(
      await readFile(path.join(outDir, 'server', 'manifest.json'), 'utf8'),
    ) as { routes: Array<{ path: string }>; notFound: string };
    const paths = manifest.routes.map((route) => route.path);
    expect(paths).toContain('/');
    expect(paths).toContain('/about');
    expect(paths).toContain('/blog/:slug');
    expect(paths).toContain('/api/users');
    expect(paths).toContain('/api/echo');
    expect(manifest.notFound).toContain('404');
  });

  it('reports build outputs and timings', () => {
    expect(buildReport!.ms).toBeGreaterThan(0);
    expect(buildReport!.routes.length).toBeGreaterThanOrEqual(5);
    expect(buildReport!.outputs.length).toBeGreaterThan(5);
  });

  it('removes stale output from previous builds', async () => {
    const stale = path.join(outDir, 'client', 'chunks', 'stale-old-chunk.js');
    await writeFile(stale, '// from an older build', 'utf8');
    const { config } = await loadProjectConfig(appDir, 'production', {});
    await buildProject(config);
    expect(existsSync(stale)).toBe(false);
    expect(existsSync(path.join(outDir, 'client', 'manifest.json'))).toBe(true);
  });

  it('fails with a clear error when no pages exist', async () => {
    const empty = await mkdtemp(path.join(tmpdir(), 'jango-empty-'));
    const pathMod = await import('node:path');
    await expect(
      buildProject({
        mode: 'production',
        root: empty,
        srcDir: pathMod.join(empty, 'src'),
        pagesDir: pathMod.join(empty, 'src', 'pages'),
        appFile: pathMod.join(empty, 'src', 'app.tsx'),
        notFoundFile: '404.tsx',
        app: { name: 'Empty', description: '' },
        server: {
          port: 3000,
          host: 'localhost',
          bodyLimit: 1024 * 1024,
          streaming: false,
          trustProxy: false,
        },
        dev: { port: 3000, host: 'localhost', open: false },
        build: { outDir: 'dist', minify: false, sourcemap: false, target: 'es2022' },
        data: { staleTime: 30000 },
        security: { csp: false, allowNoOrigin: false },
        deploy: { target: null, projectName: null, compatibilityDate: '2024-09-23' },
        plugins: [],
      }),
    ).rejects.toThrowError(/No pages were found/);
    const { rm } = await import('node:fs/promises');
    await rm(empty, { recursive: true, force: true });
  });
});

describe('production server', () => {
  beforeAll(async () => {
    server = spawn(process.execPath, [path.join(outDir, 'server', 'entry.js')], {
      cwd: appDir,
      env: { ...process.env, JANGO_PORT: '4173', JANGO_HOST: 'localhost' },
      stdio: 'pipe',
    });
    baseUrl = 'http://localhost:4173';
    await waitForServer(baseUrl);
  }, 30_000);

  it('serves server-rendered pages', async () => {
    const response = await fetch(`${baseUrl}/`);
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain('<!DOCTYPE html>');
    expect(html).toContain('Mini App');
    expect(html).toContain('clicks: 5');
    expect(html).toContain('<title>Mini App</title>');
    // app layout wraps the page
    expect(html.indexOf('class="app"')).toBeGreaterThan(-1);
    // hydration entry is referenced
    expect(html).toMatch(
      /<script type="module" src="\/chunks\/jango-page-index-[^"]+\.js"><\/script>/,
    );
    // CSS is linked
    expect(html).toMatch(/<link rel="stylesheet" href="\/chunks\/[^"]+\.css" data-jango-css>/);
  });

  it('renders pages with metadata titles', async () => {
    const html = await (await fetch(`${baseUrl}/about`)).text();
    expect(html).toContain('<title>About the mini app</title>');
    expect(html).toContain('About page');
  });

  it('renders dynamic routes', async () => {
    const html = await (await fetch(`${baseUrl}/blog/first-post`)).text();
    expect(html).toContain('Post: first-post');
  });

  it('serves the custom 404 page', async () => {
    const response = await fetch(`${baseUrl}/does-not-exist`);
    expect(response.status).toBe(404);
    expect(await response.text()).toContain('custom not found');
  });

  it('serves API routes', async () => {
    const response = await fetch(`${baseUrl}/api/users`);
    expect(response.headers.get('content-type')).toContain('application/json');
    expect(await response.json()).toEqual({ users: ['ada', 'grace'] });
  });

  it('serves POST API routes with request bodies', async () => {
    const response = await fetch(`${baseUrl}/api/echo`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ hello: 'jango' }),
    });
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ echo: { hello: 'jango' } });
  });

  it('serves JSON 404s for unknown API routes', async () => {
    const response = await fetch(`${baseUrl}/api/nope`);
    expect(response.status).toBe(404);
    expect(response.headers.get('content-type')).toContain('application/json');
  });

  it('serves the client entry chunk with caching', async () => {
    const home = await (await fetch(`${baseUrl}/`)).text();
    const entry = /<script type="module" src="([^"]+)"><\/script>/.exec(home)?.[1];
    expect(entry).toBeDefined();
    const response = await fetch(`${baseUrl}${entry}`);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('text/javascript; charset=utf-8');
    expect(response.headers.get('cache-control')).toContain('immutable');
    const js = await response.text();
    expect(js).toContain('hydrate');
    expect(js).not.toContain('jango-web/server'); // server code must not leak
    expect(js).not.toContain('node:fs');
  });

  it('serves static files from public/', async () => {
    const response = await fetch(`${baseUrl}/hello.txt`);
    expect(response.status).toBe(200);
    expect(await response.text()).toContain('fixture public file');
  });

  it('handles HEAD requests', async () => {
    const response = await fetch(`${baseUrl}/`, { method: 'HEAD' });
    expect(response.status).toBe(200);
    expect(await response.text()).toBe('');
  });
});

function waitForServer(url: string, attempts = 60): Promise<void> {
  return new Promise((resolve, reject) => {
    let attempt = 0;
    const ping = (): void => {
      attempt += 1;
      fetch(url)
        .then(() => resolve())
        .catch(() => {
          if (attempt >= attempts) {
            reject(new Error(`Server did not start at ${url}`));
          } else {
            setTimeout(ping, 250);
          }
        });
    };
    ping();
  });
}
