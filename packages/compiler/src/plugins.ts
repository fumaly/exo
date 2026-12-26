/**
 * esbuild plugins enforcing the client/server module boundary.
 *
 * The client graph may never include Node builtins, `@fumaly/exo/server`,
 * or API route modules.
 */
import path from 'node:path';
import type * as esbuild from 'esbuild';

const NODE_BUILTIN =
  /^(node:|assert|buffer|child_process|cluster|crypto|dgram|dns|events|fs|http|https|net|os|path|punycode|querystring|readline|repl|stream|string_decoder|timers|tls|tty|url|util|v8|vm|worker_threads|zlib)$/;

export interface ServerOnlyGuardOptions {
  /** Absolute directory containing API route modules. */
  apiDir?: string | null;
}

/** Guard that blocks server-only modules from the client bundle. */
export function serverOnlyGuardPlugin(options: ServerOnlyGuardOptions = {}): esbuild.Plugin {
  return {
    name: 'exo-server-only-guard',
    setup(build) {
      build.onResolve({ filter: /.*/ }, (args) => {
        if (build.initialOptions.platform === 'node') {
          return null;
        }
        if (NODE_BUILTIN.test(args.path)) {
          return {
            errors: [
              {
                text: `[exo] Cannot import Node.js module "${args.path}" in client code. This module is server-only.`,
                location: args.importer
                  ? { file: args.importer, namespace: args.namespace }
                  : undefined,
              },
            ],
          };
        }
        if (args.path === '@fumaly/exo/server' || args.path === '@exo-js/server') {
          return {
            errors: [
              {
                text: '[exo] "@fumaly/exo/server" is server-only and cannot be imported from client code. It contains the HTTP server and SSR APIs.',
                location: args.importer
                  ? { file: args.importer, namespace: args.namespace }
                  : undefined,
              },
            ],
          };
        }
        if (options.apiDir !== null && options.apiDir !== undefined && args.path !== null) {
          let resolved: string | null = null;
          try {
            resolved = path.resolve(args.resolveDir ?? process.cwd(), args.path);
          } catch {
            resolved = null;
          }
          if (resolved?.startsWith(options.apiDir)) {
            return {
              errors: [
                {
                  text: '[exo] API route modules are server-only and cannot be imported into the client bundle. Move shared logic outside src/pages/api.',
                  location: args.importer
                    ? { file: args.importer, namespace: args.namespace }
                    : undefined,
                },
              ],
            };
          }
        }
        return null;
      });
    },
  };
}

/**
 * Virtual module plugin used by the bundler for generated client and
 * server entries (e.g. `exo-page-index`). Entry names avoid `:` so the
 * derived output filenames are clean.
 */
export function virtualEntryPlugin(
  modules: Map<string, { contents: string; loader: esbuild.Loader; resolveDir: string }>,
): esbuild.Plugin {
  return {
    name: 'exo-virtual-entries',
    setup(build) {
      build.onResolve({ filter: /^exo-(page|server)(-|$)/ }, (args) => ({
        path: args.path,
        namespace: 'exo-virtual',
      }));
      build.onLoad({ filter: /.*/, namespace: 'exo-virtual' }, (args) => {
        const mod = modules.get(args.path);
        if (mod === undefined) {
          return {
            errors: [{ text: `[exo] Unknown virtual module: ${args.path}` }],
          };
        }
        return { contents: mod.contents, loader: mod.loader, resolveDir: mod.resolveDir };
      });
    },
  };
}
