/**
 * Release build for the create-jango-app package.
 *
 * Bundles the CLI and the programmatic API, emits declarations with tsc and
 * copies the official templates next to the CLI so `npx create-jango-app`
 * works from the published tarball.
 */
import { execFileSync } from 'node:child_process';
import { chmod, cp, mkdir, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const packageDir = path.join(root, 'packages', 'create-jango-app');
const dist = path.join(packageDir, 'dist');
const t0 = Date.now();

async function bundle() {
  const shared = {
    bundle: true,
    format: 'esm',
    platform: 'node',
    target: 'node22',
    sourcemap: 'external',
    logLevel: 'silent',
    absWorkingDir: root,
  };
  await esbuild.build({
    ...shared,
    entryPoints: [path.join(packageDir, 'src', 'bin.ts')],
    outfile: path.join(dist, 'bin.js'),
    banner: { js: '#!/usr/bin/env node' },
  });
  await esbuild.build({
    ...shared,
    entryPoints: [path.join(packageDir, 'src', 'index.ts')],
    outfile: path.join(dist, 'index.js'),
  });
}

async function emitDeclarations() {
  execFileSync(path.join(root, 'node_modules', '.bin', 'tsc'), ['-p', packageDir], {
    stdio: 'inherit',
    cwd: root,
  });
}

async function copyTemplates() {
  await cp(path.join(root, 'templates'), path.join(dist, 'scaffold-templates'), {
    recursive: true,
  });
}

async function main() {
  console.log('[jango] Building create-jango-app...');
  await rm(dist, { recursive: true, force: true });
  await mkdir(dist, { recursive: true });

  await bundle();
  await emitDeclarations();
  await copyTemplates();
  await chmod(path.join(dist, 'bin.js'), 0o755);

  const expected = [
    'dist/bin.js',
    'dist/index.js',
    'dist/index.d.ts',
    'dist/scaffold-templates/minimal/package.json',
  ];
  for (const file of expected) {
    const stats = await stat(path.join(packageDir, file));
    if (stats.size === 0) {
      throw new Error(`Release file ${file} is empty.`);
    }
  }

  console.log(`[jango] create-jango-app built in ${Date.now() - t0}ms`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
