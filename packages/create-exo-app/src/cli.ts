/** `create-exo-app` command-line entry: prompts, generation and next steps. */
import path from 'node:path';
import type { Readable, Writable } from 'node:stream';
import {
  type CliOptions,
  HELP_TEXT,
  PACKAGE_MANAGERS,
  type PackageManagerName,
  parseArgs,
  type TemplateName,
} from './args.js';
import { normalizePackageName, validateProjectName } from './names.js';
import { detectPackageManager, devCommand, installCommand } from './package-manager.js';
import { PromptCancelledError, Prompter } from './prompt.js';
import { hasGitOnPath, ScaffoldError, scaffoldProject } from './scaffold.js';
import { TEMPLATES, templateNames } from './templates.js';
import { EXO_VERSION } from './version.js';

export interface CliStreams {
  stdin: Readable;
  stdout: Writable;
  stderr: Writable;
}

export interface CliRunOptions extends Partial<CliStreams> {
  /** Override interactivity detection (tests). */
  interactive?: boolean;
  cwd?: string;
  /** Override `scaffoldProject` (tests). */
  scaffold?: typeof scaffoldProject;
  /** Override package manager detection (tests). */
  detectPackageManager?: typeof detectPackageManager;
  /** Override git availability detection (tests). */
  hasGit?: () => boolean;
}

const colorEnabled = (stream: Writable): boolean =>
  process.env.NO_COLOR === undefined && (stream as { isTTY?: boolean }).isTTY === true;

function paint(stream: Writable, code: number, text: string): string {
  return colorEnabled(stream) ? `\u001b[${code}m${text}\u001b[0m` : text;
}

/** Run the CLI. Returns the process exit code. */
export async function runCli(
  argv: readonly string[],
  options: CliRunOptions = {},
): Promise<number> {
  const stdin = options.stdin ?? process.stdin;
  const stdout = options.stdout ?? process.stdout;
  const stderr = options.stderr ?? process.stderr;
  const interactive =
    options.interactive ??
    ((stdin as { isTTY?: boolean }).isTTY === true &&
      (stdout as { isTTY?: boolean }).isTTY === true);

  const parsed = parseArgs(argv);
  if (!parsed.ok) {
    stderr.write(`${paint(stderr, 31, 'error')} ${parsed.error}\n`);
    stderr.write('Run "create-exo-app --help" for usage.\n');
    return 2;
  }
  const args = parsed.options;

  if (args.help) {
    stdout.write(HELP_TEXT);
    return 0;
  }
  if (args.version) {
    stdout.write(`create-exo-app ${EXO_VERSION}\n`);
    return 0;
  }

  const usePrompts = interactive && !args.yes;
  let prompter: Prompter | null = null;
  const closePrompter = (): void => {
    prompter?.close();
    prompter = null;
  };

  try {
    if (usePrompts) {
      prompter = new Prompter({ input: stdin, output: stdout, errorOutput: stderr });
    }

    const cwd = path.resolve(options.cwd ?? process.cwd());
    const resolved = await resolveOptions(args, {
      prompter,
      cwd,
      detectPackageManager: options.detectPackageManager ?? detectPackageManager,
      hasGit: options.hasGit ?? hasGitOnPath,
      stdout,
    });
    closePrompter();

    const scaffold = options.scaffold ?? scaffoldProject;
    const result = await scaffold({
      projectName: resolved.projectName,
      ...(resolved.directory !== undefined ? { directory: resolved.directory } : {}),
      cwd,
      template: resolved.template,
      ...(resolved.packageManager !== undefined ? { packageManager: resolved.packageManager } : {}),
      install: resolved.install,
      ...(resolved.git !== undefined ? { git: resolved.git } : {}),
      logger: (line) => stdout.write(`${paint(stdout, 32, '✔')} ${line}\n`),
    });

    printSuccess(stdout, stderr, result);
    return result.installError === undefined ? 0 : 1;
  } catch (error) {
    closePrompter();
    if (error instanceof PromptCancelledError) {
      stderr.write('\nCancelled. No project was created.\n');
      return 130;
    }
    if (error instanceof ScaffoldError) {
      stderr.write(`${paint(stderr, 31, 'error')} ${error.message}\n`);
      return 1;
    }
    stderr.write(
      `${paint(stderr, 31, 'error')} ${error instanceof Error ? error.message : String(error)}\n`,
    );
    if (process.env.EXO_DEBUG === '1' && error instanceof Error) {
      stderr.write(`${error.stack ?? ''}\n`);
    }
    return 1;
  }
}

interface ResolvedOptions {
  projectName: string;
  directory?: string;
  template: TemplateName;
  packageManager?: PackageManagerName;
  install: boolean;
  git?: boolean;
}

interface ResolveContext {
  prompter: Prompter | null;
  cwd: string;
  detectPackageManager: typeof detectPackageManager;
  hasGit: () => boolean;
  stdout: Writable;
}

async function resolveOptions(args: CliOptions, context: ResolveContext): Promise<ResolvedOptions> {
  const { prompter } = context;

  let projectName = args.projectName;
  if (projectName === undefined) {
    if (prompter === null) {
      throw new ScaffoldError(
        'INVALID_NAME',
        'Missing project name.\nUsage: create-exo-app <project-name> [--template minimal]\n' +
          'Or run "create-exo-app --help" for all options.',
      );
    }
    projectName = await prompter.ask('Project name', {
      validate: (value) => validateProjectName(value).error ?? null,
    });
  }

  const packageName = normalizePackageName(projectName);
  let directory = args.directory;
  if (prompter !== null && directory === undefined) {
    directory = await prompter.ask('Directory', { defaultValue: `./${packageName}` });
  }

  let template = args.template;
  if (prompter !== null && template === undefined) {
    const available = templateNames();
    const defaultIndex = Math.max(0, available.indexOf('minimal'));
    template = await prompter.choose(
      'Template',
      TEMPLATES.map((entry) => ({
        value: entry.name,
        label: entry.title,
        hint: entry.description,
      })),
      defaultIndex,
    );
  }
  template ??= 'minimal';

  let packageManager = args.packageManager;
  if (prompter !== null && packageManager === undefined) {
    const detected = await context.detectPackageManager({ directory: context.cwd });
    const defaultIndex = Math.max(0, PACKAGE_MANAGERS.indexOf(detected.name));
    const choices = PACKAGE_MANAGERS.map((name) => ({
      value: name,
      label: name,
      ...(name === detected.name ? { hint: 'detected' } : {}),
    }));
    packageManager = await prompter.choose('Package manager', choices, defaultIndex);
  }

  let git = args.git;
  if (prompter !== null && git === undefined) {
    git = context.hasGit() ? await prompter.confirm('Initialize a git repository?', true) : false;
  }

  return {
    projectName,
    ...(directory !== undefined ? { directory } : {}),
    template,
    ...(packageManager !== undefined ? { packageManager } : {}),
    install: args.install ?? true,
    ...(git !== undefined ? { git } : {}),
  };
}

function printSuccess(
  stdout: Writable,
  stderr: Writable,
  result: Awaited<ReturnType<typeof scaffoldProject>>,
): void {
  const relative = path.basename(result.directory) || result.directory;
  stdout.write('\n');
  stdout.write(`${paint(stdout, 32, 'exo application created successfully!')}\n\n`);
  for (const warning of result.warnings) {
    stderr.write(`${paint(stderr, 33, 'warning')} ${warning}\n`);
  }
  if (result.warnings.length > 0) {
    stdout.write('\n');
  }

  stdout.write('Next steps:\n\n');
  stdout.write(`  cd ${relative}\n`);
  if (!result.installed) {
    stdout.write(`  ${installCommand(result.packageManager)}\n`);
  }
  stdout.write(`  ${devCommand(result.packageManager)}\n\n`);
  stdout.write('Happy building with exo!\n');
}
