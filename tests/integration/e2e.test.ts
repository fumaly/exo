/**
 * End-to-end full-stack test against the packed @fumaly/exo tarball:
 *
 * 1. `exo create` a fresh project in a temp directory
 * 2. install the packed tarball as the @fumaly/exo dependency (real npm install)
 * 3. type-check the generated project against the published types
 * 4. run `exo dev`, verify SSR pages, API routes, static files, 404
 * 5. run `exo build`, verify the production output
 * 6. run `exo start`, verify the production server over HTTP
 * 7. verify `npx @fumaly/exo` / `npm exec -- exo` work
 */
import { execFile, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const execFileAsync = promisify(execFile);
const root = process.env.EXO_ROOT ?? fileURLToPath(new URL('../..', import.meta.url));
const tarball = process.env.EXO_TARBALL;
const expectedVersion = (
  JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8')) as { version: string }
).version;
if (tarball === undefined) {
  throw new Error('EXO_TARBALL was not set by the global setup.');
}

let workDir = '';
let appDir = '';

function run(command: string, args: string[], cwd: string): Promise<string> {
  return execFileAsync(command, args, { cwd, maxBuffer: 1024 * 1024 * 64 }).then(
    (result) => result.stdout,
  );
}

async function waitForServer(url: string, attempts = 120): Promise<void> {
  let lastError: unknown = null;
  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      const response = await fetch(url);
      if (response.status > 0) {
        return;
      }
    } catch (error) {
      lastError = error;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`Server never started at ${url}: ${String(lastError)}`);
}

describe('exo create', () => {
  it('generates a complete, valid project', async () => {
    workDir = await mkdtemp(path.join(tmpdir(), 'exo-e2e-'));
    appDir = path.join(workDir, 'my-app');
    const output = await run(
      'node',
      [path.join(root, 'dist', 'cli.js'), 'create', 'my-app', '--no-install', '--no-git', '--yes'],
      workDir,
    );
    expect(output).toContain('exo application created successfully!');

    const expected = [
      'package.json',
      'tsconfig.json',
      'exo.config.ts',
      'src/app.tsx',
      'src/app.css',
      'src/components/Counter.tsx',
      'src/pages/index.tsx',
      'src/pages/about.tsx',
      'public/favicon.svg',
      '.gitignore',
      'README.md',
    ];
    for (const file of expected) {
      expect(existsSync(path.join(appDir, file)), `missing ${file}`).toBe(true);
    }
    const pkg = JSON.parse(await readFile(path.join(appDir, 'package.json'), 'utf8'));
    expect(pkg.name).toBe('my-app');
    expect(pkg.scripts.dev).toBe('exo dev');

    // The minimal template has no API route; add one so the e2e suite keeps
    // covering API route discovery and serialization.
    await mkdir(path.join(appDir, 'src', 'pages', 'api'), { recursive: true });
    await writeFile(
      path.join(appDir, 'src', 'pages', 'api', 'hello.ts'),
      `export function GET(): Response {
  return Response.json({ hello: 'world', framework: '@fumaly/exo' });
}
`,
      'utf8',
    );
  }, 60_000);

  it('rejects invalid names and existing directories', async () => {
    await expect(
      run('node', [path.join(root, 'dist', 'cli.js'), 'create', 'invalid!name'], workDir),
    ).rejects.toThrow();
    await expect(
      run('node', [path.join(root, 'dist', 'cli.js'), 'create', 'my-app'], workDir),
    ).rejects.toThrow();
  });
});

describe('consumer install', () => {
  it('installs the packed tarball with npm', async () => {
    const output = await run(
      'npm',
      ['install', '--no-audit', '--no-fund', '--loglevel=error', tarball],
      appDir,
    );
    expect(output).not.toMatch(/ERR/i);
    const cli = path.join(appDir, 'node_modules', '@fumaly/exo', 'dist', 'cli.js');
    expect(existsSync(cli)).toBe(true);
    const installed = JSON.parse(
      await readFile(path.join(appDir, 'node_modules', '@fumaly/exo', 'package.json'), 'utf8'),
    );
    expect(installed.name).toBe('@fumaly/exo');
  }, 300_000);

  it('type-checks the generated project against the published types', async () => {
    await writeFile(
      path.join(appDir, 'src', 'package-exports.ts'),
      `import { Form, navigate, useLoaderData, type LoaderContext } from '@fumaly/exo/router';
import { CookieJar, renderToString, type Middleware } from '@fumaly/exo/server';
import { mount, unmount, type MountHandle } from '@fumaly/exo/client';
import { invokeServerAction, type ServerActionEndpointOptions } from '@fumaly/exo/actions';

export type ExportsSmoke = {
  context: LoaderContext;
  middleware: Middleware;
  mount: typeof mount;
  unmount: typeof unmount;
  handle: MountHandle | null;
  form: typeof Form;
  navigate: typeof navigate;
  loaderData: typeof useLoaderData;
  render: typeof renderToString;
  cookies: typeof CookieJar;
  invoke: typeof invokeServerAction;
  endpoint: ServerActionEndpointOptions | null;
};
`,
      'utf8',
    );
    await run(
      'npm',
      ['install', '--no-audit', '--no-fund', '--loglevel=error', '--save-dev', 'typescript@5.9.3'],
      appDir,
    );
    const output = await run('npx', ['tsc', '--noEmit'], appDir);
    expect(output).toBe('');
  }, 300_000);

  it('imports every documented subpath at runtime', async () => {
    const script = [
      "const names = ['@fumaly/exo', '@fumaly/exo/router', '@fumaly/exo/server', '@fumaly/exo/client', '@fumaly/exo/actions'];",
      'const mods = await Promise.all(names.map((name) => import(name)));',
      "if (mods.some((mod) => Object.keys(mod).length === 0)) throw new Error('empty export');",
      "console.log(names.map((name, index) => name + ':' + Object.keys(mods[index]).length).join(' '));",
    ].join('\n');
    const output = await run('node', ['--input-type=module', '-e', script], appDir);
    expect(output).toContain('@fumaly/exo/router');
    expect(output).toContain('@fumaly/exo/server');
    expect(output).toContain('@fumaly/exo/client');
    expect(output).toContain('@fumaly/exo/actions');
  }, 60_000);

  it('inspects the project as JSON', async () => {
    const output = await run(
      'node',
      ['node_modules/@fumaly/exo/dist/cli.js', 'inspect', '--json'],
      appDir,
    );
    const report = JSON.parse(output) as {
      config: { app: { name: string } };
      routes: { path: string }[];
      actions: string[];
    };
    expect(report.config.app.name).toBe('My App');
    expect(report.routes.map((route) => route.path)).toContain('/');
    expect(report.actions).toEqual([]);
  }, 60_000);

  it('checks configuration and routes', async () => {
    const output = await run(
      'node',
      ['node_modules/@fumaly/exo/dist/cli.js', 'check', '--no-types'],
      appDir,
    );
    expect(output).toContain('ok');
    expect(output).toContain('page(s)');
  }, 60_000);

  it('plans an upgrade without writing', async () => {
    const before = await readFile(path.join(appDir, 'package.json'), 'utf8');
    const output = await run(
      'node',
      ['node_modules/@fumaly/exo/dist/cli.js', 'upgrade', '--dry-run'],
      appDir,
    );
    expect(output).toContain('@fumaly/exo');
    expect(output).toContain(`^${expectedVersion}`);
    expect(await readFile(path.join(appDir, 'package.json'), 'utf8')).toBe(before);
  }, 60_000);

  it('runs the CLI through npx @fumaly/exo and npm exec -- exo', async () => {
    const viaNpx = await run('npx', ['--no-install', '@fumaly/exo', '--version'], appDir);
    expect(viaNpx.trim().endsWith(expectedVersion)).toBe(true);
    const viaExec = await run('npm', ['exec', '--', 'exo', '--version'], appDir);
    expect(viaExec.trim().endsWith(expectedVersion)).toBe(true);
  }, 120_000);
});

describe('exo dev', () => {
  let dev: ReturnType<typeof spawn> | null = null;
  const port = 4310;

  beforeAll(async () => {
    dev = spawn('node', ['node_modules/@fumaly/exo/dist/cli.js', 'dev', '--port', String(port)], {
      cwd: appDir,
      env: { ...process.env, NO_COLOR: '1' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    dev.stdout?.on('data', (chunk: Buffer) => {
      const text = chunk.toString();
      if (text.includes('[exo]')) {
        // keep logs quiet unless debugging
      }
    });
    dev.stderr?.on('data', (chunk: Buffer) => {
      const text = chunk.toString();
      if (process.env.EXO_DEBUG === '1') {
        console.error(text);
      }
    });
    await waitForServer(`http://localhost:${port}/`);
  }, 120_000);

  afterAll(() => {
    dev?.kill('SIGTERM');
  });

  it('serves server-rendered pages', async () => {
    const response = await fetch(`http://localhost:${port}/`);
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain('<!DOCTYPE html>');
    expect(html).toContain('Server rendered by default');
    expect(html).toContain('counter-value');
    expect(html).toMatch(/<script type="module" src="\/chunks\/[^"]+\.js"><\/script>/);
    expect(html).toMatch(/<link rel="stylesheet" href="\/chunks\/[^"]+\.css"[^>]*>/);
  });

  it('serves the about page', async () => {
    const html = await (await fetch(`http://localhost:${port}/about`)).text();
    expect(html).toContain('About');
  });

  it('serves the client hydration entry', async () => {
    const home = await (await fetch(`http://localhost:${port}/`)).text();
    const entry = /<script type="module" src="([^"]+)"><\/script>/.exec(home)?.[1];
    expect(entry).toBeDefined();
    const response = await fetch(`http://localhost:${port}${entry}`);
    expect(response.status).toBe(200);
    const js = await response.text();
    expect(js).toContain('exo-app');
    expect(js).not.toContain('@fumaly/exo/server');
    expect(js).not.toContain('node:http');
  });

  it('serves CSS from the dev server', async () => {
    const home = await (await fetch(`http://localhost:${port}/`)).text();
    const cssHref = /<link rel="stylesheet" href="([^"]+)"[^>]*>/.exec(home)?.[1];
    expect(cssHref).toBeDefined();
    const response = await fetch(`http://localhost:${port}${cssHref}`);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/css');
  });

  it('serves API routes', async () => {
    const response = await fetch(`http://localhost:${port}/api/hello`);
    expect(response.status).toBe(200);
    const json = (await response.json()) as { hello: string; framework: string };
    expect(json.hello).toBe('world');
    expect(json.framework).toBe('@fumaly/exo');
  });

  it('serves public/ files', async () => {
    const response = await fetch(`http://localhost:${port}/favicon.svg`);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('svg');
  });

  it('returns 404 for unknown pages', async () => {
    const response = await fetch(`http://localhost:${port}/nope`);
    expect(response.status).toBe(404);
    expect(await response.text()).toContain('404');
  });

  it('rebuilds on file change', async () => {
    const pageFile = path.join(appDir, 'src', 'pages', 'index.tsx');
    const original = await readFile(pageFile, 'utf8');
    await new Promise((resolve) => setTimeout(resolve, 400));
    await import('node:fs/promises').then((fs) =>
      fs.writeFile(pageFile, original.replace('Server rendered by default', 'Rebuilt:'), 'utf8'),
    );
    try {
      let sawRebuilt = false;
      for (let attempt = 0; attempt < 40; attempt++) {
        await new Promise((resolve) => setTimeout(resolve, 250));
        const html = await (await fetch(`http://localhost:${port}/`)).text();
        if (html.includes('Rebuilt:')) {
          sawRebuilt = true;
          break;
        }
      }
      expect(sawRebuilt).toBe(true);
    } finally {
      await import('node:fs/promises').then((fs) => fs.writeFile(pageFile, original, 'utf8'));
    }
  }, 30_000);
});

describe('exo build', () => {
  it('produces a runnable production build', async () => {
    const output = await run('node', ['node_modules/@fumaly/exo/dist/cli.js', 'build'], appDir);
    expect(output).not.toMatch(/Build failed/);
    expect(existsSync(path.join(appDir, 'dist', 'server', 'entry.js'))).toBe(true);
    expect(existsSync(path.join(appDir, 'dist', 'client', 'manifest.json'))).toBe(true);
    expect(existsSync(path.join(appDir, 'dist', 'server', 'manifest.json'))).toBe(true);
    const clientManifest = JSON.parse(
      await readFile(path.join(appDir, 'dist', 'client', 'manifest.json'), 'utf8'),
    ) as { pages: Record<string, { js: string | null }> };
    expect(clientManifest.pages['/']?.js).toMatch(/\/chunks\/exo-page-index-[^"]+\.js/);
  }, 180_000);
});

describe('exo start (production server)', () => {
  const port = 4311;
  let prod: ReturnType<typeof spawn> | null = null;

  beforeAll(async () => {
    prod = spawn(
      'node',
      ['node_modules/@fumaly/exo/dist/cli.js', 'start', '--port', String(port)],
      {
        cwd: appDir,
        env: { ...process.env, NO_COLOR: '1' },
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    );
    prod.stderr?.on('data', (chunk: Buffer) => {
      if (process.env.EXO_DEBUG === '1') {
        console.error(chunk.toString());
      }
    });
    await waitForServer(`http://localhost:${port}/`);
  }, 60_000);

  afterAll(() => {
    prod?.kill('SIGTERM');
  });

  it('serves pages with hydration and css entrypoints', async () => {
    const html = await (await fetch(`http://localhost:${port}/`)).text();
    expect(html).toContain('Server rendered by default');
    expect(html).toMatch(
      /<script type="module" src="\/chunks\/exo-page-index-[^"]+\.js"><\/script>/,
    );
    expect(html).toMatch(/<link rel="stylesheet" href="\/chunks\/[^"]+\.css"[^>]*>/);
  });

  it('serves the hashed client chunk with immutable caching', async () => {
    const home = await (await fetch(`http://localhost:${port}/`)).text();
    const entry = /<script type="module" src="([^"]+)"><\/script>/.exec(home)?.[1];
    const response = await fetch(`http://localhost:${port}${entry}`);
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toContain('immutable');
    const js = await response.text();
    expect(js).toContain('exo-app');
    expect(js).not.toContain('node:http');
  });

  it('serves the API in production', async () => {
    const json = (await (await fetch(`http://localhost:${port}/api/hello`)).json()) as {
      framework: string;
    };
    expect(json.framework).toBe('@fumaly/exo');
  });

  it('answers HEAD requests without a body', async () => {
    const response = await fetch(`http://localhost:${port}/`, { method: 'HEAD' });
    expect(response.status).toBe(200);
    expect(await response.text()).toBe('');
  });

  it('returns 404 for unknown pages and JSON 404 for unknown API paths', async () => {
    expect((await fetch(`http://localhost:${port}/missing`)).status).toBe(404);
    const apiResponse = await fetch(`http://localhost:${port}/api/missing`);
    expect(apiResponse.status).toBe(404);
    expect(apiResponse.headers.get('content-type')).toContain('application/json');
  });

  it('serves public/ assets from the built client directory', async () => {
    const response = await fetch(`http://localhost:${port}/favicon.svg`);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('svg');
  });
});

afterAll(async () => {
  if (workDir !== '') {
    await rm(workDir, { recursive: true, force: true });
  }
});
