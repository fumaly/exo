/**
 * Integration test global setup:
 * 1. Builds the release bundle if dist/ is missing.
 * 2. Packs the @fumaly/exo tarball into .exo-test/ for consumer tests.
 */
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile } from 'node:fs/promises';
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
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8')) as {
    version: string;
  };
  const tarball = path.join(packDir, `fumaly-exo-${pkg.version}.tgz`);
  // Always repack so the consumer test exercises the current build, not a
  // tarball left over from an earlier run at the same version.
  console.log('[integration] packing @fumaly/exo tarball...');
  execFileSync('npm', ['pack', '--pack-destination', packDir], {
    stdio: 'inherit',
    cwd: root,
  });

  process.env.EXO_ROOT = root;
  process.env.EXO_TARBALL = tarball;
}
