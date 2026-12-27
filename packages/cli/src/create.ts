/**
 * `exo create` — create a project from the official templates.
 *
 * `createProject` is the programmatic entry point; `runCreateCommand` runs the
 * full interactive or non-interactive command.
 */
import { runCli } from './scaffold/cli';
import { type ScaffoldResult, scaffoldProject } from './scaffold/scaffold';
import { TEMPLATES } from './scaffold/templates';
import { VERSION } from './version';

export interface CreateOptions {
  install: boolean;
  template?: string;
  directory?: string;
}

/**
 * Create a project in `<cwd>/<name>` (or `options.directory`).
 * Returns the generated project details for the caller to print.
 */
export async function createProject(name: string, options: CreateOptions): Promise<ScaffoldResult> {
  const template = options.template ?? 'minimal';
  const known = TEMPLATES.find((entry) => entry.name === template);
  if (known === undefined) {
    throw new Error(
      `Unknown template "${template}". Available templates: ${TEMPLATES.map((entry) => entry.name).join(', ')}.`,
    );
  }

  return scaffoldProject({
    projectName: name,
    logger: () => undefined,
    ...(options.directory !== undefined ? { directory: options.directory } : {}),
    template: known.name,
    exoVersion: VERSION,
    install: options.install,
  });
}

/** Run `exo create` with the arguments that follow the command. */
export function runCreateCommand(argv: readonly string[]): Promise<number> {
  return runCli(argv);
}
