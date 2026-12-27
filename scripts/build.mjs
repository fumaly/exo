/**
 * @fumaly/exo release build.
 *
 * 1. Bundles the public entry points and the CLI into dist/
 *    (runtime code is bundled from the workspace sources, so the published
 *    package has zero workspace dependencies).
 * 2. Emits the TypeScript declaration tree into dist/types with tsc, then
 *    rewrites internal "@fumaly/exo-*" specifiers to relative paths so the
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

const SCAFFOLDER_PACKAGE = 'packages/create-exo-app';

const INTERNAL_PACKAGES = [
  'jsx-runtime',
  'bundler',
  'compiler',
  'router',
  'client',
  'server',
  'shared',
  'core',
  'cli',
];

/** Resolve "@fumaly/exo-<pkg>[/sub]" to workspace sources. */
function resolveWorkspaceImport(specifier) {
  const rest = specifier.slice('@fumaly/exo-'.length);
  if (PKG_SUBPATHS[rest] !== undefined) {
    return path.join(root, PKG_SUBPATHS[rest]);
  }
  for (const pkg of INTERNAL_PACKAGES) {
    if (rest === pkg) {
      return path.join(root, 'packages', pkg, 'src', 'index.ts');
    }
    if (rest.startsWith(`${pkg}/`)) {
      return path.join(root, 'packages', pkg, 'src', `${rest.slice(pkg.length + 1)}.ts`);
    }
  }
  throw new Error(`[exo] Unknown internal package: ${specifier}`);
}

/** Resolve "create-exo-app[/sub]" to the workspace scaffolder sources. */
function resolveScaffolderImport(specifier) {
  const rest = specifier.slice('create-exo-app'.length).replace(/^\//, '');
  if (rest === '') {
    return path.join(root, SCAFFOLDER_PACKAGE, 'src', 'index.ts');
  }
  return path.join(root, SCAFFOLDER_PACKAGE, 'src', `${rest}.ts`);
}

function workspaceResolverPlugin() {
  return {
    name: 'exo-workspace-resolver',
    setup(build) {
      build.onResolve({ filter: /^@fumaly\/exo-/ }, (args) => {
        const target = resolveWorkspaceImport(args.path);
        return { path: target };
      });
      // `exo create` is implemented on top of the create-exo-app package;
      // bundle it so the published CLI has no extra dependency.
      build.onResolve({ filter: /^create-exo-app(\/|$)/ }, (args) => {
        return { path: resolveScaffolderImport(args.path) };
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
      path.join(root, 'src/router.ts'),
      path.join(root, 'src/client.ts'),
      path.join(root, 'src/actions.ts'),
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
    external: [...NODE_BUILTIN_EXTERNALS, 'node:*'],
    plugins: [workspaceResolverPlugin()],
  });
}

/**
 * Copy the official project templates into dist so `exo create` works from
 * the published tarball without the create-exo-app package installed.
 */
async function copyTemplates() {
  const from = path.join(root, SCAFFOLDER_PACKAGE, 'templates');
  const to = path.join(dist, 'scaffold-templates');
  await rm(to, { recursive: true, force: true });
  await mkdir(to, { recursive: true });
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
 * Rewrite "@fumaly/exo-x" specifiers in emitted .d.ts files to relative paths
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
    // Rewrite internal package specifiers in both single/double quotes,
    // including the `import("@fumaly/exo-core").Type` form emitted by tsc.
    const updated = source.replace(
      /(['"])(?:@fumaly\/exo(?:-([a-z-]+))?|(create-exo-app))(?:\/([^'"]+))?\1/g,
      (match, quote, pkg, scaffolder, sub) => {
        if (pkg === undefined && scaffolder === undefined) {
          return match;
        }
        const suffix = sub !== undefined ? `/${sub}` : '';
        const sourceTarget =
          scaffolder !== undefined
            ? resolveScaffolderImport(`create-exo-app${suffix}`).replace(/\.ts$/, '.d.ts')
            : resolveWorkspaceImport(`@fumaly/exo-${pkg}${suffix}`).replace(/\.ts$/, '.d.ts');
        const target = path.join(typesDir, path.relative(root, sourceTarget));
        const relative = toPosix(path.relative(path.dirname(file), target));
        rewritten += 1;
        return `${quote}${relative.startsWith('.') ? relative : `./${relative}`}${quote}`;
      },
    );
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
  await copyTemplates();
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
    'dist/router.js',
    'dist/client.js',
    'dist/actions.js',
    'dist/cli.js',
    'dist/types/src/index.d.ts',
    'dist/types/src/server.d.ts',
    'dist/types/src/jsx-runtime.d.ts',
    'dist/types/src/jsx-dev-runtime.d.ts',
    'dist/types/src/router.d.ts',
    'dist/types/src/client.d.ts',
    'dist/types/src/actions.d.ts',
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
