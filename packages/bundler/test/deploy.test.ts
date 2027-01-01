/**
 * Deployment adapter tests.
 *
 * A throwaway project is built once with the real production build, then each
 * adapter emits its artifacts. The emitted bundles are executed (Node function,
 * Netlify function, Cloudflare worker) so the tests fail when a platform
 * artifact exists but cannot serve requests.
 */
import { spawn } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import http from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { ResolvedConfig } from '@fumaly/jango-shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type BuildReport, buildProject, deployProject, loadProjectConfig } from '../src/index';

const fixture = new URL('../../../tests/fixtures/mini-app/', import.meta.url);

let projectDir = '';
let report: BuildReport;
let config: ResolvedConfig;

const extraFiles: Record<string, string> = {
  'src/pages/blog/[slug].tsx': `export default function Post({ params }: { params: Record<string, string> }) {
  return <article><h1>Post {params.slug}</h1></article>;
}
`,
  'src/pages/api/hello.ts': `export function GET() {
  return Response.json({ hello: 'world' });
}
`,
  'src/pages/env.tsx': `export default function Env() {
  return <p>env:{process.env.JANGO_DEPLOY_TEST ?? 'unset'}</p>;
}
`,
  'src/middleware.ts': `import { defineMiddleware } from 'jango-web/server';

export default defineMiddleware(async (_context, next) => {
  const response = await next();
  response.headers.set('x-jango-middleware', 'on');
  return response;
});
`,
};

beforeAll(async () => {
  projectDir = await mkdtemp(path.join(tmpdir(), 'jango-deploy-'));
  await cp(fixture, projectDir, {
    recursive: true,
    filter: (source) => !source.includes(`${path.sep}dist`),
  });
  await writeFile(
    path.join(projectDir, 'tsconfig.json'),
    JSON.stringify(
      {
        compilerOptions: {
          target: 'ES2022',
          module: 'ESNext',
          moduleResolution: 'bundler',
          jsx: 'react-jsx',
          jsxImportSource: 'jango-web',
          strict: true,
          skipLibCheck: true,
          noEmit: true,
        },
        include: ['src'],
      },
      null,
      2,
    ),
    'utf8',
  );
  for (const [relative, contents] of Object.entries(extraFiles)) {
    const target = path.join(projectDir, relative);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, contents, 'utf8');
  }
  const loaded = await loadProjectConfig(projectDir, 'production', {});
  config = loaded.config;
  report = await buildProject(config);
}, 180_000);

afterAll(async () => {
  await rm(projectDir, { recursive: true, force: true });
});

async function loadBundle<T>(file: string): Promise<T> {
  return (await import(`${pathToFileURL(file).href}?v=${Date.now()}`)) as T;
}

/** Run a Node-style (req, res) handler on an ephemeral port. */
async function withNodeServer(
  handler: http.RequestListener,
  run: (baseUrl: string) => Promise<void>,
): Promise<void> {
  const server = http.createServer(handler);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (address === null || typeof address === 'string') {
    throw new Error('Test server did not bind a port.');
  }
  try {
    await run(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

async function withFetchHandler(
  handler: (request: Request) => Promise<Response>,
  run: (request: (path: string) => Promise<Response>) => Promise<void>,
): Promise<void> {
  await run((target) => handler(new Request(`https://example.com${target}`)));
}

interface VercelRoute {
  src?: string;
  dest?: string;
  handle?: string;
}

const CONTENT_TYPES: Record<string, string> = {
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

/**
 * Serve a Build Output API directory the way Vercel does: `handle: filesystem`
 * answers from `static/`, the catch-all route runs the function.
 */
async function withVercelServer(
  outputDir: string,
  run: (request: (path: string, init?: RequestInit) => Promise<Response>) => Promise<void>,
): Promise<void> {
  const outputConfig = JSON.parse(await readFile(path.join(outputDir, 'config.json'), 'utf8')) as {
    routes: VercelRoute[];
  };
  const module = await loadBundle<{ default: http.RequestListener }>(
    path.join(outputDir, 'functions', 'index.func', 'index.mjs'),
  );
  const staticRoot = path.join(outputDir, 'static');

  const listener = (req: http.IncomingMessage, res: http.ServerResponse): void => {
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
        void module.default(req, res);
        return;
      }
    }
    res.statusCode = 404;
    res.setHeader('content-type', 'text/plain; charset=utf-8');
    res.end('404: NOT_FOUND');
  };

  await withNodeServer(listener, async (baseUrl) => {
    await run((target, init) => fetch(`${baseUrl}${target}`, init));
  });
}

describe('vercel adapter', () => {
  it('emits a valid Build Output API directory that serves SSR and API routes', async () => {
    const linkFile = path.join(projectDir, '.vercel', 'project.json');
    await mkdir(path.dirname(linkFile), { recursive: true });
    await writeFile(linkFile, '{"projectId":"prj_test"}', 'utf8');

    const result = await deployProject(config, report, 'vercel');
    expect(await readFile(linkFile, 'utf8')).toBe('{"projectId":"prj_test"}');
    const output = path.join(projectDir, '.vercel', 'output');
    const outputConfig = JSON.parse(await readFile(path.join(output, 'config.json'), 'utf8')) as {
      version: number;
      routes: Array<Record<string, unknown>>;
    };
    expect(outputConfig.version).toBe(3);
    expect(outputConfig.routes).toContainEqual({ handle: 'filesystem' });
    expect(outputConfig.routes).toContainEqual({ src: '/(.*)', dest: '/index' });

    const vcConfig = JSON.parse(
      await readFile(path.join(output, 'functions', 'index.func', '.vc-config.json'), 'utf8'),
    ) as Record<string, unknown>;
    expect(vcConfig.runtime).toBe('nodejs22.x');
    expect(vcConfig.launcherType).toBe('Nodejs');
    expect(vcConfig.supportsResponseStreaming).toBe(true);

    expect(existsSync(path.join(output, 'static', 'manifest.json'))).toBe(true);
    expect(existsSync(path.join(output, 'static', 'hello.txt'))).toBe(true);
    const chunks = readdirSync(path.join(output, 'static', 'chunks'));
    expect(chunks.some((file) => file.endsWith('.js'))).toBe(true);
    expect(chunks.some((file) => file.endsWith('.css'))).toBe(true);

    const module = await loadBundle<{ default: http.RequestListener }>(
      path.join(output, 'functions', 'index.func', 'index.mjs'),
    );
    process.env.JANGO_DEPLOY_TEST = 'from-vercel';
    await withNodeServer(module.default, async (baseUrl) => {
      const home = await fetch(`${baseUrl}/`);
      expect(home.status).toBe(200);
      expect(await home.text()).toContain('Mini App');
      const post = await fetch(`${baseUrl}/blog/hello`);
      expect(post.status).toBe(200);
      expect(await post.text()).toContain('Post hello');
      const api = await fetch(`${baseUrl}/api/hello`);
      expect(api.status).toBe(200);
      expect(await api.json()).toEqual({ hello: 'world' });
      const env = await fetch(`${baseUrl}/env`);
      expect(await env.text()).toContain('env:from-vercel');
      const missing = await fetch(`${baseUrl}/nope`);
      expect(missing.status).toBe(404);
      const withMiddleware = await fetch(`${baseUrl}/about`);
      expect(withMiddleware.headers.get('x-jango-middleware')).toBe('on');
    });
    delete process.env.JANGO_DEPLOY_TEST;
    expect(result.deployCommand).toBe('vercel deploy --prebuilt');
  }, 120_000);

  it('serves static assets, nested routes, dynamic routes and 404s through the emitted routing', async () => {
    await deployProject(config, report, 'vercel');
    const output = path.join(projectDir, '.vercel', 'output');
    const outputConfig = JSON.parse(await readFile(path.join(output, 'config.json'), 'utf8')) as {
      routes: Array<Record<string, unknown>>;
    };
    expect(outputConfig.routes).toContainEqual({
      src: '/chunks/(.*)',
      headers: { 'cache-control': 'public, max-age=31536000, immutable' },
    });
    expect(outputConfig.routes).toContainEqual({
      src: '/assets/(.*)',
      headers: { 'cache-control': 'public, max-age=31536000, immutable' },
    });

    await withVercelServer(output, async (request) => {
      const home = await request('/');
      expect(home.status).toBe(200);
      const html = await home.text();
      expect(html).toContain('Mini App');
      const script = /src="(\/chunks\/[^"]+\.js)"/.exec(html)?.[1];
      const style = /href="(\/chunks\/[^"]+\.css)"/.exec(html)?.[1];
      expect(script).toBeDefined();
      expect(style).toBeDefined();

      const scriptResponse = await request(script!);
      expect(scriptResponse.status).toBe(200);
      expect(scriptResponse.headers.get('content-type')).toContain('javascript');

      const styleResponse = await request(style!);
      expect(styleResponse.status).toBe(200);
      expect(styleResponse.headers.get('content-type')).toContain('text/css');

      const publicFile = await request('/hello.txt');
      expect(publicFile.status).toBe(200);
      expect((await publicFile.text()).trim()).toBe('fixture public file');

      const about = await request('/about');
      expect(about.status).toBe(200);
      expect(await about.text()).toContain('About page');

      const post = await request('/blog/from-vercel');
      expect(post.status).toBe(200);
      expect(await post.text()).toContain('Post from-vercel');

      expect(await (await request('/api/hello')).json()).toEqual({ hello: 'world' });

      const missingChunk = await request('/chunks/missing.js');
      expect(missingChunk.status).toBe(404);

      const missing = await request('/does-not-exist');
      expect(missing.status).toBe(404);
      expect(await missing.text()).toContain('custom not found');

      const head = await request('/', { method: 'HEAD' });
      expect(head.status).toBe(200);
      expect(await head.text()).toBe('');
    });
  }, 120_000);

  it('warns about vercel.json settings that bypass the Build Output API', async () => {
    const vercelJson = path.join(projectDir, 'vercel.json');
    await writeFile(
      vercelJson,
      JSON.stringify({
        framework: 'nextjs',
        outputDirectory: 'public',
        builds: [{ src: '*', use: '@vercel/static' }],
      }),
      'utf8',
    );
    try {
      const result = await deployProject(config, report, 'vercel');
      const warnings = result.warnings.join('\n');
      expect(warnings).toContain('"builds"');
      expect(warnings).toContain('framework "nextjs"');
      expect(warnings).toContain('outputDirectory "public"');
    } finally {
      await rm(vercelJson, { force: true });
    }
  }, 120_000);

  it('fails with a clear error when vercel.json is not valid JSON', async () => {
    const vercelJson = path.join(projectDir, 'vercel.json');
    await writeFile(vercelJson, '{ not json', 'utf8');
    try {
      await expect(deployProject(config, report, 'vercel')).rejects.toThrowError(
        /vercel\.json is not valid JSON/,
      );
    } finally {
      await rm(vercelJson, { force: true });
    }
  }, 120_000);
});

describe('netlify adapter', () => {
  it('emits a Functions 2.0 handler and netlify.toml', async () => {
    const result = await deployProject(config, report, 'netlify');
    const functionFile = path.join(projectDir, 'netlify', 'functions', 'ssr.mjs');
    expect(existsSync(functionFile)).toBe(true);
    const toml = await readFile(path.join(projectDir, 'netlify.toml'), 'utf8');
    expect(toml).toContain('publish = "dist/client"');
    expect(toml).toContain('directory = "netlify/functions"');

    const module = await loadBundle<{
      default: (request: Request) => Promise<Response>;
      config: { path: string; preferStatic: boolean };
    }>(functionFile);
    expect(module.config).toEqual({ path: '/*', preferStatic: true });
    await withFetchHandler(module.default, async (request) => {
      const home = await request('/');
      expect(home.status).toBe(200);
      expect(await home.text()).toContain('Mini App');
      const api = await request('/api/hello');
      expect(await api.json()).toEqual({ hello: 'world' });
      const missing = await request('/nope');
      expect(missing.status).toBe(404);
    });
    expect(result.serverRendered).toBe(true);
  }, 120_000);

  it('keeps an existing netlify.toml and warns instead of overwriting it', async () => {
    const tomlPath = path.join(projectDir, 'netlify.toml');
    await writeFile(tomlPath, '# custom netlify config\n', 'utf8');
    const result = await deployProject(config, report, 'netlify');
    expect(await readFile(tomlPath, 'utf8')).toBe('# custom netlify config\n');
    expect(result.warnings.join('\n')).toMatch(/netlify\.toml already exists/);
  }, 120_000);
});

describe('cloudflare workers adapter', () => {
  it('emits a worker with a fetch handler and wrangler configuration', async () => {
    await deployProject(config, report, 'cloudflare-workers');
    const workerFile = path.join(projectDir, 'dist', 'deploy', 'cloudflare', 'worker.js');
    const wrangler = await readFile(path.join(projectDir, 'wrangler.toml'), 'utf8');
    expect(wrangler).toContain('main = "dist/deploy/cloudflare/worker.js"');
    expect(wrangler).toContain('compatibility_flags = ["nodejs_compat"]');
    expect(wrangler).toContain('directory = "./dist/client"');

    const module = await loadBundle<{
      default: { fetch: (request: Request) => Promise<Response> };
    }>(workerFile);
    await withFetchHandler(module.default.fetch, async (request) => {
      const home = await request('/');
      expect(home.status).toBe(200);
      expect(await home.text()).toContain('Mini App');
      const post = await request('/blog/worker');
      expect(await post.text()).toContain('Post worker');
      const missing = await request('/nope');
      expect(missing.status).toBe(404);
    });
  }, 120_000);

  it('keeps an existing wrangler.toml and warns instead of overwriting it', async () => {
    const tomlPath = path.join(projectDir, 'wrangler.toml');
    await writeFile(tomlPath, '# custom wrangler config\n', 'utf8');
    const result = await deployProject(config, report, 'cloudflare-workers');
    expect(await readFile(tomlPath, 'utf8')).toBe('# custom wrangler config\n');
    expect(result.warnings.join('\n')).toMatch(/wrangler\.toml already exists/);
  }, 120_000);
});

describe('cloudflare pages adapter', () => {
  it('emits _worker.js plus a _routes.json that excludes static files', async () => {
    const result = await deployProject(config, report, 'cloudflare-pages');
    const outDir = path.join(projectDir, 'dist', 'deploy', 'cloudflare-pages');
    const routes = JSON.parse(await readFile(path.join(outDir, '_routes.json'), 'utf8')) as {
      version: number;
      include: string[];
      exclude: string[];
    };
    expect(routes.version).toBe(1);
    expect(routes.include).toEqual(['/*']);
    expect(routes.exclude).toContain('/chunks/*');
    expect(routes.exclude).toContain('/hello.txt');
    expect(existsSync(path.join(outDir, 'chunks'))).toBe(true);

    const module = await loadBundle<{
      default: { fetch: (request: Request) => Promise<Response> };
    }>(path.join(outDir, '_worker.js'));
    await withFetchHandler(module.default.fetch, async (request) => {
      const about = await request('/about');
      expect(about.status).toBe(200);
      expect(await about.text()).toContain('About');
      const api = await request('/api/hello');
      expect(await api.json()).toEqual({ hello: 'world' });
    });
    expect(result.deployCommand).toBe('wrangler pages deploy dist/deploy/cloudflare-pages');
  }, 120_000);
});

describe('static adapter', () => {
  it('prerenders static routes and reports dynamic ones', async () => {
    const result = await deployProject(config, report, 'static');
    const outDir = path.join(projectDir, 'dist', 'deploy', 'static');
    const home = await readFile(path.join(outDir, 'index.html'), 'utf8');
    expect(home).toContain('<!DOCTYPE html>');
    expect(home).toContain('Mini App');
    const about = await readFile(path.join(outDir, 'about', 'index.html'), 'utf8');
    expect(about).toContain('About');
    const notFound = await readFile(path.join(outDir, '404.html'), 'utf8');
    expect(notFound).toContain('404');

    const assetPaths = [...home.matchAll(/(?:src|href)="(\/chunks\/[^"]+)"/g)].map(
      (match) => match[1]!,
    );
    expect(assetPaths.length).toBeGreaterThan(0);
    for (const assetPath of assetPaths) {
      expect(existsSync(path.join(outDir, assetPath))).toBe(true);
    }
    expect(result.warnings.join('\n')).toMatch(/dynamic route \/blog\//i);
    expect(result.warnings.join('\n')).toMatch(/API routes and server actions/i);
  }, 120_000);
});

describe('node adapter', () => {
  it('starts the emitted production server', async () => {
    const result = await deployProject(config, report, 'node');
    expect(result.artifacts[0]?.path).toBe('dist/server/entry.js');
    const entry = path.join(projectDir, 'dist', 'server', 'entry.js');
    const child = spawn(process.execPath, [entry], {
      cwd: projectDir,
      env: { ...process.env, JANGO_PORT: '0', JANGO_HOST: '127.0.0.1' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    try {
      const url = await new Promise<string>((resolve, reject) => {
        let output = '';
        const timer = setTimeout(
          () => reject(new Error(`Server did not start: ${output}`)),
          30_000,
        );
        child.stdout?.on('data', (chunk: Buffer) => {
          output += chunk.toString();
          const match = /ready on (http:\/\/\S+)/.exec(output);
          if (match?.[1] !== undefined) {
            clearTimeout(timer);
            resolve(match[1]);
          }
        });
        child.stderr?.on('data', (chunk: Buffer) => {
          output += chunk.toString();
        });
        child.on('exit', (code) => {
          clearTimeout(timer);
          reject(new Error(`Server exited with ${code}: ${output}`));
        });
      });
      const home = await fetch(`${url}/`);
      expect(home.status).toBe(200);
      const api = await fetch(`${url}/api/hello`);
      expect(await api.json()).toEqual({ hello: 'world' });
    } finally {
      child.kill('SIGTERM');
    }
  }, 120_000);
});
