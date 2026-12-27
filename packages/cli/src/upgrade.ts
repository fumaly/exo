/** `exo upgrade` — update the project's @fumaly/exo dependency. */
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { VERSION } from './version';

export interface UpgradeOptions {
  /** Print the planned change without writing or installing. */
  dryRun: boolean;
  /** Skip the package-manager install step. */
  install: boolean;
}

interface PackageJson {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
  [key: string]: unknown;
}

export async function runUpgrade(options: UpgradeOptions): Promise<void> {
  const root = process.cwd();
  const file = path.join(root, 'package.json');
  const pkg = JSON.parse(await readFile(file, 'utf8')) as PackageJson;
  const target = `^${VERSION}`;
  const sections = ['dependencies', 'devDependencies', 'peerDependencies'] as const;

  let current: string | undefined;
  for (const section of sections) {
    const value = pkg[section]?.['@fumaly/exo'];
    if (value !== undefined) {
      current = value;
      break;
    }
  }
  if (current === undefined) {
    throw new Error(
      'This project does not depend on @fumaly/exo. Add it with "npm install @fumaly/exo" first.',
    );
  }
  if (current === target) {
    console.log(`@fumaly/exo is already at ${current}.`);
    return;
  }

  if (options.dryRun) {
    console.log(`Would update @fumaly/exo from ${current} to ${target}.`);
    return;
  }

  for (const section of sections) {
    if (pkg[section]?.['@fumaly/exo'] !== undefined) {
      pkg[section]['@fumaly/exo'] = target;
    }
  }
  await writeFile(file, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8');
  console.log(`Updated @fumaly/exo from ${current} to ${target}.`);

  if (options.install) {
    const { detectPackageManager, installDependencies } = await import('./install');
    const pm = await detectPackageManager();
    await installDependencies(root, pm);
  } else {
    console.log('Run your package manager install to apply the update.');
  }
}
