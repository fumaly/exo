/**
 * Integration test global setup:
 * 1. Builds the release bundle if dist/ is missing.
 * 2. Packs the @fumaly/exo tarball into .exo-test/ for consumer tests.
 */
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export default async function setup(): Promise<void> {
  const cli = path.join(root, 'dist', 'cli.js');
  if (!existsSync(cli)) {
    console.log('[integration] dist/cli.js not found — building the release bundle...');
    execFileSync('node', [path.join(root, 'scripts', 'build.mjs')], {
      stdio: 'inherit',
      cwd: root,
    });
  }

  const packDir = path.join(root, '.exo-test');
  await mkdir(packDir, { recursive: true });
  const tarball = path.join(packDir, 'fumaly-exo-0.1.0.tgz');
  if (!existsSync(tarball)) {
    console.log('[integration] packing @fumaly/exo tarball...');
    execFileSync('npm', ['pack', '--pack-destination', packDir], {
      stdio: 'inherit',
      cwd: root,
    });
  }

  process.env.EXO_ROOT = root;
  process.env.EXO_TARBALL = tarball;
}
