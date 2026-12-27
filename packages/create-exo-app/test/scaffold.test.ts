import { mkdir, mkdtemp, readdir, readFile, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { parseArgs, TEMPLATE_NAMES } from '../src/args.js';
import { normalizePackageName, toDisplayName, validateProjectName } from '../src/names.js';
import {
  detectPackageManager,
  devCommand,
  installCommand,
  packageManagerFromLockfile,
  packageManagerFromUserAgent,
} from '../src/package-manager.js';
import { scaffoldProject } from '../src/scaffold.js';
import { TEMPLATES } from '../src/templates.js';
import { EXO_VERSION } from '../src/version.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../../..');

const tempDirs: string[] = [];
async function tempDir(prefix = 'create-exo-app-'): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterAll(async () => {
  for (const dir of tempDirs.splice(0)) {
    await rm(dir, { recursive: true, force: true });
  }
});

describe('version alignment', () => {
  it('matches the framework version', async () => {
    const framework = JSON.parse(await readFile(path.join(repoRoot, 'package.json'), 'utf8')) as {
      version: string;
    };
    const scaffolder = JSON.parse(
      await readFile(path.join(repoRoot, 'packages/create-exo-app/package.json'), 'utf8'),
    ) as { version: string };
    expect(scaffolder.version).toBe(EXO_VERSION);
    expect(framework.version).toBe(EXO_VERSION);
  });

  it('ships one template per declared name', async () => {
    expect(TEMPLATES.map((entry) => entry.name)).toEqual([...TEMPLATE_NAMES]);
    for (const name of TEMPLATE_NAMES) {
      const dir = path.join(repoRoot, 'packages/create-exo-app/templates', name);
      const files = await readdir(dir);
      expect(files).toContain('package.json');
      expect(files).toContain('tsconfig.json');
      expect(files).toContain('exo.config.ts');
      expect(files).toContain('_gitignore');
      expect(files).toContain('README.md');
      expect(files).toContain('src');
    }
  });
});

describe('parseArgs', () => {
  it('parses a project name and defaults', () => {
    const result = parseArgs(['my-app']);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.options.projectName).toBe('my-app');
      expect(result.options.yes).toBe(false);
      expect(result.options.template).toBeUndefined();
      expect(result.options.install).toBeUndefined();
    }
  });

  it('parses every supported flag', () => {
    const result = parseArgs([
      'my-app',
      '--template',
      'dashboard',
      '--package-manager=pnpm',
      '--dir',
      'apps/web',
      '--yes',
      '--no-install',
      '--git',
    ]);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.options).toMatchObject({
        projectName: 'my-app',
        template: 'dashboard',
        packageManager: 'pnpm',
        directory: 'apps/web',
        yes: true,
        install: false,
        git: true,
      });
    }
  });

  it('supports short flags', () => {
    const result = parseArgs(['-y', '-t', 'blog']);
    expect(result.ok && result.options.yes).toBe(true);
    expect(result.ok && result.options.template).toBe('blog');
  });

  it('rejects unknown options', () => {
    const result = parseArgs(['my-app', '--fancy']);
    expect(result).toEqual({ ok: false, error: 'Unknown option "--fancy".' });
  });

  it('rejects unknown templates', () => {
    const result = parseArgs(['my-app', '--template', 'nope']);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain('Available templates: minimal, dashboard, blog, forms');
    }
  });

  it('rejects unknown package managers', () => {
    const result = parseArgs(['my-app', '--package-manager', 'cnpm']);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain('Unsupported package manager');
    }
  });

  it('rejects contradictory flags', () => {
    const result = parseArgs(['my-app', '--install', '--no-install']);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toMatch(/cannot be combined/);
    }
  });

  it('rejects a missing flag value', () => {
    const result = parseArgs(['my-app', '--template']);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain('requires a value');
    }
  });

  it('rejects duplicate flags and extra positionals', () => {
    expect(parseArgs(['a', '--yes', '--yes']).ok).toBe(false);
    expect(parseArgs(['a', 'b']).ok).toBe(false);
  });

  it('treats everything after -- as positionals', () => {
    const result = parseArgs(['--', '--not-a-flag']);
    expect(result.ok && result.options.projectName).toBe('--not-a-flag');
  });
});

describe('project names', () => {
  it('normalizes display names into package names', () => {
    expect(normalizePackageName('My App')).toBe('my-app');
    expect(normalizePackageName('  Report_2026  ')).toBe('report-2026');
    expect(normalizePackageName('a')).toBe('a');
    expect(normalizePackageName('***')).toBe('exo-app');
    expect(normalizePackageName('-lead')).toBe('lead');
    expect(normalizePackageName('@scope/pkg')).toBe('pkg');
  });

  it('builds display titles', () => {
    expect(toDisplayName('my-app')).toBe('My App');
    expect(toDisplayName('@scope/my-app')).toBe('My App');
  });

  it('validates names', () => {
    expect(validateProjectName('my-app').ok).toBe(true);
    expect(validateProjectName('My App').ok).toBe(true);
    expect(validateProjectName('good_name.v2').ok).toBe(true);
    expect(validateProjectName('').ok).toBe(false);
    expect(validateProjectName('  ').ok).toBe(false);
    expect(validateProjectName('.').ok).toBe(false);
    expect(validateProjectName('..').ok).toBe(false);
    expect(validateProjectName('../../etc/passwd').ok).toBe(false);
    expect(validateProjectName('a/b').ok).toBe(false);
    expect(validateProjectName('-y').ok).toBe(false);
    expect(validateProjectName('oops!').ok).toBe(false);
    expect(validateProjectName('@scope/pkg').ok).toBe(false);
    expect(validateProjectName('x'.repeat(215)).ok).toBe(false);
  });
});

describe('package manager detection', () => {
  it('reads npm_config_user_agent', () => {
    expect(
      packageManagerFromUserAgent({ npm_config_user_agent: 'pnpm/10.2.0 npm/? node/v22' }),
    ).toBe('pnpm');
    expect(packageManagerFromUserAgent({ npm_config_user_agent: 'yarn/4.1.0' })).toBe('yarn');
    expect(packageManagerFromUserAgent({ npm_config_user_agent: 'bun/1.1.0' })).toBe('bun');
    expect(packageManagerFromUserAgent({ npm_config_user_agent: 'npm/10.0.0' })).toBe('npm');
    expect(packageManagerFromUserAgent({ npm_config_user_agent: 'cargo/1' })).toBeNull();
    expect(packageManagerFromUserAgent({})).toBeNull();
  });

  it('detects lockfiles', async () => {
    const dir = await tempDir();
    expect(await packageManagerFromLockfile(dir)).toBeNull();
    await writeFile(path.join(dir, 'yarn.lock'), '');
    expect(await packageManagerFromLockfile(dir)).toBe('yarn');
    await writeFile(path.join(dir, 'pnpm-lock.yaml'), '');
    expect(await packageManagerFromLockfile(dir)).toBe('pnpm');
  });

  it('prefers the user agent over a lockfile', async () => {
    const dir = await tempDir();
    await writeFile(path.join(dir, 'package-lock.json'), '{}');
    const result = await detectPackageManager({
      directory: dir,
      env: { npm_config_user_agent: 'pnpm/10.2.0' },
      isAvailable: (name) => name === 'pnpm' || name === 'npm',
    });
    expect(result).toEqual({ name: 'pnpm', reason: 'user-agent' });
  });

  it('falls back to a lockfile without a user agent', async () => {
    const dir = await tempDir();
    await writeFile(path.join(dir, 'yarn.lock'), '');
    const result = await detectPackageManager({
      directory: dir,
      env: {},
      isAvailable: () => true,
    });
    expect(result).toEqual({ name: 'yarn', reason: 'lockfile' });
  });

  it('uses the first available manager, then npm', async () => {
    expect(await detectPackageManager({ env: {}, isAvailable: (name) => name === 'bun' })).toEqual({
      name: 'bun',
      reason: 'available',
    });
    expect(await detectPackageManager({ env: {}, isAvailable: () => false })).toEqual({
      name: 'npm',
      reason: 'fallback',
    });
  });

  it('renders install and dev commands', () => {
    expect(installCommand('npm')).toBe('npm install');
    expect(devCommand('pnpm')).toBe('pnpm run dev');
    expect(devCommand('yarn')).toBe('yarn run dev');
    expect(devCommand('bun')).toBe('bun run dev');
  });
});

describe('scaffoldProject', () => {
  for (const template of TEMPLATE_NAMES) {
    it(`generates the ${template} template`, async () => {
      const cwd = await tempDir();
      const result = await scaffoldProject({
        projectName: 'My Fancy App',
        cwd,
        template,
        packageManager: 'npm',
        install: false,
        logger: () => undefined,
      });

      expect(result.directory).toBe(path.join(cwd, 'my-fancy-app'));
      expect(result.packageName).toBe('my-fancy-app');
      expect(result.template).toBe(template);
      expect(result.installed).toBe(false);
      expect(result.gitInitialized).toBe(false);

      const pkg = JSON.parse(
        await readFile(path.join(result.directory, 'package.json'), 'utf8'),
      ) as { name: string; dependencies: Record<string, string>; scripts: Record<string, string> };
      expect(pkg.name).toBe('my-fancy-app');
      expect(pkg.dependencies['@fumaly/exo']).toBe(`^${EXO_VERSION}`);
      expect(pkg.scripts.dev).toBe('exo dev');
      expect(pkg.scripts.build).toBe('exo build');

      const config = await readFile(path.join(result.directory, 'exo.config.ts'), 'utf8');
      expect(config).toContain("'My Fancy App'");

      const readme = await readFile(path.join(result.directory, 'README.md'), 'utf8');
      expect(readme).not.toContain('__EXO_');
      expect(readme).toContain('npm install');

      const app = await readFile(path.join(result.directory, 'src/app.tsx'), 'utf8');
      expect(app).not.toContain('__EXO_');

      const gitignore = await readFile(path.join(result.directory, '.gitignore'), 'utf8');
      expect(gitignore).toContain('node_modules/');

      expect((await stat(path.join(result.directory, 'src/pages'))).isDirectory()).toBe(true);
    });
  }

  it('writes a typecheck-ready tsconfig with the exo JSX runtime', async () => {
    const cwd = await tempDir();
    const result = await scaffoldProject({
      projectName: 'tscheck',
      cwd,
      packageManager: 'npm',
      install: false,
      logger: () => undefined,
    });
    const tsconfig = JSON.parse(
      await readFile(path.join(result.directory, 'tsconfig.json'), 'utf8'),
    ) as { compilerOptions: Record<string, string> };
    expect(tsconfig.compilerOptions.jsx).toBe('react-jsx');
    expect(tsconfig.compilerOptions.jsxImportSource).toBe('@fumaly/exo');
  });

  it('reuses an existing empty directory', async () => {
    const cwd = await tempDir();
    await mkdir(path.join(cwd, 'empty-app'));
    const result = await scaffoldProject({
      projectName: 'empty-app',
      cwd,
      packageManager: 'npm',
      install: false,
      logger: () => undefined,
    });
    expect((await stat(path.join(result.directory, 'package.json'))).isFile()).toBe(true);
  });

  it('refuses to write into a non-empty directory', async () => {
    const cwd = await tempDir();
    await mkdir(path.join(cwd, 'taken'));
    await writeFile(path.join(cwd, 'taken', 'notes.txt'), 'mine');
    await expect(
      scaffoldProject({
        projectName: 'taken',
        cwd,
        packageManager: 'npm',
        install: false,
        logger: () => undefined,
      }),
    ).rejects.toMatchObject({ code: 'TARGET_EXISTS' });
    // The user file must still be there.
    expect(await readFile(path.join(cwd, 'taken', 'notes.txt'), 'utf8')).toBe('mine');
  });

  it('refuses a symlinked target', async () => {
    const cwd = await tempDir();
    const real = await tempDir();
    await symlink(real, path.join(cwd, 'linked'));
    await expect(
      scaffoldProject({
        projectName: 'linked',
        cwd,
        packageManager: 'npm',
        install: false,
        logger: () => undefined,
      }),
    ).rejects.toMatchObject({ code: 'TARGET_EXISTS' });
  });

  it('rejects invalid names and unknown templates', async () => {
    const cwd = await tempDir();
    await expect(
      scaffoldProject({
        projectName: '../escape',
        cwd,
        packageManager: 'npm',
        install: false,
        logger: () => undefined,
      }),
    ).rejects.toMatchObject({ code: 'INVALID_NAME' });
    await expect(
      scaffoldProject({
        projectName: 'ok',
        cwd,
        // biome-ignore lint/suspicious/noExplicitAny: testing an invalid template
        template: 'nope' as any,
        packageManager: 'npm',
        install: false,
        logger: () => undefined,
      }),
    ).rejects.toMatchObject({ code: 'TEMPLATE_MISSING' });
  });

  it('cleans up when copying fails', async () => {
    const cwd = await tempDir();
    const templatesDir = await tempDir('exo-templates-');
    const templateRoot = path.join(templatesDir, 'minimal');
    await mkdir(templateRoot, { recursive: true });
    await writeFile(path.join(templateRoot, 'package.json'), '{"name":"broken"}');
    await symlink('/etc/passwd', path.join(templateRoot, 'leak.txt'));

    await expect(
      scaffoldProject({
        projectName: 'broken-app',
        cwd,
        templatesDir,
        packageManager: 'npm',
        install: false,
        logger: () => undefined,
      }),
    ).rejects.toMatchObject({ code: 'WRITE_FAILED' });
    await expect(stat(path.join(cwd, 'broken-app'))).rejects.toThrow();
  });

  it('reports install failures without destroying the project', async () => {
    const cwd = await tempDir();
    const result = await scaffoldProject({
      projectName: 'install-fail',
      cwd,
      packageManager: 'npm',
      install: true,
      logger: () => undefined,
      deps: {
        install: async () => ({
          ok: false,
          command: 'npm install',
          error: 'npm install exited with code 1.',
        }),
      },
    });
    expect(result.installed).toBe(false);
    expect(result.installError).toBe('npm install exited with code 1.');
    expect(result.warnings.join('\n')).toContain('npm install');
    expect((await stat(path.join(result.directory, 'package.json'))).isFile()).toBe(true);
  });

  it('records git initialization success and failure', async () => {
    const cwd = await tempDir();
    const ok = await scaffoldProject({
      projectName: 'git-ok',
      cwd,
      packageManager: 'npm',
      install: false,
      git: true,
      logger: () => undefined,
      deps: { hasGit: () => true, runCommand: async () => ({ ok: true }) },
    });
    expect(ok.gitInitialized).toBe(true);

    const failed = await scaffoldProject({
      projectName: 'git-fail',
      cwd,
      packageManager: 'npm',
      install: false,
      git: true,
      logger: () => undefined,
      deps: {
        hasGit: () => true,
        runCommand: async () => ({ ok: false, error: 'git init exited with code 1.' }),
      },
    });
    expect(failed.gitInitialized).toBe(false);
    expect(failed.gitError).toBe('git init exited with code 1.');
    expect((await stat(path.join(failed.directory, 'package.json'))).isFile()).toBe(true);

    const missing = await scaffoldProject({
      projectName: 'git-missing',
      cwd,
      packageManager: 'npm',
      install: false,
      git: true,
      logger: () => undefined,
      deps: { hasGit: () => false },
    });
    expect(missing.gitInitialized).toBe(false);
    expect(missing.gitError).toContain('git was not found');
  });

  it('honours --dir for the target location', async () => {
    const cwd = await tempDir();
    const result = await scaffoldProject({
      projectName: 'nested-app',
      directory: 'apps/nested-app',
      cwd,
      packageManager: 'npm',
      install: false,
      logger: () => undefined,
    });
    expect(result.directory).toBe(path.join(cwd, 'apps/nested-app'));
  });
});
