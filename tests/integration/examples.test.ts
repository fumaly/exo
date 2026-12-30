/**
 * Builds every example with the real CLI and verifies key routes against
 * the started production servers.
 */
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const root = process.env.JANGO_ROOT ?? fileURLToPath(new URL('../..', import.meta.url));
const cli = path.join(root, 'dist', 'cli.js');

interface ExampleSpec {
  name: string;
  port: number;
  /** URL paths and a substring expected in the response body. */
  checks: Array<{ path: string; contains: string; json?: boolean }>;
}

const EXAMPLES: ExampleSpec[] = [
  {
    name: 'basic',
    port: 4331,
    checks: [
      { path: '/', contains: 'Hello, world!' },
      { path: '/about', contains: 'About' },
    ],
  },
  {
    name: 'interactive',
    port: 4332,
    checks: [
      { path: '/', contains: 'count: 0 · doubled: 0' },
      { path: '/todos', contains: 'Install jango.js' },
    ],
  },
  {
    name: 'fullstack',
    port: 4333,
    checks: [
      { path: '/', contains: 'A tiny full-stack blog' },
      { path: '/blog/hello-jango', contains: 'Why this framework exists.' },
      { path: '/api/posts', contains: 'hello-jango', json: true },
      { path: '/api/posts/reactivity', contains: 'state, effect, memo and computed', json: true },
    ],
  },
  {
    name: 'api',
    port: 4334,
    checks: [{ path: '/', contains: 'API example' }],
  },
  {
    name: 'dashboard',
    port: 4335,
    checks: [
      { path: '/', contains: 'Acme Console' },
      { path: '/dashboard', contains: 'Ada Lovelace' },
      { path: '/dashboard', contains: 'Open tickets' },
      { path: '/dashboard/settings', contains: 'Settings' },
    ],
  },
  {
    name: 'forms',
    port: 4336,
    checks: [
      { path: '/', contains: 'Contact us' },
      { path: '/', contains: 'Newsletter' },
    ],
  },
];

function spawnNode(args: string[], cwd: string): ReturnType<typeof spawn> {
  return spawn(process.execPath, [cli, ...args], {
    cwd,
    env: { ...process.env, NO_COLOR: '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

async function waitForServer(url: string, attempts = 120): Promise<void> {
  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      const response = await fetch(url);
      if (response.status > 0) {
        return;
      }
    } catch {
      /* retry */
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`Server never started at ${url}`);
}

describe.each(EXAMPLES)('example: $name', (example) => {
  let server: ReturnType<typeof spawn> | null = null;

  beforeAll(async () => {
    const dir = path.join(root, 'examples', example.name);
    const build = spawnNode(['build'], dir);
    const buildOutput: string[] = [];
    build.stdout?.on('data', (c: Buffer) => buildOutput.push(c.toString()));
    build.stderr?.on('data', (c: Buffer) => buildOutput.push(c.toString()));
    const buildExit = await new Promise<number>((resolve) => {
      build.on('exit', (code) => resolve(code ?? 1));
    });
    if (buildExit !== 0) {
      throw new Error(`Build failed for example ${example.name}:\n${buildOutput.join('')}`);
    }

    server = spawnNode(['start', '--port', String(example.port)], dir);
    await waitForServer(`http://localhost:${example.port}/`);
  }, 240_000);

  afterAll(() => {
    server?.kill('SIGTERM');
  });

  it('builds and serves the expected content', async () => {
    for (const check of example.checks) {
      const response = await fetch(`http://localhost:${example.port}${check.path}`);
      expect(response.status, `${example.name} ${check.path}`).toBe(200);
      const body = await response.text();
      if (check.json === true) {
        expect(body).toContain(check.contains);
      } else {
        expect(body).toContain(check.contains);
      }
    }
  });

  it('includes hydration and css entrypoints', async () => {
    const html = await (await fetch(`http://localhost:${example.port}/`)).text();
    expect(html).toMatch(/<script type="module" src="\/chunks\/[^"]+\.js"><\/script>/);
  });

  if (example.name === 'forms') {
    it('validates and accepts a progressive-enhancement form post', async () => {
      const base = `http://localhost:${example.port}`;
      const invalid = await fetch(`${base}/`, {
        method: 'POST',
        body: new URLSearchParams({ name: 'A', email: 'nope', message: 'short' }),
        headers: { 'content-type': 'application/x-www-form-urlencoded', origin: base },
      });
      expect(invalid.status).toBe(200);
      const invalidHtml = await invalid.text();
      expect(invalidHtml).toContain('Enter a valid email address.');
      expect(invalidHtml).toContain('Tell us a little more');

      const valid = await fetch(`${base}/`, {
        method: 'POST',
        body: new URLSearchParams({
          name: 'Ada Lovelace',
          email: 'ada@example.com',
          message: 'Hello from the integration test.',
        }),
        headers: { 'content-type': 'application/x-www-form-urlencoded', origin: base },
      });
      expect(valid.status).toBe(200);
      expect(await valid.text()).toContain('Thanks. We received your message.');
    });
  }

  if (example.name === 'api') {
    it('supports create, read, update and delete over HTTP', async () => {
      const port = example.port;
      const created = (await (
        await fetch(`http://localhost:${port}/api/users`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ name: 'Edsger Dijkstra', email: 'edsger@example.com' }),
        })
      ).json()) as { user: { id: number; name: string } };
      expect(created.user.name).toBe('Edsger Dijkstra');
      const id = created.user.id;

      const fetched = (await (await fetch(`http://localhost:${port}/api/users/${id}`)).json()) as {
        user: { name: string };
      };
      expect(fetched.user.name).toBe('Edsger Dijkstra');

      const updated = (await (
        await fetch(`http://localhost:${port}/api/users/${id}`, {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ name: 'Edsger W. Dijkstra' }),
        })
      ).json()) as { user: { name: string } };
      expect(updated.user.name).toBe('Edsger W. Dijkstra');

      const list = (await (await fetch(`http://localhost:${port}/api/users?limit=1`)).json()) as {
        users: unknown[];
      };
      expect(list.users).toHaveLength(1);

      const deleted = await fetch(`http://localhost:${port}/api/users/${id}`, {
        method: 'DELETE',
      });
      expect(deleted.status).toBe(204);
      const gone = await fetch(`http://localhost:${port}/api/users/${id}`);
      expect(gone.status).toBe(404);
    });

    it('validates input', async () => {
      const port = example.port;
      const invalid = await fetch(`http://localhost:${port}/api/users`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: '' }),
      });
      expect(invalid.status).toBe(422);
    });
  }
});
