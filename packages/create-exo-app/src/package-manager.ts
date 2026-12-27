/**
 * Package manager detection and dependency installation.
 *
 * Detection order (documented in the README):
 *   1. explicit `--package-manager`
 *   2. `npm_config_user_agent` (the package manager that ran the create command)
 *   3. a lockfile in the target directory
 *   4. the first package manager available on PATH
 *   5. npm
 *
 * Installation never falls back to another package manager after a partial
 * install: a failure is reported and the generated project is preserved.
 */
import { spawn, spawnSync } from 'node:child_process';
import { access } from 'node:fs/promises';
import path from 'node:path';
import type { PackageManagerName } from './args.js';

export interface PackageManagerInfo {
  name: PackageManagerName;
  /** Base command name (without platform suffix). */
  command: string;
  /** Arguments for `install`. */
  installArgs: string[];
  /** Arguments to run a package script. */
  runArgs: (script: string) => string[];
}

export const PACKAGE_MANAGER_COMMANDS: Record<PackageManagerName, PackageManagerInfo> = {
  npm: {
    name: 'npm',
    command: 'npm',
    installArgs: ['install'],
    runArgs: (script) => ['run', script],
  },
  pnpm: {
    name: 'pnpm',
    command: 'pnpm',
    installArgs: ['install'],
    runArgs: (script) => ['run', script],
  },
  yarn: {
    name: 'yarn',
    command: 'yarn',
    installArgs: ['install'],
    runArgs: (script) => ['run', script],
  },
  bun: {
    name: 'bun',
    command: 'bun',
    installArgs: ['install'],
    runArgs: (script) => ['run', script],
  },
};

/** Command name for the current platform. */
export function commandFor(name: PackageManagerName): string {
  const base = PACKAGE_MANAGER_COMMANDS[name].command;
  return process.platform === 'win32' ? `${base}.cmd` : base;
}

export interface DetectionOptions {
  /** Directory to inspect for lockfiles. */
  directory?: string;
  /** `process.env` by default; injectable for tests. */
  env?: NodeJS.ProcessEnv;
  /** Availability probe; injectable for tests. */
  isAvailable?: (name: PackageManagerName) => boolean | Promise<boolean>;
}

export type DetectionReason = 'explicit' | 'user-agent' | 'lockfile' | 'available' | 'fallback';

export interface DetectionResult {
  name: PackageManagerName;
  reason: DetectionReason;
}

const LOCKFILES: ReadonlyArray<[string, PackageManagerName]> = [
  ['pnpm-lock.yaml', 'pnpm'],
  ['yarn.lock', 'yarn'],
  ['bun.lockb', 'bun'],
  ['bun.lock', 'bun'],
  ['package-lock.json', 'npm'],
  ['npm-shrinkwrap.json', 'npm'],
];

/** Parse the `npm_config_user_agent` string, e.g. `pnpm/10.2.0 npm/? node/v22`. */
export function packageManagerFromUserAgent(
  env: NodeJS.ProcessEnv = process.env,
): PackageManagerName | null {
  const agent = env.npm_config_user_agent;
  if (agent === undefined || agent === '') {
    return null;
  }
  const name = agent.split('/')[0]?.trim().toLowerCase();
  if (name === 'npm' || name === 'pnpm' || name === 'yarn' || name === 'bun') {
    return name;
  }
  return null;
}

/** Detect the package manager from a lockfile in `directory`. */
export async function packageManagerFromLockfile(
  directory: string,
): Promise<PackageManagerName | null> {
  for (const [file, name] of LOCKFILES) {
    try {
      await access(path.join(directory, file));
      return name;
    } catch {
      // Not present; try the next lockfile.
    }
  }
  return null;
}

/** Resolve the package manager binary on PATH (`<pm> --version`). */
export function isPackageManagerAvailable(name: PackageManagerName): boolean {
  try {
    const result = spawnSync(commandFor(name), ['--version'], {
      stdio: 'ignore',
      shell: false,
    });
    return result.error === undefined && result.status === 0;
  } catch {
    return false;
  }
}

const FALLBACK_ORDER: PackageManagerName[] = ['pnpm', 'npm', 'yarn', 'bun'];

/** Detect the package manager using the documented precedence. */
export async function detectPackageManager(
  options: DetectionOptions = {},
): Promise<DetectionResult> {
  const isAvailable = options.isAvailable ?? isPackageManagerAvailable;

  const fromAgent = packageManagerFromUserAgent(options.env ?? process.env);
  if (fromAgent !== null && (await isAvailable(fromAgent))) {
    return { name: fromAgent, reason: 'user-agent' };
  }
  if (options.directory !== undefined) {
    const fromLockfile = await packageManagerFromLockfile(options.directory);
    if (fromLockfile !== null && (await isAvailable(fromLockfile))) {
      return { name: fromLockfile, reason: 'lockfile' };
    }
  }
  for (const name of FALLBACK_ORDER) {
    if (await isAvailable(name)) {
      return { name, reason: 'available' };
    }
  }
  return { name: 'npm', reason: 'fallback' };
}

export interface InstallOptions {
  directory: string;
  packageManager: PackageManagerName;
  /** Forward child output to the terminal. */
  stdio?: 'inherit' | 'ignore';
}

export interface InstallResult {
  ok: boolean;
  command: string;
  error?: string;
}

/** Run `<pm> install` in the generated project. */
export async function installDependencies(options: InstallOptions): Promise<InstallResult> {
  const info = PACKAGE_MANAGER_COMMANDS[options.packageManager];
  const command = commandFor(options.packageManager);
  const printable = `${info.command} ${info.installArgs.join(' ')}`;
  return new Promise<InstallResult>((resolve) => {
    let settled = false;
    const finish = (result: InstallResult): void => {
      if (!settled) {
        settled = true;
        resolve(result);
      }
    };
    const child = spawn(command, info.installArgs, {
      cwd: options.directory,
      stdio: options.stdio === 'ignore' ? 'ignore' : 'inherit',
      shell: false,
    });
    child.on('error', (error: NodeJS.ErrnoException) => {
      finish({
        ok: false,
        command: printable,
        error:
          error.code === 'ENOENT'
            ? `${options.packageManager} was not found on PATH. Install it, or re-run with --no-install and install manually.`
            : error.message,
      });
    });
    child.on('close', (code) => {
      if (code === 0) {
        finish({ ok: true, command: printable });
        return;
      }
      finish({
        ok: false,
        command: printable,
        error: `${printable} exited with code ${String(code)}.`,
      });
    });
  });
}

/** Install command for the chosen package manager. */
export function installCommand(name: PackageManagerName): string {
  const info = PACKAGE_MANAGER_COMMANDS[name];
  return `${info.command} ${info.installArgs.join(' ')}`;
}

/** Dev script command for the chosen package manager. */
export function devCommand(name: PackageManagerName): string {
  const info = PACKAGE_MANAGER_COMMANDS[name];
  return `${info.command} ${info.runArgs('dev').join(' ')}`;
}
