/**
 * External consumer tests for the `create-exo-app` scaffolder.
 *
 * The scaffolder and the framework are installed from their packed tarballs
 * (no workspace symlinks), then every template is generated, type-checked,
 * built and run. The minimal template is additionally hydrated in happy-dom
 * against the real production client bundle; the other templates are verified
 * over HTTP (server rendering, dynamic routes, 404s and form actions).
 */
import { execFile, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const execFileAsync = promisify(execFile);
const root = process.env.EXO_ROOT ?? fileURLToPath(new URL('../..', import.meta.url));
const exoTarball = process.env.EXO_TARBALL;
const scaffolderTarball = process.env.CREATE_EXO_APP_TARBALL;

if (exoTarball === undefined || scaffolderTarball === undefined) {
  throw new Error('Tarball paths were not set by the integration global setup.');
}

const TEMPLATES = ['minimal', 'dashboard', 'blog', 'forms'] as const;
const PORTS: Record<(typeof TEMPLATES)[number], number> = {
  minimal: 4530,
  dashboard: 4531,
  blog: 4532,
  forms: 4533,
};

let workDir = '';
let appsDir = '';
const appDirs = new Map<string, string>();

function run(command: string, args: string[], cwd: string): Promise<string> {
  return execFileAsync(command, args, {
    cwd,
    maxBuffer: 1024 * 1024 * 64,
  }).then((result) => result.stdout);
}

interface RunResult {
  code: number;
  stdout: string;
  stderr: string;
}

function runExpectingFailure(command: string, args: string[], cwd: string): Promise<RunResult> {
  return new Promise((resolve) => {
    execFile(command, args, { cwd, maxBuffer: 1024 * 1024 * 16 }, (error, stdout, stderr) => {
      const code = error === null ? 0 : typeof error.code === 'number' ? error.code : 1;
      resolve({ code, stdout: String(stdout), stderr: String(stderr) });
    });
  });
}

async function waitForServer(url: string, attempts = 160): Promise<void> {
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

async function stopServer(child: ReturnType<typeof spawn> | null): Promise<void> {
  if (child === null) {
    return;
  }
  child.kill('SIGTERM');
  await new Promise((resolve) => setTimeout(resolve, 200));
}

/** Extract the CSRF cookie value the server sets on its first response. */
function csrfFrom(response: Response): string {
  const cookie = response.headers.getSetCookie?.() ?? [];
  for (const entry of cookie) {
    const match = /exo_csrf=([^;]+)/.exec(entry);
    if (match?.[1] !== undefined) {
      return match[1];
    }
  }
  return '';
}

async function entryChunkFor(appDir: string, prefix: string): Promise<string> {
  const chunks = path.join(appDir, 'dist', 'client', 'chunks');
  const files = await readdir(chunks);
  const entry = files.find((file) => file.startsWith(prefix) && file.endsWith('.js'));
  if (entry === undefined) {
    throw new Error(`No client chunk ${prefix}* in ${chunks}. Found: ${files.join(', ')}`);
  }
  return path.join(chunks, entry);
}

beforeAll(async () => {
  workDir = await mkdtemp(path.join(tmpdir(), 'exo-create-exo-app-'));
  appsDir = path.join(workDir, 'apps');
  await mkdir(appsDir, { recursive: true });
  await writeFile(
    path.join(workDir, 'package.json'),
    JSON.stringify({ name: 'consumer', private: true }),
  );
  await run(
    'npm',
    ['install', '--no-audit', '--no-fund', '--loglevel=error', scaffolderTarball],
    workDir,
  );
}, 300_000);

afterAll(async () => {
  if (workDir !== '') {
    await rm(workDir, { recursive: true, force: true });
  }
});

describe('create-exo-app from a tarball', () => {
  it('exposes the binary and its metadata', async () => {
    const bin = path.join(workDir, 'node_modules', '.bin', 'create-exo-app');
    expect(existsSync(bin)).toBe(true);
    const version = await run('npx', ['--no-install', 'create-exo-app', '--version'], workDir);
    expect(version.trim()).toBe('create-exo-app 0.3.0');

    const pkg = JSON.parse(
      await readFile(path.join(workDir, 'node_modules', 'create-exo-app', 'package.json'), 'utf8'),
    ) as { name: string; version: string; license: string; bin: Record<string, string> };
    expect(pkg.name).toBe('create-exo-app');
    expect(pkg.version).toBe('0.3.0');
    expect(pkg.license).toBe('MIT');
    expect(pkg.bin['create-exo-app']).toBe('./dist/bin.js');
  }, 120_000);

  it('prints help', async () => {
    const out = await run('npx', ['--no-install', 'create-exo-app', '--help'], workDir);
    expect(out).toContain('npx create-exo-app my-app');
    expect(out).toContain('--package-manager');
  }, 120_000);

  for (const template of TEMPLATES) {
    it(`generates the ${template} template without installing`, async () => {
      const name = `${template}-app`;
      const out = await run(
        'npx',
        [
          '--no-install',
          'create-exo-app',
          name,
          '--template',
          template,
          '--no-install',
          '--no-git',
          '--yes',
        ],
        appsDir,
      );
      expect(out).toContain('exo application created successfully!');

      const appDir = path.join(appsDir, name);
      appDirs.set(template, appDir);
      expect(existsSync(path.join(appDir, 'package.json'))).toBe(true);
      expect(existsSync(path.join(appDir, 'exo.config.ts'))).toBe(true);
      expect(existsSync(path.join(appDir, 'src', 'app.tsx'))).toBe(true);
      expect(existsSync(path.join(appDir, 'src', 'pages', 'index.tsx'))).toBe(true);
      expect(existsSync(path.join(appDir, '.gitignore'))).toBe(true);
      expect(existsSync(path.join(appDir, 'node_modules'))).toBe(false);

      const pkg = JSON.parse(await readFile(path.join(appDir, 'package.json'), 'utf8')) as {
        name: string;
        dependencies: Record<string, string>;
      };
      expect(pkg.name).toBe(name);
      expect(pkg.dependencies['@fumaly/exo']).toBe('^0.3.0');

      const config = await readFile(path.join(appDir, 'exo.config.ts'), 'utf8');
      expect(config).not.toContain('__EXO_');
    }, 120_000);
  }

  it('keeps template-specific routes', async () => {
    const dashboard = appDirs.get('dashboard') ?? '';
    expect(existsSync(path.join(dashboard, 'src', 'pages', 'dashboard', 'layout.tsx'))).toBe(true);
    expect(existsSync(path.join(dashboard, 'src', 'pages', 'dashboard', 'loading.tsx'))).toBe(true);

    const blog = appDirs.get('blog') ?? '';
    expect(existsSync(path.join(blog, 'src', 'pages', 'blog', '[slug].tsx'))).toBe(true);
    expect(existsSync(path.join(blog, 'src', 'pages', 'not-found.tsx'))).toBe(true);

    const forms = appDirs.get('forms') ?? '';
    expect(existsSync(path.join(forms, 'src', 'actions', 'feedback.ts'))).toBe(true);
    expect(existsSync(path.join(forms, 'src', 'pages', 'feedback.tsx'))).toBe(true);
  });

  it('protects existing files and rejects invalid input', async () => {
    await mkdir(path.join(appsDir, 'occupied'));
    await writeFile(path.join(appsDir, 'occupied', 'important.txt'), 'user data');

    const occupied = await runExpectingFailure(
      'npx',
      ['--no-install', 'create-exo-app', 'occupied', '--yes', '--no-install', '--no-git'],
      appsDir,
    );
    expect(occupied.code).not.toBe(0);
    expect(occupied.stderr).toContain('not empty');
    expect(await readFile(path.join(appsDir, 'occupied', 'important.txt'), 'utf8')).toBe(
      'user data',
    );

    const invalidName = await runExpectingFailure(
      'npx',
      ['--no-install', 'create-exo-app', 'bad!name', '--yes'],
      appsDir,
    );
    expect(invalidName.code).not.toBe(0);
    expect(invalidName.stderr).toContain('may only contain');

    const unknownFlag = await runExpectingFailure(
      'npx',
      ['--no-install', 'create-exo-app', 'x', '--bogus'],
      appsDir,
    );
    expect(unknownFlag.code).toBe(2);
    expect(unknownFlag.stderr).toContain('Unknown option "--bogus"');
  }, 180_000);
});

describe('generated projects build against the packed framework', () => {
  for (const template of TEMPLATES) {
    it(`installs, type-checks and builds the ${template} template`, async () => {
      const appDir = appDirs.get(template) ?? '';
      await run(
        'npm',
        ['install', '--no-audit', '--no-fund', '--loglevel=error', exoTarball],
        appDir,
      );
      const installed = JSON.parse(
        await readFile(path.join(appDir, 'node_modules', '@fumaly', 'exo', 'package.json'), 'utf8'),
      ) as { version: string };
      expect(installed.version).toBe('0.3.0');

      const typecheck = await run('npx', ['tsc', '--noEmit'], appDir);
      expect(typecheck).toBe('');

      const routes = await run('npx', ['exo', 'routes'], appDir);
      expect(routes).toContain('/');

      const build = await run('npx', ['exo', 'build'], appDir);
      expect(build).not.toMatch(/Build failed/);
      expect(existsSync(path.join(appDir, 'dist', 'server', 'entry.js'))).toBe(true);
    }, 600_000);
  }
});

describe('generated applications serve and hydrate', () => {
  it('minimal: hydrates, updates a signal and navigates in the browser', async () => {
    const appDir = appDirs.get('minimal') ?? '';
    const port = PORTS.minimal;
    const server = spawn('npx', ['exo', 'start', '--port', String(port)], {
      cwd: appDir,
      env: { ...process.env, NO_COLOR: '1' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    try {
      await waitForServer(`http://localhost:${port}/`);
      const response = await fetch(`http://localhost:${port}/`);
      const html = await response.text();
      expect(html).toContain('Server rendered by default');
      expect(html).toContain('counter-value');
      const stateJson = /window\.__EXO_DATA__=(.*?);window\.__EXO_ROUTE__/s.exec(html)?.[1];
      expect(stateJson).toBeDefined();

      const harnessDir = path.join(appDir, '.exo-test');
      await mkdir(harnessDir, { recursive: true });
      const htmlPath = path.join(harnessDir, 'minimal.html');
      const dataPath = path.join(harnessDir, 'minimal.json');
      await writeFile(htmlPath, html);
      await writeFile(dataPath, stateJson ?? '{}');

      const entry = await entryChunkFor(appDir, 'exo-page-index');
      const { stdout } = await execFileAsync(
        process.execPath,
        [path.join(root, 'tests', 'integration', 'template-harness.mjs')],
        {
          cwd: appDir,
          env: {
            ...process.env,
            EXO_BASE: `http://localhost:${port}`,
            EXO_HTML: htmlPath,
            EXO_DATA: dataPath,
            EXO_ENTRY: entry,
            EXO_TEMPLATE: 'minimal',
          },
          maxBuffer: 16 * 1024 * 1024,
        },
      );
      const marker = /__EXO_TEMPLATE__(.*)/s.exec(stdout);
      expect(marker).not.toBeNull();
      const result = JSON.parse(marker?.[1]?.trim() ?? '{}') as {
        error?: string;
        hydrated: boolean;
        steps: Record<string, unknown>;
      };
      expect(result.error).toBeUndefined();
      expect(result.hydrated).toBe(true);
      expect(result.steps.counterBefore).toBe('0');
      expect(result.steps.counterAfter).toBe('2');
      expect(result.steps.aboutPath).toBe('/about');
      expect(result.steps.aboutHeading).toBe('Project layout');
      expect(result.steps.headerPreserved).toBe(true);
    } finally {
      await stopServer(server);
    }
  }, 300_000);

  it('dashboard: serves the nested layout routes', async () => {
    const appDir = appDirs.get('dashboard') ?? '';
    const port = PORTS.dashboard;
    const server = spawn('npx', ['exo', 'start', '--port', String(port)], {
      cwd: appDir,
      env: { ...process.env, NO_COLOR: '1' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    try {
      await waitForServer(`http://localhost:${port}/`);
      const overview = await fetch(`http://localhost:${port}/dashboard`);
      expect(overview.status).toBe(200);
      const html = await overview.text();
      expect(html).toContain('Active projects');
      expect(html).toContain('Billing rewrite');
      expect(html).toContain('side-link');

      const activity = await fetch(`http://localhost:${port}/dashboard/activity`);
      expect(activity.status).toBe(200);
      expect(await activity.text()).toContain('events in the last 12 hours');
    } finally {
      await stopServer(server);
    }
  }, 300_000);

  it('blog: renders a dynamic route and returns a real 404', async () => {
    const appDir = appDirs.get('blog') ?? '';
    const port = PORTS.blog;
    const server = spawn('npx', ['exo', 'start', '--port', String(port)], {
      cwd: appDir,
      env: { ...process.env, NO_COLOR: '1' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    try {
      await waitForServer(`http://localhost:${port}/`);
      const listing = await fetch(`http://localhost:${port}/`);
      expect(listing.status).toBe(200);
      expect(await listing.text()).toContain('Notes on building a web framework');

      const article = await fetch(`http://localhost:${port}/blog/rendering-model`);
      expect(article.status).toBe(200);
      const articleHtml = await article.text();
      expect(articleHtml).toContain('What “server first” actually buys you');
      expect(articleHtml).toContain('<title>What “server first” actually buys you');

      const missing = await fetch(`http://localhost:${port}/blog/does-not-exist`);
      expect(missing.status).toBe(404);
      expect(await missing.text()).toContain('That page does not exist.');
    } finally {
      await stopServer(server);
    }
  }, 300_000);

  it('forms: validates a route action and accepts a valid submission', async () => {
    const appDir = appDirs.get('forms') ?? '';
    const port = PORTS.forms;
    const server = spawn('npx', ['exo', 'start', '--port', String(port)], {
      cwd: appDir,
      env: { ...process.env, NO_COLOR: '1' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    try {
      await waitForServer(`http://localhost:${port}/`);
      const page = await fetch(`http://localhost:${port}/`);
      const html = await page.text();
      const csrf = csrfFrom(page);
      expect(csrf).not.toBe('');
      expect(html).toContain('name="message"');

      // No-JS submission path: the form posts to the route action.
      const invalid = await fetch(`http://localhost:${port}/`, {
        method: 'POST',
        headers: {
          'content-type': 'application/x-www-form-urlencoded',
          origin: `http://localhost:${port}`,
          cookie: `exo_csrf=${csrf}`,
          'x-exo-csrf': csrf,
        },
        body: 'name=Ada&email=nope&topic=Bug+report&message=short',
        redirect: 'manual',
      });
      expect(invalid.status).toBe(200);
      const invalidHtml = await invalid.text();
      expect(invalidHtml).toContain('Enter a valid email address');
      expect(invalidHtml).toContain('Add a little more detail');

      const valid = await fetch(`http://localhost:${port}/`, {
        method: 'POST',
        headers: {
          'content-type': 'application/x-www-form-urlencoded',
          origin: `http://localhost:${port}`,
          cookie: `exo_csrf=${csrf}`,
          'x-exo-csrf': csrf,
        },
        body:
          'name=Ada+Lovelace&email=ada%40example.com&topic=Bug+report&message=' +
          'Hydration%20harness%20checks%20this%20submission%20end%20to%20end.',
        redirect: 'manual',
      });
      expect(valid.status).toBe(200);
      expect(await valid.text()).toContain('Message received');
    } finally {
      await stopServer(server);
    }
  }, 300_000);
});
