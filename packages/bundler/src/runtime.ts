/**
 * Locates the @fumaly/exo runtime for user builds.
 *
 * When the CLI runs from this repository, the runtime is the workspace
 * source; when it runs from the published package, it is the bundled dist
 * files shipped alongside the CLI.
 */
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type * as esbuild from 'esbuild';

export interface RuntimeLocations {
  /** Main runtime entry (components, reactivity, mount/hydrate, JSX). */
  main: string;
  /** Server entry (createServer, createRequestHandler, renderToString). */
  server: string;
  jsxRuntime: string;
  jsxDevRuntime: string;
  /** Repository root when running from source, else null. */
  repoRoot: string | null;
}

let cached: RuntimeLocations | null = null;

export function resolveRuntime(): RuntimeLocations {
  if (cached !== null) {
    return cached;
  }
  cached = detectRuntime();
  return cached;
}

function detectRuntime(): RuntimeLocations {
  const here = path.dirname(fileURLToPath(import.meta.url));

  // Repo layout: <root>/packages/bundler/src (or dist/… from a build).
  for (const candidate of [path.resolve(here, '../../..'), path.resolve(here, '../..')]) {
    const main = path.join(candidate, 'src', 'index.ts');
    if (
      existsSync(main) &&
      existsSync(path.join(candidate, 'packages', 'core', 'src', 'index.ts'))
    ) {
      return {
        main,
        server: path.join(candidate, 'src', 'server.ts'),
        jsxRuntime: path.join(candidate, 'src', 'jsx-runtime.ts'),
        jsxDevRuntime: path.join(candidate, 'src', 'jsx-dev-runtime.ts'),
        repoRoot: candidate,
      };
    }
  }

  // Published layout: dist/cli.js with sibling runtime bundles.
  for (const candidate of [here, path.resolve(here, '..')]) {
    const main = path.join(candidate, 'index.js');
    if (existsSync(main) && existsSync(path.join(candidate, 'server.js'))) {
      return {
        main,
        server: path.join(candidate, 'server.js'),
        jsxRuntime: path.join(candidate, 'jsx-runtime.js'),
        jsxDevRuntime: path.join(candidate, 'jsx-dev-runtime.js'),
        repoRoot: null,
      };
    }
  }

  throw new Error(
    '[exo] Cannot locate the @fumaly/exo runtime. Are you running from a valid @fumaly/exo installation?',
  );
}

/**
 * esbuild plugin resolving the public @fumaly/exo entry points to the runtime
 * used by this installation, plus internal workspace names when running
 * from the repository.
 */
export function exoRuntimePlugin(): esbuild.Plugin {
  const runtime = resolveRuntime();
  const repoRoot = runtime.repoRoot;
  return {
    name: 'exo-runtime-resolver',
    setup(build) {
      build.onResolve({ filter: /^@fumaly\/exo(\/.*)?$/ }, (args) => {
        switch (args.path) {
          case '@fumaly/exo':
            return { path: runtime.main };
          case '@fumaly/exo/server':
            return { path: runtime.server };
          case '@fumaly/exo/jsx-runtime':
            return { path: runtime.jsxRuntime };
          case '@fumaly/exo/jsx-dev-runtime':
            return { path: runtime.jsxDevRuntime };
          default:
            return {
              errors: [{ text: `[exo] Unknown @fumaly/exo import: ${args.path}` }],
            };
        }
      });
      if (repoRoot !== null) {
        build.onResolve({ filter: /^@exo-js\// }, (args) => {
          const rest = args.path.slice('@exo-js/'.length);
          const slash = rest.indexOf('/');
          const name = slash === -1 ? rest : rest.slice(0, slash);
          const subpath = slash === -1 ? '' : rest.slice(slash + 1);
          const target = path.join(
            repoRoot,
            'packages',
            name,
            'src',
            subpath === '' ? 'index.ts' : `${subpath}.ts`,
          );
          if (!existsSync(target)) {
            return { errors: [{ text: `[exo] Unknown workspace package: ${args.path}` }] };
          }
          return { path: target };
        });
      }
    },
  };
}
