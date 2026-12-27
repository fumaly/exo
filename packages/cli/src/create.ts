/**
 * `exo create` — kept for compatibility, implemented on top of the official
 * `create-exo-app` scaffolder so both commands share templates and behaviour.
 */
import { type ScaffoldResult, scaffoldProject } from 'create-exo-app/scaffold';
import { TEMPLATES } from 'create-exo-app/templates';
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

/** Human-readable summary of a completed `exo create`. */
export function describeCreateResult(result: ScaffoldResult, cwd = process.cwd()): string {
  const relative = result.directory.startsWith(cwd)
    ? result.directory.slice(cwd.length + 1) || '.'
    : result.directory;
  const lines: string[] = [
    `Created ${result.packageName} in ${relative} (${result.template} template).`,
  ];
  for (const warning of result.warnings) {
    lines.push(`warning: ${warning}`);
  }
  lines.push('');
  lines.push('Next steps:');
  lines.push(`  cd ${relative}`);
  if (!result.installed) {
    lines.push(`  ${result.packageManager} install`);
  }
  lines.push(
    result.packageManager === 'yarn' ? '  yarn dev' : `  ${result.packageManager} run dev`,
  );
  lines.push('');
  return lines.join('\n');
}
