/**
 * Integration test global setup.
 *
 * Builds the release bundles when dist/ is missing and packs both published
 * packages into .jango-test/ for the consumer tests.
 */
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

interface PackEntry {
  filename: string;
}

function pack(cwd: string, packDir: string): string {
  const output = execFileSync(
    'npm',
    ['pack', '--json', '--ignore-scripts', '--pack-destination', packDir],
    { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
  );
  const parsed = JSON.parse(output) as PackEntry[] | Record<string, PackEntry>;
  const [entry] = Array.isArray(parsed) ? parsed : Object.values(parsed);
  if (entry === undefined) {
    throw new Error(`npm pack produced no metadata for ${cwd}`);
  }
  return path.join(packDir, entry.filename);
}

export default async function setup(): Promise<void> {
  if (!existsSync(path.join(root, 'dist', 'cli.js'))) {
    console.log('[integration] dist/cli.js not found, building the release bundles...');
    execFileSync('node', [path.join(root, 'scripts', 'build.mjs')], {
      stdio: 'inherit',
      cwd: root,
    });
  }
  if (!existsSync(path.join(root, 'packages', 'create-jango-app', 'dist', 'bin.js'))) {
    execFileSync('node', [path.join(root, 'scripts', 'build-create-app.mjs')], {
      stdio: 'inherit',
      cwd: root,
    });
  }

  const packDir = path.join(root, '.jango-test');
  await mkdir(packDir, { recursive: true });

  console.log('[integration] packing jango-web and create-jango-app tarballs...');
  const framework = pack(root, packDir);
  const createApp = pack(path.join(root, 'packages', 'create-jango-app'), packDir);

  process.env.JANGO_ROOT = root;
  process.env.JANGO_TARBALL = framework;
  process.env.JANGO_CREATE_APP_TARBALL = createApp;
}
