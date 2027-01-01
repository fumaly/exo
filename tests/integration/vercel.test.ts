/**
 * End-to-end check of the Vercel Build Output API artifacts.
 *
 * The showcase app is built with the real production build, the Vercel adapter
 * emits `.vercel/output`, and a minimal Build Output API server serves the
 * emitted static files and function the way Vercel routes them. The emitted
 * client bundle is then hydrated from `.vercel/output/static`, so SSR, static
 * assets, 404 handling and client-side navigation are all exercised against
 * the artifacts a deployment uploads.
 */
import { execFile } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  type BuildReport,
  buildProject,
  deployProject,
  loadProjectConfig,
} from '../../packages/bundler/src/index';

const appDir = fileURLToPath(new URL('../fixtures/showcase', import.meta.url));
const port = 4515;
const base = `http://127.0.0.1:${port}`;

let report: BuildReport;
let outputDir = '';
let server: http.Server;

interface VercelRoute {
  src?: string;
  dest?: string;
  handle?: string;
}

const CONTENT_TYPES: Record<string, string> = {
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
};

/** Serve `.vercel/output` like Vercel: filesystem first, then the catch-all function. */
async function startBuildOutputServer(output: string): Promise<http.Server> {
  const outputConfig = JSON.parse(await readFile(path.join(output, 'config.json'), 'utf8')) as {
    routes: VercelRoute[];
  };
  const handler = (
    (await import(path.join(output, 'functions', 'index.func', 'index.mjs'))) as {
      default: http.RequestListener;
    }
  ).default;
  const staticRoot = path.join(output, 'static');

  const listener: http.RequestListener = (req, res) => {
    const pathname = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname);
    for (const route of outputConfig.routes) {
      if (route.handle === 'filesystem') {
        const file = path.resolve(staticRoot, `.${pathname}`);
        if (
          file.startsWith(`${staticRoot}${path.sep}`) &&
          existsSync(file) &&
          statSync(file).isFile()
        ) {
          res.statusCode = 200;
          res.setHeader(
            'content-type',
            CONTENT_TYPES[path.extname(file)] ?? 'application/octet-stream',
          );
          res.end(readFileSync(file));
          return;
        }
        continue;
      }
      if (route.src === undefined || !new RegExp(`^${route.src}$`).test(pathname)) {
        continue;
      }
      if (route.dest === '/index') {
        void handler(req, res);
        return;
      }
    }
    res.statusCode = 404;
    res.setHeader('content-type', 'text/plain; charset=utf-8');
    res.end('404: NOT_FOUND');
  };

  const created = http.createServer(listener);
  await new Promise<void>((resolve) => created.listen(port, '127.0.0.1', resolve));
  return created;
}

beforeAll(async () => {
  const { config } = await loadProjectConfig(appDir, 'production', {});
  report = await buildProject(config);
  await deployProject(config, report, 'vercel');
  outputDir = path.join(appDir, '.vercel', 'output');
  server = await startBuildOutputServer(outputDir);
}, 300_000);

afterAll(async () => {
  await new Promise<void>((resolve) => server?.close(() => resolve()));
  await rm(path.join(appDir, '.vercel'), { recursive: true, force: true });
  await rm(path.join(appDir, 'dist'), { recursive: true, force: true });
});

async function csrfToken(): Promise<string> {
  const response = await fetch(`${base}/`);
  for (const cookie of response.headers.getSetCookie()) {
    const match = /(?:^|;\s*)jango_csrf=([^;]+)/.exec(cookie);
    if (match !== null) {
      return match[1]!;
    }
  }
  throw new Error('No CSRF cookie in the SSR response.');
}

describe('Vercel deployment artifacts', () => {
  it('serves the homepage, nested routes and dynamic routes', async () => {
    const home = await fetch(`${base}/`);
    expect(home.status).toBe(200);
    const html = await home.text();
    expect(html).toContain('Showcase home');
    expect(html).toContain('Hello from the loader');

    const settings = await fetch(`${base}/dashboard/settings`);
    expect(settings.status).toBe(200);
    expect(await settings.text()).toContain('id="settings"');

    const post = await fetch(`${base}/blog/hello`);
    expect(post.status).toBe(200);
    expect(await post.text()).toContain('A framework that owns its runtime.');

    const docs = await fetch(`${base}/docs/a/b`);
    expect(docs.status).toBe(200);
    expect(await docs.text()).toContain('id="doc-depth">2<');
  });

  it('serves API routes through the function', async () => {
    const echo = await fetch(`${base}/api/echo`, {
      method: 'POST',
      body: JSON.stringify({ hello: 'vercel' }),
      headers: { 'content-type': 'application/json', origin: base },
    });
    expect(echo.status).toBe(201);
    expect(await echo.json()).toEqual({ echo: { hello: 'vercel' } });
  });

  it('serves client chunks, CSS and public files from static/', async () => {
    const html = await (await fetch(`${base}/`)).text();
    const script = /src="(\/chunks\/[^"]+\.js)"/.exec(html)?.[1];
    const style = /href="(\/chunks\/[^"]+\.css)"/.exec(html)?.[1];
    expect(script).toBeDefined();
    expect(style).toBeDefined();
    expect(existsSync(path.join(outputDir, 'static', script!))).toBe(true);
    expect(existsSync(path.join(outputDir, 'static', style!))).toBe(true);

    const chunk = await fetch(`${base}${script}`);
    expect(chunk.status).toBe(200);
    expect(chunk.headers.get('content-type')).toContain('javascript');

    const css = await fetch(`${base}${style}`);
    expect(css.status).toBe(200);
    expect(css.headers.get('content-type')).toContain('text/css');

    const publicFile = await fetch(`${base}/hello.txt`);
    expect(publicFile.status).toBe(200);
    expect((await publicFile.text()).trim()).toBe('hello from the public directory');

    const logo = await fetch(`${base}/logo.svg`);
    expect(logo.status).toBe(200);
    expect(logo.headers.get('content-type')).toContain('image/svg');
  });

  it('returns the 404 page for unknown routes', async () => {
    const missing = await fetch(`${base}/does-not-exist`);
    expect(missing.status).toBe(404);
    expect(await missing.text()).toContain('Nothing here');

    const missingChunk = await fetch(`${base}/chunks/missing.js`);
    expect(missingChunk.status).toBe(404);
  });

  it('hydrates and navigates client-side from the emitted static bundle', async () => {
    const response = await fetch(`${base}/`);
    const html = await response.text();
    const stateJson = /window\.__JANGO_DATA__=(.*?);window\.__JANGO_ROUTE__/s.exec(html)?.[1];
    expect(stateJson).toBeDefined();

    const manifest = JSON.parse(
      await readFile(path.join(outputDir, 'static', 'manifest.json'), 'utf8'),
    ) as { pages: Record<string, { js: string }> };
    const entryUrl = manifest.pages['/']?.js;
    expect(entryUrl).toBeDefined();

    const tempDir = path.join(appDir, '.jango-test');
    await mkdir(tempDir, { recursive: true });
    const htmlPath = path.join(tempDir, 'vercel-hydrate.html');
    const statePath = path.join(tempDir, 'vercel-hydrate-state.json');
    await writeFile(htmlPath, html);
    await writeFile(statePath, stateJson!);

    const { stdout } = await promisify(execFile)(
      process.execPath,
      [path.join(appDir, '..', '..', 'integration', 'hydrate-harness.mjs')],
      {
        cwd: appDir,
        env: {
          ...process.env,
          JANGO_BASE: base,
          JANGO_HTML: htmlPath,
          JANGO_STATE: statePath,
          JANGO_ENTRY: path.join(outputDir, 'static', entryUrl!),
          JANGO_CSRF: await csrfToken(),
        },
        maxBuffer: 10 * 1024 * 1024,
      },
    );
    const marker = /__JANGO_HYDRATION__(.*)/s.exec(stdout);
    expect(marker).not.toBeNull();
    const result = JSON.parse(marker![1]!.trim()) as {
      error: string | null;
      hydrated: boolean;
      countBefore: string | null;
      countAfter: string | null;
      navigation: { path?: string; heading?: string | null; headerPreserved?: boolean };
    };
    expect(result.error).toBeNull();
    expect(result.hydrated).toBe(true);
    expect(result.countBefore).toBe('1');
    expect(result.countAfter).toBe('2');
    expect(result.navigation.path).toBe('/about');
    expect(result.navigation.heading).toBe('About the showcase');
    expect(result.navigation.headerPreserved).toBe(true);
  }, 180_000);
});
