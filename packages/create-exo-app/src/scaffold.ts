/**
 * Project generation: the single implementation shared by the
 * `create-exo-app` CLI and `exo create`.
 *
 * It copies one of the shipped templates, fills placeholders, optionally
 * installs dependencies and optionally initializes git. Existing files are
 * never overwritten, and a failed generation cleans up after itself.
 */
import { spawn, spawnSync } from 'node:child_process';
import {
  access,
  copyFile,
  lstat,
  mkdir,
  readdir,
  readFile,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises';
import path from 'node:path';
import type { PackageManagerName, TemplateName } from './args.js';
import {
  normalizePackageName,
  toDisplayName,
  validateDirectoryArgument,
  validateProjectName,
} from './names.js';
import {
  type DetectionOptions,
  type DetectionResult,
  detectPackageManager,
  devCommand,
  type InstallOptions,
  type InstallResult,
  installCommand,
  installDependencies,
  isPackageManagerAvailable,
} from './package-manager.js';
import { resolveTemplatesDir, TEMPLATES, templatePath } from './templates.js';
import { EXO_VERSION } from './version.js';

export type ScaffoldErrorCode =
  | 'INVALID_NAME'
  | 'INVALID_DIRECTORY'
  | 'TARGET_EXISTS'
  | 'TARGET_NOT_WRITABLE'
  | 'TEMPLATE_MISSING'
  | 'WRITE_FAILED';

export class ScaffoldError extends Error {
  readonly code: ScaffoldErrorCode;

  constructor(code: ScaffoldErrorCode, message: string) {
    super(message);
    this.name = 'ScaffoldError';
    this.code = code;
  }
}

export type CommandRunner = (
  command: string,
  args: string[],
  options: { cwd: string },
) => Promise<{ ok: boolean; error?: string }>;

export interface ScaffoldDeps {
  /** Availability probe for the `git` binary. */
  hasGit?: () => boolean;
  /** Runner for `git init`. */
  runCommand?: CommandRunner;
  detectPackageManager?: (options: DetectionOptions) => Promise<DetectionResult>;
  install?: (options: InstallOptions) => Promise<InstallResult>;
}

export interface ScaffoldOptions {
  /** Raw project name as typed by the user (validated here). */
  projectName: string;
  /** Target directory; defaults to `./<normalized package name>`. */
  directory?: string;
  /** Base directory for a relative `directory` / the project name. */
  cwd?: string;
  template?: TemplateName;
  /** Defaults to the version this scaffolder was released with. */
  exoVersion?: string;
  /** Override the template directory (mainly for tests). */
  templatesDir?: string;
  install?: boolean;
  packageManager?: PackageManagerName;
  git?: boolean;
  logger?: (line: string) => void;
  deps?: ScaffoldDeps;
}

export interface ScaffoldResult {
  /** Absolute path of the generated project. */
  directory: string;
  packageName: string;
  template: TemplateName;
  packageManager: PackageManagerName;
  installed: boolean;
  installError?: string;
  gitInitialized: boolean;
  gitError?: string;
  warnings: string[];
}

const TEXT_EXTENSIONS = new Set([
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.mjs',
  '.json',
  '.css',
  '.md',
  '.html',
  '.txt',
  '.svg',
  '.gitignore',
  '.yml',
  '.yaml',
]);

const MAX_TEMPLATE_FILE_BYTES = 512 * 1024;

async function runGitInit(cwd: string): Promise<{ ok: boolean; error?: string }> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (result: { ok: boolean; error?: string }): void => {
      if (!settled) {
        settled = true;
        resolve(result);
      }
    };
    const child = spawn('git', ['init'], { cwd, stdio: 'ignore', shell: false });
    child.on('error', (error: NodeJS.ErrnoException) => {
      finish({
        ok: false,
        error:
          error.code === 'ENOENT'
            ? 'git was not found on PATH; the project was created without a repository.'
            : error.message,
      });
    });
    child.on('close', (code) => {
      finish(
        code === 0
          ? { ok: true }
          : { ok: false, error: `git init exited with code ${String(code)}.` },
      );
    });
  });
}

function hasGitOnPath(): boolean {
  try {
    const result = spawnSync('git', ['--version'], { stdio: 'ignore', shell: false });
    return result.error === undefined && result.status === 0;
  } catch {
    return false;
  }
}

/** Inspect the target and fail before anything is written. */
async function assertTargetUsable(target: string): Promise<'create' | 'reuse'> {
  let info: Awaited<ReturnType<typeof lstat>> | null = null;
  try {
    info = await lstat(target);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return 'create';
    }
    throw new ScaffoldError(
      'TARGET_NOT_WRITABLE',
      `Cannot inspect "${target}": ${(error as Error).message}`,
    );
  }
  if (info.isSymbolicLink()) {
    throw new ScaffoldError(
      'TARGET_EXISTS',
      `"${target}" is a symbolic link. Choose a real directory instead.`,
    );
  }
  if (!info.isDirectory()) {
    throw new ScaffoldError('TARGET_EXISTS', `"${target}" already exists and is not a directory.`);
  }
  const entries = await readdir(target);
  if (entries.length > 0) {
    const preview = entries.slice(0, 5).join(', ');
    const suffix = entries.length > 5 ? `, … (${entries.length} entries)` : '';
    throw new ScaffoldError(
      'TARGET_EXISTS',
      `"${target}" already exists and is not empty (${preview}${suffix}). ` +
        'Choose another directory, or remove the existing files first.',
    );
  }
  return 'reuse';
}

/** Recursively copy a template, refusing symlinks. */
async function copyTree(from: string, to: string): Promise<void> {
  const entries = await readdir(from, { withFileTypes: true });
  await mkdir(to, { recursive: true });
  for (const entry of entries) {
    const source = path.join(from, entry.name);
    // npm drops `.gitignore` from published tarballs, so templates ship it as
    // `_gitignore` and the generated project gets the real name.
    const name = entry.name === '_gitignore' ? '.gitignore' : entry.name;
    const destination = path.join(to, name);
    if (entry.isSymbolicLink()) {
      throw new ScaffoldError(
        'WRITE_FAILED',
        `Template contains a symbolic link (${source}); refusing to copy it.`,
      );
    }
    if (entry.isDirectory()) {
      await copyTree(source, destination);
      continue;
    }
    if (!entry.isFile()) {
      continue;
    }
    const info = await stat(source);
    if (info.size > MAX_TEMPLATE_FILE_BYTES) {
      throw new ScaffoldError(
        'WRITE_FAILED',
        `Template file ${source} is unexpectedly large (${info.size} bytes).`,
      );
    }
    await copyFile(source, destination);
  }
}

/** Replace `__EXO_*__` placeholders in text files. */
async function fillPlaceholders(root: string, values: Record<string, string>): Promise<void> {
  for (const entry of await readdir(root, { withFileTypes: true })) {
    const full = path.join(root, entry.name);
    if (entry.isDirectory()) {
      await fillPlaceholders(full, values);
      continue;
    }
    if (!entry.isFile()) {
      continue;
    }
    const extension = path.extname(entry.name);
    const isDotfile = entry.name.startsWith('.') && !entry.name.includes('.', 1);
    if (!TEXT_EXTENSIONS.has(extension) && !isDotfile) {
      continue;
    }
    let text: string;
    try {
      text = await readFile(full, 'utf8');
    } catch {
      continue;
    }
    if (text.includes('\u0000')) {
      continue;
    }
    let updated = text;
    for (const [key, value] of Object.entries(values)) {
      updated = updated.split(`__${key}__`).join(value);
    }
    if (updated !== text) {
      await writeFile(full, updated, 'utf8');
    }
  }
}

/** Generate a new exo project from a template. */
export async function scaffoldProject(options: ScaffoldOptions): Promise<ScaffoldResult> {
  const logger = options.logger ?? ((line: string) => console.log(line));
  const deps = options.deps ?? {};
  const cwd = path.resolve(options.cwd ?? process.cwd());
  const templateName = options.template ?? 'minimal';
  const template = TEMPLATES.find((entry) => entry.name === templateName);
  if (template === undefined) {
    throw new ScaffoldError(
      'TEMPLATE_MISSING',
      `Unknown template "${templateName}". Available templates: ${TEMPLATES.map((entry) => entry.name).join(', ')}.`,
    );
  }

  const nameCheck = validateProjectName(options.projectName);
  if (!nameCheck.ok) {
    throw new ScaffoldError('INVALID_NAME', nameCheck.error ?? 'Invalid project name.');
  }
  const packageName = normalizePackageName(options.projectName);

  if (options.directory !== undefined) {
    const directoryCheck = validateDirectoryArgument(options.directory);
    if (!directoryCheck.ok) {
      throw new ScaffoldError('INVALID_DIRECTORY', directoryCheck.error ?? 'Invalid directory.');
    }
  }
  const target = path.resolve(cwd, options.directory ?? packageName);
  if (target === path.parse(target).root) {
    throw new ScaffoldError(
      'INVALID_DIRECTORY',
      'Refusing to create a project in the filesystem root.',
    );
  }

  const templatesDir = await resolveTemplatesDir(options.templatesDir);
  const source = templatePath(templatesDir, templateName);
  try {
    await access(source);
  } catch {
    throw new ScaffoldError(
      'TEMPLATE_MISSING',
      `Template "${templateName}" is missing from ${templatesDir}. Reinstall create-exo-app.`,
    );
  }

  const mode = await assertTargetUsable(target);
  if (mode === 'create') {
    await mkdir(path.dirname(target), { recursive: true });
  }

  const exoVersion = options.exoVersion ?? EXO_VERSION;
  const packageManagerName =
    options.packageManager ??
    (
      await (deps.detectPackageManager ?? detectPackageManager)({
        directory: target,
      })
    ).name;

  const warnings: string[] = [];
  if (options.packageManager === undefined) {
    const available = isPackageManagerAvailable(packageManagerName);
    if (!available) {
      warnings.push(
        `${packageManagerName} was not found on PATH; generated the project anyway. ` +
          'Install it before running the install command.',
      );
    }
  }

  try {
    await copyTree(source, target);
    await fillPlaceholders(target, {
      EXO_APP_NAME: packageName,
      EXO_APP_TITLE: toDisplayName(packageName),
      EXO_VERSION: exoVersion,
      EXO_TEMPLATE: template.name,
      EXO_INSTALL_COMMAND: installCommand(packageManagerName),
      EXO_DEV_COMMAND: devCommand(packageManagerName),
    });

    // package.json must exist and be valid JSON after substitution.
    const pkgPath = path.join(target, 'package.json');
    try {
      JSON.parse(await readFile(pkgPath, 'utf8'));
    } catch {
      throw new ScaffoldError(
        'WRITE_FAILED',
        `The "${templateName}" template did not produce a valid package.json.`,
      );
    }
  } catch (error) {
    // Never leave a half-written project behind.
    await rm(target, { recursive: true, force: true }).catch(() => undefined);
    throw error instanceof ScaffoldError
      ? error
      : new ScaffoldError('WRITE_FAILED', `Could not write the project: ${String(error)}`);
  }

  logger(`created ${path.relative(cwd, target) || target} (${template.title} template)`);

  let installed = false;
  let installError: string | undefined;
  if (options.install === true) {
    const result = await (deps.install ?? installDependencies)({
      directory: target,
      packageManager: packageManagerName,
    });
    installed = result.ok;
    if (!result.ok) {
      installError = result.error ?? `${result.command} failed.`;
      warnings.push(
        `Dependency installation failed: ${installError} ` +
          `The project is intact; run "${installCommand(packageManagerName)}" in ${path.relative(cwd, target) || '.'} to retry.`,
      );
    }
  }

  let gitInitialized = false;
  let gitError: string | undefined;
  if (options.git === true) {
    const hasGit = deps.hasGit ?? hasGitOnPath;
    if (!hasGit()) {
      gitError = 'git was not found on PATH; the project was created without a repository.';
      warnings.push(gitError);
    } else {
      const result = await (deps.runCommand ?? runGitInit)('git', ['init'], { cwd: target });
      gitInitialized = result.ok;
      if (!result.ok) {
        gitError = result.error ?? 'git init failed.';
        warnings.push(`${gitError} The project is intact.`);
      }
    }
  }

  return {
    directory: target,
    packageName,
    template: template.name,
    packageManager: packageManagerName,
    installed,
    ...(installError !== undefined ? { installError } : {}),
    gitInitialized,
    ...(gitError !== undefined ? { gitError } : {}),
    warnings,
  };
}

/** Exposed for callers that need the same availability check. */
export { hasGitOnPath, isPackageManagerAvailable };
