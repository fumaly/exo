import { mkdir, mkdtemp, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import { afterAll, describe, expect, it } from 'vitest';
import { runCli } from '../src/cli.js';
import type { ScaffoldResult } from '../src/scaffold.js';
import { EXO_VERSION } from '../src/version.js';

const tempDirs: string[] = [];
async function tempDir(): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), 'create-exo-app-cli-'));
  tempDirs.push(dir);
  return dir;
}

afterAll(async () => {
  for (const dir of tempDirs.splice(0)) {
    await rm(dir, { recursive: true, force: true });
  }
});

interface Captured {
  code: number;
  out: string;
  err: string;
}

async function run(argv: string[], cwd: string): Promise<Captured> {
  const stdout = new PassThrough();
  const stderr = new PassThrough();
  let out = '';
  let err = '';
  stdout.on('data', (chunk: Buffer) => {
    out += chunk.toString();
  });
  stderr.on('data', (chunk: Buffer) => {
    err += chunk.toString();
  });
  const code = await runCli(argv, { stdout, stderr, interactive: false, cwd });
  return { code, out, err };
}

/** Drive the interactive wizard, writing each answer once its prompt appears. */
async function runInteractive(
  argv: string[],
  cwd: string,
  steps: Array<{ prompt: string; answer: string }>,
  hooks: Parameters<typeof runCli>[1] = {},
): Promise<Captured & { options: Record<string, unknown> | null }> {
  const stdin = new PassThrough();
  const stdout = new PassThrough();
  const stderr = new PassThrough();
  let out = '';
  let err = '';
  stdout.on('data', (chunk: Buffer) => {
    out += chunk.toString();
  });
  stderr.on('data', (chunk: Buffer) => {
    err += chunk.toString();
  });

  let captured: Record<string, unknown> | null = null;
  const defaultScaffold = hooks.scaffold;
  const scaffold = async (options: Parameters<NonNullable<typeof defaultScaffold>>[0]) => {
    captured = options as unknown as Record<string, unknown>;
    if (defaultScaffold !== undefined) {
      return defaultScaffold(options);
    }
    return {
      directory: path.join(cwd, 'fake'),
      packageName: options.projectName,
      template: options.template ?? 'minimal',
      packageManager: options.packageManager ?? 'npm',
      installed: false,
      gitInitialized: false,
      warnings: [],
    } satisfies ScaffoldResult;
  };

  const done = runCli(argv, {
    stdin,
    stdout,
    stderr,
    interactive: true,
    cwd,
    hasGit: () => false,
    detectPackageManager: async () => ({ name: 'npm', reason: 'available' }),
    ...hooks,
    scaffold: scaffold as typeof hooks.scaffold,
  });

  const occurrences = new Map<string, number>();
  const waitForPrompt = async (prompt: string, expected: number): Promise<void> => {
    const deadline = Date.now() + 3000;
    while (out.split(prompt).length - 1 < expected) {
      if (Date.now() > deadline) {
        throw new Error(`Prompt "${prompt}" never appeared. Output so far:\n${out}`);
      }
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
  };

  for (const step of steps) {
    const expected = (occurrences.get(step.prompt) ?? 0) + 1;
    await waitForPrompt(step.prompt, expected);
    occurrences.set(step.prompt, expected);
    stdin.write(`${step.answer}\n`);
  }

  const code = await done;
  stdin.end();
  return { code, out, err, options: captured };
}

describe('runCli non-interactive', () => {
  it('prints help', async () => {
    const cwd = await tempDir();
    const { code, out } = await run(['--help'], cwd);
    expect(code).toBe(0);
    expect(out).toContain('create-exo-app [project-name] [options]');
    expect(out).toContain('--template <name>');
    expect(out).toContain('minimal, dashboard, blog, forms');
  });

  it('prints the version', async () => {
    const cwd = await tempDir();
    const { code, out } = await run(['--version'], cwd);
    expect(code).toBe(0);
    expect(out.trim()).toBe(`create-exo-app ${EXO_VERSION}`);
  });

  it('rejects unknown flags with exit code 2', async () => {
    const cwd = await tempDir();
    const { code, err } = await run(['my-app', '--nope'], cwd);
    expect(code).toBe(2);
    expect(err).toContain('Unknown option "--nope".');
    expect(err).toContain('--help');
  });

  it('requires a project name when not interactive', async () => {
    const cwd = await tempDir();
    const { code, err } = await run([], cwd);
    expect(code).toBe(1);
    expect(err).toContain('Missing project name');
  });

  it('generates a project with --yes', async () => {
    const cwd = await tempDir();
    const { code, out, err } = await run(
      ['demo-app', '--yes', '--no-install', '--no-git', '--template', 'minimal'],
      cwd,
    );
    expect(err).toBe('');
    expect(code).toBe(0);
    expect(out).toContain('exo application created successfully!');
    expect(out).toContain('cd demo-app');
    expect(out).toContain('npm install');
    expect(out).toContain('npm run dev');
    expect((await stat(path.join(cwd, 'demo-app', 'package.json'))).isFile()).toBe(true);
  });

  it('reports the selected package manager in the next steps', async () => {
    const cwd = await tempDir();
    const { code, out } = await run(
      ['pm-app', '--yes', '--no-install', '--no-git', '--package-manager', 'pnpm'],
      cwd,
    );
    expect(code).toBe(0);
    expect(out).toContain('pnpm install');
    expect(out).toContain('pnpm run dev');
  });

  it('refuses to overwrite existing files', async () => {
    const cwd = await tempDir();
    await mkdir(path.join(cwd, 'taken'));
    await writeFile(path.join(cwd, 'taken', 'keep.txt'), 'mine');
    const { code, err } = await run(['taken', '--yes', '--no-install', '--no-git'], cwd);
    expect(code).toBe(1);
    expect(err).toContain('not empty');
  });

  it('validates the template name before writing anything', async () => {
    const cwd = await tempDir();
    const { code, err } = await run(['bad-template', '--template', 'nope'], cwd);
    expect(code).toBe(2);
    expect(err).toContain('Unknown template');
    await expect(stat(path.join(cwd, 'bad-template'))).rejects.toThrow();
  });
});

describe('runCli interactive', () => {
  it('asks for name, directory, template and package manager', async () => {
    const cwd = await tempDir();
    const { code, out, options } = await runInteractive([], cwd, [
      { prompt: 'Project name', answer: 'My App' },
      { prompt: 'Directory', answer: 'apps/custom' },
      { prompt: 'Template', answer: '2' },
      { prompt: 'Package manager', answer: 'pnpm' },
    ]);

    expect(code).toBe(0);
    expect(out).toContain('exo application created successfully!');
    expect(options).not.toBeNull();
    expect(options).toMatchObject({
      projectName: 'My App',
      directory: 'apps/custom',
      template: 'dashboard',
      packageManager: 'pnpm',
      install: true,
    });
  });

  it('re-asks when the project name is invalid', async () => {
    const cwd = await tempDir();
    const { code, err, options } = await runInteractive([], cwd, [
      { prompt: 'Project name', answer: '../nope' },
      { prompt: 'Project name', answer: 'valid-app' },
      { prompt: 'Directory', answer: '' },
      { prompt: 'Template', answer: '' },
      { prompt: 'Package manager', answer: '' },
    ]);
    expect(code).toBe(0);
    expect(err).toContain('cannot contain');
    expect(options).toMatchObject({
      projectName: 'valid-app',
      directory: './valid-app',
      template: 'minimal',
      packageManager: 'npm',
    });
  });

  it('asks about git only when git is available', async () => {
    const cwd = await tempDir();
    const { code, options } = await runInteractive(
      ['git-app', '--no-install'],
      cwd,
      [
        { prompt: 'Directory', answer: '' },
        { prompt: 'Template', answer: '' },
        { prompt: 'Package manager', answer: '' },
        { prompt: 'Initialize a git repository?', answer: 'y' },
      ],
      { hasGit: () => true },
    );
    expect(code).toBe(0);
    expect(options).toMatchObject({ git: true });
  });

  it('skips the git question when git is missing', async () => {
    const cwd = await tempDir();
    const { code, out, options } = await runInteractive(
      ['nogit-app', '--no-install'],
      cwd,
      [
        { prompt: 'Directory', answer: '' },
        { prompt: 'Template', answer: '' },
        { prompt: 'Package manager', answer: '' },
      ],
      { hasGit: () => false },
    );
    expect(code).toBe(0);
    expect(out).not.toContain('Initialize a git repository?');
    expect(options).toMatchObject({ git: false });
  });

  it('accepts --yes and never prompts', async () => {
    const cwd = await tempDir();
    const stdin = new PassThrough();
    const stdout = new PassThrough();
    const stderr = new PassThrough();
    let out = '';
    stdout.on('data', (chunk: Buffer) => {
      out += chunk.toString();
    });
    const code = await runCli(['quiet-app', '--yes', '--no-install', '--no-git'], {
      stdin,
      stdout,
      stderr,
      interactive: true,
      cwd,
      hasGit: () => true,
    });
    expect(code).toBe(0);
    expect(out).not.toContain('Project name');
    expect((await stat(path.join(cwd, 'quiet-app', 'exo.config.ts'))).isFile()).toBe(true);
  });
});
