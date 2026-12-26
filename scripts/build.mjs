/**
 * @fumaly/exo release build.
 *
 * 1. Bundles the public entry points and the CLI into dist/
 *    (runtime code is bundled from the workspace sources, so the published
 *    package has zero workspace dependencies).
 * 2. Emits the TypeScript declaration tree into dist/types with tsc, then
 *    rewrites internal "@exo-js/*" specifiers to relative paths so the
 *    published types are fully self-contained.
 */

import { execFileSync } from 'node:child_process';
import {
  chmod,
  copyFile,
  cp,
  mkdir,
  readdir,
  readFile,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const t0 = Date.now();

const PKG_SUBPATHS = {
  'jsx-runtime/dev': 'packages/jsx-runtime/src/dev.ts',
};

/** Resolve "@exo-js/<name>" and "@exo-js/<name>/sub" to workspace sources. */
function resolveWorkspaceImport(specifier) {
  const rest = specifier.slice('@exo-js/'.length);
  if (PKG_SUBPATHS[rest] !== undefined) {
    return path.join(root, PKG_SUBPATHS[rest]);
  }
  const segments = rest.split('/');
  const pkg = segments[0];
  if (segments.length === 1) {
    return path.join(root, 'packages', pkg, 'src', 'index.ts');
  }
  return path.join(root, 'packages', pkg, 'src', `${segments.slice(1).join('/')}.ts`);
}

function workspaceResolverPlugin() {
  return {
    name: 'exo-workspace-resolver',
    setup(build) {
      build.onResolve({ filter: /^@exo-js\// }, (args) => {
        const target = resolveWorkspaceImport(args.path);
        return { path: target };
      });
    },
  };
}

const NODE_BUILTIN_EXTERNALS = [
  'node:http',
  'node:https',
  'node:fs',
  'node:path',
  'node:url',
  'node:crypto',
  'node:stream',
  'node:stream/promises',
  'node:stream/web',
  'node:os',
  'node:util',
  'node:events',
  'node:child_process',
  'node:net',
  'node:zlib',
  'node:assert',
  'node:buffer',
  'node:module',
  'node:process',
  'http',
  'https',
  'fs',
  'path',
  'url',
  'crypto',
  'stream',
  'stream/promises',
  'stream/web',
  'os',
  'util',
  'events',
  'child_process',
  'net',
  'zlib',
  'assert',
  'buffer',
  'module',
  'process',
];

/**
 * Bundle every public runtime entry in ONE esbuild call with code
 * splitting. Shared modules (the VNode class, reactivity, ...) end up in a
 * shared chunk imported by all subpaths, so importing "@fumaly/exo" and
 * "@fumaly/exo/server" in the same process shares a single runtime —
 * `instanceof`-style identity across subpath bundles stays intact.
 */
async function bundleRuntime() {
  await esbuild.build({
    entryPoints: [
      path.join(root, 'src/index.ts'),
      path.join(root, 'src/server.ts'),
      path.join(root, 'src/jsx-runtime.ts'),
      path.join(root, 'src/jsx-dev-runtime.ts'),
    ],
    outdir: dist,
    entryNames: '[name]',
    chunkNames: 'chunks/[name]-[hash]',
    bundle: true,
    splitting: true,
    format: 'esm',
    platform: 'browser',
    target: 'es2022',
    sourcemap: 'external',
    logLevel: 'silent',
    absWorkingDir: root,
    external: NODE_BUILTIN_EXTERNALS,
    plugins: [workspaceResolverPlugin()],
  });
}

/** Copy the project template into dist so `exo create` works from the tarball. */
async function copyTemplate() {
  const from = path.join(root, 'templates', 'default');
  const to = path.join(dist, 'templates', 'default');
  await rm(to, { recursive: true, force: true });
  await mkdir(path.dirname(to), { recursive: true });
  await cp(from, to, { recursive: true });
}

async function bundleCli() {
  await esbuild.build({
    entryPoints: [path.join(root, 'packages/cli/src/index.ts')],
    outfile: path.join(dist, 'cli.js'),
    bundle: true,
    format: 'esm',
    platform: 'node',
    target: 'node22',
    sourcemap: 'external',
    minify: false,
    logLevel: 'silent',
    absWorkingDir: root,
    banner: { js: '#!/usr/bin/env node' },
    // esbuild is a runtime dependency of the published package; keep it
    // external instead of bundling its CJS implementation.
    external: ['esbuild'],
    plugins: [workspaceResolverPlugin()],
  });
}

async function emitDeclarations() {
  execFileSync(
    path.join(root, 'node_modules', '.bin', 'tsc'),
    ['-p', path.join(root, 'tsconfig.build.json')],
    { stdio: 'inherit', cwd: root },
  );
}

/**
 * Rewrite "@exo-js/x" specifiers in emitted .d.ts files to relative paths
 * inside dist/types so published types never reference workspace names.
 */
async function rewriteDeclarationImports() {
  const typesDir = path.join(dist, 'types');
  const files = await walk(path.join(typesDir));
  let rewritten = 0;
  for (const file of files) {
    if (!file.endsWith('.d.ts')) {
      continue;
    }
    const source = await readFile(file, 'utf8');
    let updated = source;
    for (const specifier of new Set(source.match(/'@exo-js\/[^']+'/g) ?? [])) {
      const name = specifier.slice(1, -1);
      const target = resolveWorkspaceImport(name).replace(/\.ts$/, '.d.ts');
      const relative = toPosix(path.relative(path.dirname(file), target));
      updated = updated
        .split(specifier)
        .join(`'${relative.startsWith('.') ? relative : `./${relative}`}'`);
      rewritten += 1;
    }
    if (updated !== source) {
      await writeFile(file, updated, 'utf8');
    }
  }
  return rewritten;
}

async function walk(dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...(await walk(full)));
    } else {
      out.push(full);
    }
  }
  return out;
}

function toPosix(p) {
  return p.split(path.sep).join('/');
}

async function main() {
  console.log('[exo] Building @fumaly/exo release bundle...');
  await rm(dist, { recursive: true, force: true });
  await mkdir(dist, { recursive: true });

  await bundleRuntime();
  await bundleCli();
  await copyTemplate();
  await chmod(path.join(dist, 'cli.js'), 0o755);

  await emitDeclarations();
  // tsc does not copy declaration-file inputs into the output tree, but the
  // published jsx-runtime types re-export from jsx-types.d.ts.
  const jsxTypes = path.join(root, 'packages', 'jsx-runtime', 'src', 'jsx-types.d.ts');
  const jsxTypesOut = path.join(dist, 'types', 'packages', 'jsx-runtime', 'src', 'jsx-types.d.ts');
  await mkdir(path.dirname(jsxTypesOut), { recursive: true });
  await copyFile(jsxTypes, jsxTypesOut);
  const rewrites = await rewriteDeclarationImports();

  // Verify the expected output files exist.
  const expected = [
    'dist/index.js',
    'dist/jsx-runtime.js',
    'dist/jsx-dev-runtime.js',
    'dist/server.js',
    'dist/cli.js',
    'dist/types/src/index.d.ts',
    'dist/types/src/server.d.ts',
    'dist/types/src/jsx-runtime.d.ts',
    'dist/types/src/jsx-dev-runtime.d.ts',
  ];
  for (const file of expected) {
    const stats = await stat(path.join(root, file));
    if (stats.size === 0) {
      throw new Error(`Release file ${file} is empty.`);
    }
  }

  const totalBytes = (
    await Promise.all(
      expected.filter((file) => file.endsWith('.js')).map((file) => stat(path.join(root, file))),
    )
  ).reduce((total, stats) => total + stats.size, 0);

  console.log(
    `[exo] Release built in ${Date.now() - t0}ms (${expected.length} files, ` +
      `${(totalBytes / 1024).toFixed(1)} kB runtime JS, ${rewrites} type imports rewritten)`,
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
