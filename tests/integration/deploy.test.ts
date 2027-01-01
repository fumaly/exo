/**
 * Deployment integration test for external consumers.
 *
 * Installs the packed `jango-web` tarball into a fresh project (no workspace
 * links), then drives the real CLI: `jango build --target ...`, `jango deploy`,
 * `jango start` and `jango preview`. The generated platform artifacts and the
 * production server are exercised over HTTP.
 */
import { execFile, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const execFileAsync = promisify(execFile);
const jangoTarball = process.env.JANGO_TARBALL;

if (jangoTarball === undefined) {
  throw new Error('The jango-web tarball path was not set by the integration global setup.');
}

const PORT = 4571;
const PREVIEW_PORT = 4572;

let workDir = '';
let cli = '';
let server: ReturnType<typeof spawn> | null = null;

const files: Record<string, string> = {
  'package.json': JSON.stringify(
    { name: 'jango-deploy-app', private: true, type: 'module' },
    null,
    2,
  ),
  'tsconfig.json': JSON.stringify(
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
  'jango.config.ts': `import { defineConfig } from 'jango-web';

export default defineConfig({
  app: { name: 'Deploy App', description: 'Deployment integration test' },
  deploy: { projectName: 'jango-deploy-app' },
});
`,
  'src/app.tsx': `export default function App({ children }: { children?: unknown }) {
  return <main><h1>Deploy App</h1>{children}</main>;
}
`,
  'src/pages/index.tsx': `export default function Home() {
  return <p>home page</p>;
}
`,
  'src/pages/blog/[slug].tsx': `export default function Post({ params }: { params: Record<string, string> }) {
  return <article><h2>post:{params.slug}</h2></article>;
}
`,
  'src/pages/api/hello.ts': `export function GET() {
  return Response.json({ ok: true });
}
`,
  'src/pages/env.tsx': `export default function Env() {
  return <p>env:{process.env.JANGO_DEPLOY_TEST ?? 'unset'}</p>;
}
`,
  'src/pages/counter.tsx': `import { useActionData } from 'jango-web/router';

export async function action({ formData }: { formData: FormData }) {
  return { delta: Number(formData.get('delta') ?? 0) };
}

export default function Counter() {
  const result = useActionData<{ delta: number }>();
  return <p>delta:{result?.delta ?? 'none'}</p>;
}
`,
  'src/middleware.ts': `import { defineMiddleware } from 'jango-web/server';

export default defineMiddleware(async (_context, next) => {
  const response = await next();
  response.headers.set('x-jango-middleware', 'on');
  return response;
});
`,
  'public/hello.txt': 'hello from public\n',
};

async function run(
  command: string,
  args: string[],
  options: { cwd?: string; env?: NodeJS.ProcessEnv } = {},
): Promise<string> {
  const { stdout } = await execFileAsync(command, args, {
    cwd: options.cwd ?? workDir,
    env: options.env ?? process.env,
    encoding: 'utf8',
  });
  return stdout;
}

/** Buffers a child's output so a failed readiness wait can show why it never listened. */
function collectOutput(child: ReturnType<typeof spawn>): () => string {
  let output = '';
  child.stdout?.on('data', (chunk: Buffer) => {
    output += chunk.toString();
  });
  child.stderr?.on('data', (chunk: Buffer) => {
    output += chunk.toString();
  });
  return () => output.trim();
}

async function waitFor(url: string, attempts = 120, output?: () => string): Promise<Response> {
  let lastError: unknown = null;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      return await fetch(url);
    } catch (error) {
      lastError = error;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  const logs = output?.() ?? '';
  throw new Error(
    `Server did not respond at ${url}: ${String(lastError)}${logs === '' ? '' : `\n${logs}`}`,
  );
}

beforeAll(async () => {
  workDir = await mkdtemp(path.join(tmpdir(), 'jango-deploy-it-'));
  for (const [relative, contents] of Object.entries(files)) {
    const target = path.join(workDir, relative);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, contents, 'utf8');
  }
  await run('npm', ['install', '--no-audit', '--no-fund', '--loglevel=error', jangoTarball]);
  cli = path.join(workDir, 'node_modules', 'jango-web', 'dist', 'cli.js');
}, 300_000);

afterAll(async () => {
  if (server !== null) {
    const stopping = server;
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, 5_000);
      stopping.once('exit', () => {
        clearTimeout(timer);
        resolve();
      });
      stopping.kill('SIGTERM');
    });
    server = null;
  }
  if (workDir !== '') {
    await rm(workDir, { recursive: true, force: true });
  }
});

describe('jango build without --target', () => {
  it('writes dist/ only when no platform is detected', async () => {
    await rm(path.join(workDir, '.vercel', 'output'), { recursive: true, force: true });
    const stdout = await run(process.execPath, [cli, 'build']);
    expect(stdout).not.toContain('Preparing Vercel output');
    expect(existsSync(path.join(workDir, '.vercel', 'output'))).toBe(false);
    expect(existsSync(path.join(workDir, 'dist', 'client', 'manifest.json'))).toBe(true);
  }, 180_000);

  it('emits .vercel/output when the Vercel build environment is detected', async () => {
    const stdout = await run(process.execPath, [cli, 'build'], {
      env: { ...process.env, VERCEL: '1' },
    });
    expect(stdout).toContain('Detected vercel from VERCEL=1');
    expect(stdout).toContain('Preparing Vercel output');
    expect(stdout).not.toContain('Next: vercel deploy --prebuilt');

    const output = path.join(workDir, '.vercel', 'output');
    expect(existsSync(path.join(output, 'config.json'))).toBe(true);
    expect(existsSync(path.join(output, 'functions', 'index.func', 'index.mjs'))).toBe(true);
    expect(existsSync(path.join(output, 'functions', 'index.func', '.vc-config.json'))).toBe(true);
    expect(existsSync(path.join(output, 'static', 'hello.txt'))).toBe(true);
    expect(existsSync(path.join(output, 'static', 'manifest.json'))).toBe(true);
  }, 180_000);

  it('warns when a Vercel build targets another platform', async () => {
    const { stdout, stderr } = await execFileAsync(
      process.execPath,
      [cli, 'build', '--target', 'static'],
      { cwd: workDir, env: { ...process.env, VERCEL: '1' }, encoding: 'utf8' },
    );
    expect(stdout).toContain('Static hosting');
    expect(stderr).toContain('Vercel only serves .vercel/output');
  }, 180_000);
});

describe('jango build --target vercel', () => {
  it('produces a Build Output API directory with a runnable function', async () => {
    const stdout = await run(process.execPath, [cli, 'build', '--target', 'vercel']);
    expect(stdout).toContain('Preparing Vercel output');
    expect(stdout).toContain('vercel deploy --prebuilt');

    const output = path.join(workDir, '.vercel', 'output');
    expect(existsSync(path.join(output, 'config.json'))).toBe(true);
    expect(existsSync(path.join(output, 'functions', 'index.func', 'index.mjs'))).toBe(true);
    expect(existsSync(path.join(output, 'functions', 'index.func', '.vc-config.json'))).toBe(true);
    expect(existsSync(path.join(output, 'static', 'hello.txt'))).toBe(true);
    expect(existsSync(path.join(output, 'static', 'manifest.json'))).toBe(true);

    const config = JSON.parse(await readFile(path.join(output, 'config.json'), 'utf8')) as {
      version: number;
      routes: Array<Record<string, unknown>>;
    };
    expect(config.version).toBe(3);
    expect(config.routes).toContainEqual({ handle: 'filesystem' });
    expect(config.routes).toContainEqual({ src: '/(.*)', dest: '/index' });

    const functionFile = path.join(output, 'functions', 'index.func', 'index.mjs');
    const specifier = `${pathToFileURL(functionFile).href}?v=${Date.now()}`;
    const module = (await import(/* @vite-ignore */ specifier)) as {
      default: (request: Request, response: unknown) => void;
    };
    expect(typeof module.default).toBe('function');
  }, 180_000);
});

describe('jango deploy --target netlify', () => {
  it('emits the function, netlify.toml and reports the deploy command', async () => {
    const stdout = await run(process.execPath, [cli, 'deploy', '--target', 'netlify']);
    expect(stdout).toContain('Deploy target: Netlify');
    expect(stdout).toContain('netlify deploy --prod');
    expect(existsSync(path.join(workDir, 'netlify', 'functions', 'ssr.mjs'))).toBe(true);
    const toml = await readFile(path.join(workDir, 'netlify.toml'), 'utf8');
    expect(toml).toContain('publish = "dist/client"');
  }, 180_000);
});

describe('jango deploy without --target', () => {
  it('detects Vercel from the build environment', async () => {
    const stdout = await run(process.execPath, [cli, 'deploy'], {
      env: { ...process.env, VERCEL: '1' },
    });
    expect(stdout).toContain('Deploy target: Vercel');
    expect(existsSync(path.join(workDir, '.vercel', 'output', 'config.json'))).toBe(true);
  }, 180_000);
});

describe('jango build --target cloudflare-workers', () => {
  it('emits a worker, wrangler.toml and a runnable fetch handler', async () => {
    const stdout = await run(process.execPath, [cli, 'build', '--target', 'cloudflare-workers']);
    expect(stdout).toContain('wrangler deploy');

    const workerFile = path.join(workDir, 'dist', 'deploy', 'cloudflare', 'worker.js');
    expect(existsSync(workerFile)).toBe(true);
    const wrangler = await readFile(path.join(workDir, 'wrangler.toml'), 'utf8');
    expect(wrangler).toContain('main = "dist/deploy/cloudflare/worker.js"');
    expect(wrangler).toContain('compatibility_flags = ["nodejs_compat"]');
    expect(wrangler).toContain('directory = "./dist/client"');
    expect(wrangler).toContain('name = "jango-deploy-app"');

    const specifier = `${pathToFileURL(workerFile).href}?v=${Date.now()}`;
    const module = (await import(/* @vite-ignore */ specifier)) as {
      default: { fetch: (request: Request) => Promise<Response> };
    };
    const request = (target: string): Promise<Response> =>
      module.default.fetch(new Request(`https://example.com${target}`));
    const home = await request('/');
    expect(home.status).toBe(200);
    expect(await home.text()).toContain('home page');
    expect((await request('/blog/worker')).status).toBe(200);
    expect(await (await request('/api/hello')).json()).toEqual({ ok: true });
    expect((await request('/missing')).status).toBe(404);
  }, 180_000);
});

describe('jango build --target cloudflare-pages', () => {
  it('emits _worker.js, _routes.json and a runnable fetch handler', async () => {
    await run(process.execPath, [cli, 'build', '--target', 'cloudflare-pages']);
    const outDir = path.join(workDir, 'dist', 'deploy', 'cloudflare-pages');
    const workerFile = path.join(outDir, '_worker.js');
    expect(existsSync(workerFile)).toBe(true);
    expect(existsSync(path.join(outDir, 'hello.txt'))).toBe(true);

    const routes = JSON.parse(await readFile(path.join(outDir, '_routes.json'), 'utf8')) as {
      version: number;
      include: string[];
      exclude: string[];
    };
    expect(routes.version).toBe(1);
    expect(routes.include).toEqual(['/*']);
    expect(routes.exclude).toContain('/hello.txt');

    const specifier = `${pathToFileURL(workerFile).href}?v=${Date.now()}`;
    const module = (await import(/* @vite-ignore */ specifier)) as {
      default: { fetch: (request: Request) => Promise<Response> };
    };
    const home = await module.default.fetch(new Request('https://example.com/'));
    expect(home.status).toBe(200);
    expect(await home.text()).toContain('home page');
  }, 180_000);
});

describe('jango build --target static', () => {
  it('prerenders static pages and keeps public files', async () => {
    const stdout = await run(process.execPath, [cli, 'build', '--target', 'static']);
    expect(stdout).toContain('Static hosting');
    const outDir = path.join(workDir, 'dist', 'deploy', 'static');
    expect(existsSync(path.join(outDir, 'index.html'))).toBe(true);
    expect(existsSync(path.join(outDir, '404.html'))).toBe(true);
    expect(existsSync(path.join(outDir, 'hello.txt'))).toBe(true);
    const html = await readFile(path.join(outDir, 'index.html'), 'utf8');
    expect(html).toContain('home page');
    expect(html).toContain('/chunks/');
  }, 180_000);
});

describe('jango start', () => {
  it('serves SSR, dynamic routes, API routes, actions and public files', async () => {
    // Bind explicitly: `localhost` can resolve to ::1 on some CI hosts, which
    // would leave 127.0.0.1 unserved.
    server = spawn(
      process.execPath,
      [cli, 'start', '--port', String(PORT), '--host', '127.0.0.1'],
      {
        cwd: workDir,
        env: { ...process.env, JANGO_DEPLOY_TEST: 'from-node' },
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    );
    const output = collectOutput(server);
    const base = `http://127.0.0.1:${PORT}`;
    const home = await waitFor(`${base}/`, 120, output);
    expect(home.status).toBe(200);
    const homeHtml = await home.text();
    expect(homeHtml).toContain('home page');
    expect(homeHtml).toContain('/chunks/');

    const post = await fetch(`${base}/blog/from-node`);
    expect(post.status).toBe(200);
    expect(await post.text()).toContain('post:from-node');

    const api = await fetch(`${base}/api/hello`);
    expect(await api.json()).toEqual({ ok: true });

    const asset = await fetch(`${base}/hello.txt`);
    expect(asset.status).toBe(200);
    expect(await asset.text()).toContain('hello from public');

    const env = await fetch(`${base}/env`);
    expect(await env.text()).toContain('env:from-node');

    const head = await fetch(`${base}/`, { method: 'HEAD' });
    expect(head.status).toBe(200);
    expect(await head.text()).toBe('');

    const missing = await fetch(`${base}/does-not-exist`);
    expect(missing.status).toBe(404);

    const csrf = await fetch(`${base}/counter`);
    const cookie = csrf.headers.get('set-cookie') ?? '';
    expect(cookie).toContain('jango_csrf=');
    const token = /jango_csrf=([^;]+)/.exec(cookie)?.[1];
    expect(token).toBeDefined();

    const action = await fetch(`${base}/counter`, {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        origin: base,
        cookie: `jango_csrf=${token}`,
      },
      body: 'delta=2',
    });
    expect(action.status).toBe(200);
    expect(await action.text()).toContain('delta:2');
  }, 180_000);
});

describe('jango preview', () => {
  it('builds and serves the production output', async () => {
    const preview = spawn(
      process.execPath,
      [cli, 'preview', '--port', String(PREVIEW_PORT), '--host', '127.0.0.1'],
      { cwd: workDir, stdio: ['ignore', 'pipe', 'pipe'] },
    );
    const output = collectOutput(preview);
    try {
      const response = await waitFor(`http://127.0.0.1:${PREVIEW_PORT}/`, 120, output);
      expect(response.status).toBe(200);
      expect(await response.text()).toContain('home page');
    } finally {
      preview.kill('SIGTERM');
    }
  }, 180_000);
});
