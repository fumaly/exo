/**
 * Full-stack integration tests for the v0.2.0 feature set.
 *
 * The showcase fixture exercises nested layouts, route groups, dynamic and
 * catch-all routes, loaders, head metadata, error/loading boundaries,
 * middleware, cookies and signed sessions, API routes, page actions, server
 * actions, CSRF, request body limits and a root not-found component.
 *
 * The second part hydrates the real production client bundle into happy-dom,
 * then checks reactivity, client-side navigation and form submission.
 */
import { execFile, spawn } from 'node:child_process';
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  type BuildReport,
  buildProject,
  loadProjectConfig,
} from '../../packages/bundler/src/index';
import { decodePayloadJson } from '../../packages/shared/src/serialize';

const appDir = fileURLToPath(new URL('../fixtures/showcase', import.meta.url));
const port = 4510;
const base = `http://localhost:${port}`;

let report: BuildReport;
let server: ReturnType<typeof spawn>;
let serverLog = '';
let actions: ActionManifestEntry[] = [];
let csrf = '';

interface ActionManifestEntry {
  id: string;
  name: string;
  file: string;
}

async function waitForServer(): Promise<void> {
  for (let attempt = 0; attempt < 120; attempt++) {
    try {
      const response = await fetch(`${base}/`);
      if (response.status > 0) {
        return;
      }
    } catch {
      // retry
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Showcase server never started.\n${serverLog}`);
}

async function loadCsrf(): Promise<string> {
  const response = await fetch(`${base}/`);
  for (const cookie of response.headers.getSetCookie()) {
    const match = /(?:^|;\s*)jango_csrf=([^;]+)/.exec(cookie);
    if (match !== null) {
      return match[1]!;
    }
  }
  throw new Error('No CSRF cookie in the SSR response.');
}

beforeAll(async () => {
  const { config } = await loadProjectConfig(appDir, 'production', {});
  report = await buildProject(config);
  server = spawn(process.execPath, [path.join(report.serverDir, 'entry.js')], {
    cwd: appDir,
    env: { ...process.env, PORT: String(port), HOST: 'localhost' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  server.stdout?.on('data', (chunk: Buffer) => {
    serverLog += chunk.toString();
  });
  server.stderr?.on('data', (chunk: Buffer) => {
    serverLog += chunk.toString();
  });
  await waitForServer();
  const manifest = JSON.parse(
    await readFile(path.join(report.serverDir, 'manifest.json'), 'utf8'),
  ) as { actions: ActionManifestEntry[] };
  actions = manifest.actions;
  csrf = await loadCsrf();
}, 300_000);

afterAll(async () => {
  server?.kill('SIGTERM');
  await rm(path.join(appDir, 'dist'), { recursive: true, force: true });
});

function action(name: string): ActionManifestEntry {
  const found = actions.find((item) => item.name === name);
  if (found === undefined) {
    throw new Error(`Action ${name} was not discovered.`);
  }
  return found;
}

describe('server rendering', () => {
  it('renders the home page with loader data and metadata', async () => {
    const response = await fetch(`${base}/`);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/html');
    const html = await response.text();
    expect(html).toContain('<title>Home: Showcase</title>');
    expect(html).toContain('Hello from the loader');
    expect(html).toContain('<li>alpha</li>');
    expect(html).toContain('data-jango-head');
    expect(html).toContain('id="jango-app"');
    expect(html).toContain('/chunks/');
    expect(html).toContain('window.__JANGO_DATA__=');
    expect(html).toContain('data-jango-css');
  });

  it('applies route groups, nested layouts and layout loaders', async () => {
    const dashboard = await (await fetch(`${base}/dashboard`)).text();
    expect(dashboard).toContain('Signed in as Ada Lovelace');
    expect(dashboard).toContain('id="dashboard"');
    expect(dashboard).toMatch(/id="widgets"[^>]*>3</);

    const settings = await (await fetch(`${base}/dashboard/settings`)).text();
    expect(settings).toContain('Signed in as Ada Lovelace');
    expect(settings).toContain('id="settings"');

    const pricing = await (await fetch(`${base}/pricing`)).text();
    expect(pricing).toContain('id="marketing-banner"');
    expect(pricing).toContain('id="pricing"');
  });

  it('matches dynamic and optional catch-all routes', async () => {
    const post = await (await fetch(`${base}/blog/hello`)).text();
    expect(post).toContain('id="post-title">Hello jango<');
    expect(post).toContain('A framework that owns its runtime.');

    const docs = await (await fetch(`${base}/docs/a/b`)).text();
    expect(docs).toContain('id="doc-depth">2<');
    expect(docs).toContain('a &gt; b');

    const docsRoot = await (await fetch(`${base}/docs`)).text();
    expect(docsRoot).toContain('id="doc-depth">0<');
  });

  it('renders the root not-found component with status 404', async () => {
    const response = await fetch(`${base}/nope`);
    expect(response.status).toBe(404);
    const html = await response.text();
    expect(html).toContain('id="not-found"');
    expect(html).toContain('jango-app');
  });

  it('renders the nearest error boundary when a loader throws', async () => {
    const response = await fetch(`${base}/dashboard?fail=1`);
    expect(response.status).toBe(500);
    const html = await response.text();
    expect(html).toContain('id="dashboard-error"');
    expect(html).toContain('Dashboard loader exploded');
    expect(html).toContain('Signed in as');
  });

  it('runs middleware and allows it to short-circuit', async () => {
    const home = await fetch(`${base}/`);
    expect(home.headers.get('x-showcase')).toBe('middleware');
    expect(home.headers.get('x-request-path')).toBe('/');

    const blocked = await fetch(`${base}/blocked`);
    expect(blocked.status).toBe(403);
    expect(await blocked.text()).toContain('Blocked by middleware');
  });

  it('serves public files and blocks traversal', async () => {
    const file = await fetch(`${base}/hello.txt`);
    expect(file.status).toBe(200);
    expect(await file.text()).toContain('hello from the public directory');

    const traversal = await fetch(`${base}/..%2f..%2fpackage.json`);
    expect(traversal.status === 404 || traversal.status === 403).toBe(true);
    expect(await traversal.text()).not.toContain('"name": "jango-web"');
  });

  it('sets security headers and a nonce-based CSP', async () => {
    const response = await fetch(`${base}/`);
    const csp = response.headers.get('content-security-policy') ?? '';
    expect(csp).toContain("default-src 'self'");
    expect(csp).toMatch(/script-src 'self' 'nonce-[^']+'/);
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(response.headers.get('x-frame-options')).toBe('SAMEORIGIN');
    expect(response.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
    const html = await response.text();
    const nonce = /'nonce-([^']+)'/.exec(csp)?.[1];
    expect(html).toContain(`nonce="${nonce}"`);
  });

  it('renders action data after a progressive-enhancement form post', async () => {
    const response = await fetch(`${base}/`, {
      method: 'POST',
      body: new URLSearchParams({ message: 'native submit' }),
      headers: { 'content-type': 'application/x-www-form-urlencoded', origin: base },
    });
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain('Received: native submit');
    expect(html).toContain('id="form-message"');
  });

  it('returns field errors from a page action', async () => {
    const response = await fetch(`${base}/`, {
      method: 'POST',
      body: new URLSearchParams({ message: '' }),
      headers: { 'content-type': 'application/x-www-form-urlencoded', origin: base },
    });
    const html = await response.text();
    expect(html).toContain('id="form-error"');
    expect(html).toContain('Message is required.');
  });

  it('serves the data endpoint with encoded loader data', async () => {
    const response = await fetch(`${base}/_jango/data?path=%2Fblog%2Fhello`, {
      headers: { 'x-jango-data': '1' },
    });
    expect(response.status).toBe(200);
    const payload = decodePayloadJson(await response.text()) as {
      data: { page: { post: { title: string } } };
      params: Record<string, string>;
      status: number;
    };
    expect(payload.params.slug).toBe('hello');
    expect(payload.data.page.post.title).toBe('Hello jango');
    expect(payload.status).toBe(200);

    const missingHeader = await fetch(`${base}/_jango/data?path=%2F`);
    expect(missingHeader.status).toBe(400);
  });

  it('returns 404 data for unmatched client paths', async () => {
    const response = await fetch(`${base}/_jango/data?path=%2Fmissing`, {
      headers: { 'x-jango-data': '1' },
    });
    expect(response.status).toBe(200);
    const payload = decodePayloadJson(await response.text()) as { status: number };
    expect(payload.status).toBe(404);
  });
});

describe('api routes', () => {
  it('serves GET and POST handlers', async () => {
    const list = await fetch(`${base}/api/users`);
    expect(list.status).toBe(200);
    expect(await list.json()).toEqual({
      users: [
        { id: 1, name: 'ada' },
        { id: 2, name: 'grace' },
      ],
    });

    const created = await fetch(`${base}/api/users`, {
      method: 'POST',
      body: JSON.stringify({ name: 'linus' }),
      headers: { 'content-type': 'application/json', origin: base },
    });
    expect(created.status).toBe(201);
    const body = (await created.json()) as { user: { name: string }; created: number };
    expect(body.user.name).toBe('linus');
    expect(body.created).toBe(1);
    expect(
      created.headers.getSetCookie().some((cookie) => cookie.startsWith('showcase_session=')),
    ).toBe(true);
  });

  it('rejects invalid input and unsupported methods', async () => {
    const invalid = await fetch(`${base}/api/users`, {
      method: 'POST',
      body: JSON.stringify({ name: 'x' }),
      headers: { 'content-type': 'application/json', origin: base },
    });
    expect(invalid.status).toBe(422);

    const unsupported = await fetch(`${base}/api/users`, { method: 'DELETE' });
    expect(unsupported.status).toBe(405);
    expect(unsupported.headers.get('allow')).toContain('GET');
  });

  it('round-trips signed session cookies', async () => {
    const created = await fetch(`${base}/api/session`, {
      method: 'POST',
      body: JSON.stringify({ user: 'ada' }),
      headers: { 'content-type': 'application/json', origin: base },
    });
    const cookie = created.headers
      .getSetCookie()
      .find((value) => value.startsWith('showcase_session='));
    expect(cookie).toBeDefined();
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Lax');

    const read = await fetch(`${base}/api/session`, {
      headers: { cookie: cookie!.split(';')[0]! },
    });
    expect(await read.json()).toEqual({ user: 'ada', count: 1 });

    const destroyed = await fetch(`${base}/api/session`, {
      method: 'POST',
      body: JSON.stringify({}),
      headers: {
        'content-type': 'application/json',
        origin: base,
        cookie: cookie!.split(';')[0]!,
      },
    });
    expect(destroyed.headers.getSetCookie().some((value) => value.includes('Max-Age=0'))).toBe(
      true,
    );
  });

  it('does not leak internal error details in production', async () => {
    const response = await fetch(`${base}/api/boom`);
    expect(response.status).toBe(500);
    const text = await response.text();
    expect(text).toContain('Internal Server Error');
    expect(text).not.toContain('TOP_SECRET_SERVER_VALUE');
  });

  it('rejects oversized request bodies with 413', async () => {
    const response = await fetch(`${base}/api/echo`, {
      method: 'POST',
      body: 'x'.repeat(70 * 1024),
      headers: { 'content-type': 'application/json', origin: base },
    });
    expect(response.status).toBe(413);
    expect(await response.text()).toContain('Request body exceeds');
  });

  it('handles concurrent requests without interference', async () => {
    const paths = ['/', '/about', '/dashboard', '/blog/hello', '/docs/a/b', '/api/users'];
    const responses = await Promise.all(
      Array.from({ length: 30 }, (_, index) => fetch(`${base}${paths[index % paths.length]}`)),
    );
    expect(responses.every((response) => response.status === 200)).toBe(true);
    const bodies = await Promise.all(responses.slice(0, 6).map((response) => response.text()));
    expect(bodies[0]).toContain('Hello from the loader');
    expect(bodies[1]).toContain('About the showcase');
    expect(bodies[2]).toContain('Signed in as Ada Lovelace');
    expect(bodies[3]).toContain('Hello jango');
    expect(bodies[4]).toContain('id="docs"');
    expect(bodies[5]).toContain('grace');
  });
});

describe('server actions', () => {
  it('executes an action and returns its encoded result', async () => {
    const response = await fetch(`${base}/_jango/actions/${action('increment').id}`, {
      method: 'POST',
      body: JSON.stringify({ args: [4] }),
      headers: {
        'content-type': 'application/json',
        origin: base,
        cookie: `jango_csrf=${csrf}`,
        'x-jango-csrf': csrf,
      },
    });
    expect(response.status).toBe(200);
    const payload = decodePayloadJson(await response.text()) as {
      result: { value: number; token: string };
    };
    expect(payload.result.value).toBe(5);
    expect(payload.result.token).toBe('TOP_');
  });

  it('rejects actions without a CSRF token', async () => {
    const response = await fetch(`${base}/_jango/actions/${action('increment').id}`, {
      method: 'POST',
      body: JSON.stringify({ args: [1] }),
      headers: { 'content-type': 'application/json', origin: base },
    });
    expect(response.status).toBe(403);
    expect(await response.text()).toContain('CSRF');
  });

  it('rejects cross-origin action requests', async () => {
    const response = await fetch(`${base}/_jango/actions/${action('increment').id}`, {
      method: 'POST',
      body: JSON.stringify({ args: [1] }),
      headers: {
        'content-type': 'application/json',
        origin: 'http://evil.example',
        cookie: `jango_csrf=${csrf}`,
        'x-jango-csrf': csrf,
      },
    });
    expect(response.status).toBe(403);
    expect(await response.text()).toContain('Cross-origin');
  });

  it('supports FormData arguments to actions', async () => {
    const form = new FormData();
    form.set('name', 'linus');
    const response = await fetch(`${base}/_jango/actions/${action('createUser').id}`, {
      method: 'POST',
      body: form,
      headers: {
        origin: base,
        cookie: `jango_csrf=${csrf}`,
        'x-jango-csrf': csrf,
        'x-jango-action-kind': 'formdata',
      },
    });
    expect(response.status).toBe(200);
    const payload = decodePayloadJson(await response.text()) as {
      result: { name: string; ok: boolean };
    };
    expect(payload.result).toEqual({ name: 'linus', ok: true });
  });

  it('propagates action errors and redirects', async () => {
    const failure = await fetch(`${base}/_jango/actions/${action('fail').id}`, {
      method: 'POST',
      body: JSON.stringify({ args: [] }),
      headers: {
        'content-type': 'application/json',
        origin: base,
        cookie: `jango_csrf=${csrf}`,
        'x-jango-csrf': csrf,
      },
    });
    expect(failure.status).toBe(500);
    expect(await failure.text()).toContain('Internal Server Error');

    const redirecting = await fetch(`${base}/_jango/actions/${action('goHome').id}`, {
      method: 'POST',
      body: JSON.stringify({ args: [] }),
      headers: {
        'content-type': 'application/json',
        origin: base,
        cookie: `jango_csrf=${csrf}`,
        'x-jango-csrf': csrf,
      },
    });
    expect(redirecting.status).toBe(200);
    expect(await redirecting.text()).toContain('"redirect":"/"');
  });

  it('rejects unknown action ids and non-POST methods', async () => {
    const unknown = await fetch(`${base}/_jango/actions/doesnotexist`, {
      method: 'POST',
      body: '{}',
      headers: { 'content-type': 'application/json', origin: base },
    });
    expect(unknown.status).toBe(404);
    const wrongMethod = await fetch(`${base}/_jango/actions/${action('increment').id}`, {
      headers: { origin: base },
    });
    expect(wrongMethod.status).toBe(405);
  });

  it('never ships action implementations to the browser', async () => {
    const files = await readdir(path.join(report.clientDir, 'chunks'));
    let bundle = '';
    for (const file of files) {
      if (file.endsWith('.js')) {
        bundle += await readFile(path.join(report.clientDir, 'chunks', file), 'utf8');
      }
    }
    expect(bundle).not.toContain('TOP_SECRET_SERVER_VALUE');
    expect(bundle).not.toContain('createUser');
    expect(bundle).toContain('_jango/actions');
    expect(bundle).not.toContain('node:fs');
    expect(bundle).not.toContain('node:async_hooks');
  });
});

describe('client hydration', () => {
  it('hydrates, updates reactively, navigates and submits forms', async () => {
    const response = await fetch(`${base}/`);
    const html = await response.text();
    const stateJson = /window\.__JANGO_DATA__=(.*?);window\.__JANGO_ROUTE__/s.exec(html)?.[1];
    expect(stateJson).toBeDefined();

    const clientManifest = JSON.parse(
      await readFile(path.join(report.clientDir, 'manifest.json'), 'utf8'),
    ) as { pages: Record<string, { js: string }> };
    const entryUrl = clientManifest.pages['/']?.js;
    expect(entryUrl).toBeDefined();

    const tempDir = path.resolve(appDir, '.jango-test');
    await mkdir(tempDir, { recursive: true });
    const htmlPath = path.join(tempDir, 'hydrate.html');
    const statePath = path.join(tempDir, 'hydrate-state.json');
    await writeFile(htmlPath, html);
    await writeFile(statePath, stateJson!);

    const run = promisify(execFile);
    const { stdout } = await run(
      process.execPath,
      [path.resolve(appDir, '../../integration/hydrate-harness.mjs')],
      {
        cwd: appDir,
        env: {
          ...process.env,
          JANGO_BASE: base,
          JANGO_HTML: htmlPath,
          JANGO_STATE: statePath,
          JANGO_ENTRY: path.join(report.clientDir, entryUrl!),
          JANGO_CSRF: csrf,
        },
        maxBuffer: 10 * 1024 * 1024,
      },
    );
    const marker = /__JANGO_HYDRATION__(.*)/s.exec(stdout);
    expect(marker).not.toBeNull();
    const result = JSON.parse(marker![1]!.trim()) as {
      error: string | null;
      title: string | null;
      greeting: string | null;
      hydrated: boolean;
      countBefore: string | null;
      countAfter: string | null;
      doubledAfter: string | null;
      navigation: {
        path?: string;
        heading?: string | null;
        headerPreserved?: boolean;
      };
      form: { message?: string | null; error?: string | null };
      actionForm: { saved?: string | null; error?: string | null; button?: string | null };
      directAction: string | null;
      dashboard: { heading?: string | null; sidebar?: string | null; widgets?: string | null };
      errorBoundary: string | null;
    };
    expect(result.error).toBeNull();
    expect(result.hydrated).toBe(true);
    expect(result.title).toBe('Showcase home');
    expect(result.greeting).toBe('Hello from the loader');
    expect(result.countBefore).toBe('1');
    expect(result.countAfter).toBe('2');
    expect(result.doubledAfter).toBe('4');
    expect(result.navigation.path).toBe('/about');
    expect(result.navigation.heading).toBe('About the showcase');
    expect(result.navigation.headerPreserved).toBe(true);
    expect(result.form.message).toBe('Received: from the client');
    expect(result.actionForm.saved).toBe('hello action');
    expect(result.actionForm.error).toBe('');
    expect(result.actionForm.button).toBe('Save note');
    expect(result.directAction).toBe('3:TOP_');
    expect(result.dashboard.heading).toBe('Dashboard');
    expect(result.dashboard.sidebar).toContain('Ada Lovelace');
    expect(result.dashboard.widgets).toBe('3');
    expect(result.errorBoundary).not.toBeNull();
  });
});
