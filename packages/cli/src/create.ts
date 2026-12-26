/** `exo create` — scaffold a new project from templates/default. */
import { cp, mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const NAME_PATTERN = /^(?:@[a-z0-9-*~][a-z0-9-*._~]*\/)?[a-z0-9-~][a-z0-9-._~]*$/;

/**
 * Locate the default template. When running from this repository, that is
 * <root>/templates/default; in the published package the template ships
 * inside dist/templates/default next to the CLI.
 */
function resolveTemplateDir(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  // Repo layout: <root>/packages/cli/src or <root>/dist
  for (const candidate of [path.resolve(here, '../../..'), path.resolve(here, '..')]) {
    const template = path.join(candidate, 'templates', 'default');
    if (exists(template)) {
      return template;
    }
  }
  // Published layout: dist/templates/default
  const shipped = path.resolve(here, 'templates', 'default');
  if (exists(shipped)) {
    return shipped;
  }
  throw new Error(
    '[exo] The default project template is missing from this installation. This is a bug in the @fumaly/exo package.',
  );
}

function exists(target: string): boolean {
  try {
    statSync(target);
    return true;
  } catch {
    return false;
  }
}

// Synchronous existence check used during resolution.
import { statSync } from 'node:fs';

export async function createProject(
  name: string,
  options: { install: boolean; template?: string },
): Promise<string> {
  if (!NAME_PATTERN.test(name)) {
    throw new Error(
      `"${name}" is not a valid project name. Use lowercase letters, digits, dashes and dots (npm naming rules).`,
    );
  }
  const target = path.resolve(process.cwd(), name);
  if (await existsAsync(target)) {
    throw new Error(
      `The directory "${name}" already exists. Choose a different project name or remove it first.`,
    );
  }

  const template = options.template ?? 'default';
  let templateDir: string;
  if (template === 'default') {
    templateDir = resolveTemplateDir();
  } else {
    templateDir = path.resolve(process.cwd(), 'templates', template);
    if (!(await existsAsync(templateDir))) {
      throw new Error(`Template "${template}" was not found (looked in ${templateDir}).`);
    }
  }

  await mkdir(path.dirname(target), { recursive: true });
  await cp(templateDir, target, { recursive: true });

  // Fill placeholders in text files.
  await replaceInTextFiles(target, new Map([['__EXO_APP_NAME__', name]]));

  console.log(
    `Created a new @fumaly/exo project in ${path.relative(process.cwd(), target) || target}`,
  );
  console.log('');
  console.log('Next steps:');
  console.log(`  cd ${name}`);
  console.log('  npm install');
  console.log('  npm run dev');
  console.log('');
  console.log('Then open the printed URL in your browser.');

  if (options.install) {
    const { detectPackageManager, installDependencies } = await import('./install.js');
    const pm = await detectPackageManager();
    await installDependencies(target, pm);
  }

  return target;
}

async function existsAsync(target: string): Promise<boolean> {
  try {
    await stat(target);
    return true;
  } catch {
    return false;
  }
}

async function replaceInTextFiles(dir: string, replacements: Map<string, string>): Promise<void> {
  const { readdir } = await import('node:fs/promises');
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      await replaceInTextFiles(full, replacements);
      continue;
    }
    if (!entry.isFile() || !entry.name.includes('.')) {
      continue;
    }
    const text = await readFile(full, 'utf8').catch(() => null);
    if (text === null) {
      continue; // binary file
    }
    let updated = text;
    for (const [from, to] of replacements) {
      updated = updated.split(from).join(to);
    }
    if (updated !== text) {
      await writeFile(full, updated, 'utf8');
    }
  }
}
