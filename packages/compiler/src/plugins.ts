/**
 * esbuild plugins enforcing the client/server module boundary.
 *
 * The client graph may never include Node builtins, `jango-web/server`,
 * or API route modules.
 */
import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import type * as esbuild from 'esbuild';
import { generateActionStub, stripServerOnlyExports } from './analysis';

const NODE_BUILTIN =
  /^(node:|assert|buffer|child_process|cluster|crypto|dgram|dns|events|fs|http|https|net|os|path|punycode|querystring|readline|repl|stream|string_decoder|timers|tls|tty|url|util|v8|vm|worker_threads|zlib)$/;

export interface ServerOnlyGuardOptions {
  /** Absolute directory containing API route modules. */
  apiDir?: string | null;
}

/** Guard that blocks server-only modules from the client bundle. */
export function serverOnlyGuardPlugin(options: ServerOnlyGuardOptions = {}): esbuild.Plugin {
  return {
    name: 'jango-server-only-guard',
    setup(build) {
      build.onResolve({ filter: /.*/ }, (args) => {
        if (build.initialOptions.platform === 'node') {
          return null;
        }
        if (NODE_BUILTIN.test(args.path)) {
          return {
            errors: [
              {
                text: `[jango] Cannot import Node.js module "${args.path}" in client code. This module is server-only.`,
                location: args.importer
                  ? { file: args.importer, namespace: args.namespace }
                  : undefined,
              },
            ],
          };
        }
        if (args.path === 'jango-web/server' || args.path === '@fumaly/jango-server') {
          return {
            errors: [
              {
                text: '[jango] "jango-web/server" is server-only and cannot be imported from client code. It contains the HTTP server and SSR APIs.',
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
                  text: '[jango] API route modules are server-only and cannot be imported into the client bundle. Move shared logic outside src/pages/api.',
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
 * server entries (e.g. `jango-page-index`). Entry names avoid `:` so the
 * derived output filenames are clean.
 */
export function virtualEntryPlugin(
  modules: Map<string, { contents: string; loader: esbuild.Loader; resolveDir: string }>,
): esbuild.Plugin {
  return {
    name: 'jango-virtual-entries',
    setup(build) {
      build.onResolve({ filter: /^jango-(page|server)(-|$)/ }, (args) => ({
        path: args.path,
        namespace: 'jango-virtual',
      }));
      build.onLoad({ filter: /.*/, namespace: 'jango-virtual' }, (args) => {
        const mod = modules.get(args.path);
        if (mod === undefined) {
          return {
            errors: [{ text: `[jango] Unknown virtual module: ${args.path}` }],
          };
        }
        return { contents: mod.contents, loader: mod.loader, resolveDir: mod.resolveDir };
      });
    },
  };
}

// ---------------------------------------------------------------------------
// Server action stubs and server export stripping
// ---------------------------------------------------------------------------

export interface ActionStub {
  name: string;
  id: string;
}

/** Absolute action module path -> generated action ids per export. */
export type ActionStubMap = Map<string, ActionStub[]>;

function escapeFilter(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Replace server action modules with client stubs. Importing an action module
 * from client code yields functions that POST to `/_jango/actions/<id>`; the
 * server implementation is never included in the browser bundle.
 */
export function serverActionStubPlugin(actions: ActionStubMap): esbuild.Plugin {
  return {
    name: 'jango-server-action-stubs',
    setup(build) {
      if (build.initialOptions.platform === 'node') {
        return;
      }
      build.onResolve({ filter: /.*/ }, (args) => {
        if (!args.path.startsWith('.') && !args.path.startsWith('/')) {
          return null;
        }
        const resolved = resolveModuleFile(
          args.path,
          args.resolveDir || path.dirname(args.importer),
        );
        if (resolved === null || !actions.has(resolved)) {
          return null;
        }
        return { path: resolved, namespace: 'jango-action-stub' };
      });
      build.onLoad({ filter: /.*/, namespace: 'jango-action-stub' }, (args) => {
        const stubs = actions.get(args.path);
        if (stubs === undefined) {
          return { errors: [{ text: `[jango] Unknown server action module: ${args.path}` }] };
        }
        return {
          contents: generateActionStub(stubs),
          loader: 'ts',
          resolveDir: path.dirname(args.path),
        };
      });
    },
  };
}

function resolveModuleFile(request: string, resolveDir: string): string | null {
  const base = path.resolve(resolveDir, request);
  const candidates = [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    `${base}.js`,
    `${base}.jsx`,
    path.join(base, 'index.ts'),
    path.join(base, 'index.tsx'),
  ];
  for (const candidate of candidates) {
    try {
      if (statSync(candidate).isFile()) {
        return candidate;
      }
    } catch {
      // keep trying
    }
  }
  return null;
}

/**
 * Remove `loader`/`action` exports (and the imports only they used) from page
 * and layout modules compiled for the browser.
 */
export function stripServerExportsPlugin(files: Iterable<string>): esbuild.Plugin {
  const targets = new Set([...files].map((file) => path.resolve(file)));
  const filter =
    targets.size === 0 ? /$^/ : new RegExp(`^(${[...targets].map(escapeFilter).join('|')})$`);
  return {
    name: 'jango-strip-server-exports',
    setup(build) {
      if (build.initialOptions.platform === 'node') {
        return;
      }
      build.onLoad({ filter }, (args) => {
        const source = readFileSync(args.path, 'utf8');
        return {
          contents: stripServerOnlyExports(source),
          loader: args.path.endsWith('.tsx') ? 'tsx' : 'ts',
          resolveDir: path.dirname(args.path),
        };
      });
    },
  };
}
