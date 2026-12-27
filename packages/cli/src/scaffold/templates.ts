/** Template catalogue and template directory resolution. */
import { access } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TEMPLATE_NAMES, type TemplateName } from './args.js';

export interface TemplateDefinition {
  name: TemplateName;
  title: string;
  description: string;
  highlights: string[];
}

export const TEMPLATES: readonly TemplateDefinition[] = [
  {
    name: 'minimal',
    title: 'Minimal',
    description: 'The smallest useful exo application: one page, one component, one stylesheet.',
    highlights: ['Single route', 'Reactive counter component', 'Production build ready'],
  },
  {
    name: 'dashboard',
    title: 'Dashboard',
    description: 'Nested layouts, sidebar navigation and server-loaded example data.',
    highlights: ['Nested layout', 'Loader data', 'Responsive grid'],
  },
  {
    name: 'blog',
    title: 'Blog',
    description: 'Content listing, dynamic article routes and not-found handling.',
    highlights: ['Dynamic route', 'Loader + notFound()', 'Per-page metadata'],
  },
  {
    name: 'forms',
    title: 'Forms',
    description: 'Server-validated route actions and a "use server" action with pending states.',
    highlights: ['Route action', 'Server action', 'Field and form errors'],
  },
];

export function templateNames(): readonly TemplateName[] {
  return TEMPLATE_NAMES;
}

export function findTemplate(name: string): TemplateDefinition | undefined {
  return TEMPLATES.find((template) => template.name === name);
}

/** Candidate directories that may hold the published template folders. */
function candidateDirs(): string[] {
  const here = path.dirname(fileURLToPath(import.meta.url));
  return [
    // Bundled CLI: dist/cli.js next to dist/scaffold-templates.
    path.resolve(here, 'scaffold-templates'),
    // Source checkout: packages/cli/src/scaffold → <repo>/templates.
    path.resolve(here, '..', '..', '..', '..', 'templates'),
    // Defensive fallback for a package that ships templates at its root.
    path.resolve(here, '..', 'templates'),
  ];
}

async function isDirectory(target: string): Promise<boolean> {
  try {
    await access(target);
    return true;
  } catch {
    return false;
  }
}

/**
 * Locate the directory that contains the template folders.
 *
 * `EXO_TEMPLATES_DIR` wins so tests and unusual installations can point at a
 * copy of the templates explicitly.
 */
export async function resolveTemplatesDir(explicit?: string): Promise<string> {
  const candidates = [explicit, process.env.EXO_TEMPLATES_DIR, ...candidateDirs()].filter(
    (candidate): candidate is string => candidate !== undefined && candidate !== '',
  );

  const found: string[] = [];
  for (const candidate of candidates) {
    if (await isDirectory(candidate)) {
      found.push(candidate);
      break;
    }
  }
  if (found.length === 0) {
    throw new Error(
      `[exo] Project templates are missing. Looked in:\n  ${candidates.join('\n  ')}\n` +
        'Reinstall @fumaly/exo, or set EXO_TEMPLATES_DIR to a directory containing the template folders.',
    );
  }
  return found[0] as string;
}

/** Absolute path to one template inside `templatesDir`. */
export function templatePath(templatesDir: string, name: TemplateName): string {
  return path.join(templatesDir, name);
}
