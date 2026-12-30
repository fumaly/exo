/** Programmatic API for create-jango-app. */
import { runCli } from './cli.js';
import { type ScaffoldResult, scaffoldProject } from './scaffold.js';
import { TEMPLATES } from './templates.js';
import { VERSION } from './version.js';

export type { CliOptions, PackageManagerName, TemplateName } from './args.js';
export {
  HELP_TEXT as CREATE_HELP_TEXT,
  PACKAGE_MANAGERS,
  parseArgs,
  TEMPLATE_NAMES,
} from './args.js';
export type { CliRunOptions } from './cli.js';
export { runCli } from './cli.js';
export type {
  CommandRunner,
  ScaffoldDeps,
  ScaffoldErrorCode,
  ScaffoldOptions,
  ScaffoldResult,
} from './scaffold.js';
export { hasGitOnPath, ScaffoldError, scaffoldProject } from './scaffold.js';
export { findTemplate, TEMPLATES, templateNames } from './templates.js';
export { HOMEPAGE, VERSION } from './version.js';

export interface CreateOptions {
  install: boolean;
  template?: string;
  directory?: string;
}

/**
 * Create a project in `<cwd>/<name>` (or `options.directory`) and return the
 * generated project details.
 */
export async function createProject(name: string, options: CreateOptions): Promise<ScaffoldResult> {
  const template = options.template ?? 'minimal';
  if (!TEMPLATES.some((entry) => entry.name === template)) {
    throw new Error(
      `Unknown template "${template}". Available templates: ${TEMPLATES.map((entry) => entry.name).join(', ')}.`,
    );
  }

  return scaffoldProject({
    projectName: name,
    logger: () => undefined,
    ...(options.directory !== undefined ? { directory: options.directory } : {}),
    template: template as (typeof TEMPLATES)[number]['name'],
    jangoVersion: VERSION,
    install: options.install,
  });
}

/** Run the `create-jango-app` command with the given arguments. */
export function runCreateCommand(argv: readonly string[]): Promise<number> {
  return runCli(argv);
}
