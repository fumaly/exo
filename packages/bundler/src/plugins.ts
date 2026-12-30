/**
 * Bridges framework plugins into esbuild and runs lifecycle hooks.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { BuildPluginContext, ImportTransformResult, JangoPlugin } from '@fumaly/jango-shared';
import { orderPlugins, pluginError } from '@fumaly/jango-shared';
import type * as esbuild from 'esbuild';

const SOURCE_FILE = /\.[cm]?[jt]sx?$/;

/** Transform project source with each plugin's `transform` hook, in order. */
export function frameworkTransformPlugin(plugins: readonly JangoPlugin[]): esbuild.Plugin {
  const transforms = orderPlugins(plugins).filter(
    (plugin) => typeof plugin.transform === 'function',
  );
  return {
    name: 'jango-framework-plugins',
    setup(build) {
      if (transforms.length === 0) {
        return;
      }
      build.onLoad({ filter: SOURCE_FILE }, async (args) => {
        if (args.path.includes(`${path.sep}node_modules${path.sep}`)) {
          return null;
        }
        let code = await readFile(args.path, 'utf8');
        for (const plugin of transforms) {
          try {
            const result = (await plugin.transform!(code, args.path)) as
              | ImportTransformResult
              | string
              | null
              | undefined;
            if (typeof result === 'string') {
              code = result;
            } else if (result !== null && result !== undefined) {
              code = result.code;
            }
          } catch (error) {
            return { errors: [{ text: pluginError(plugin, 'transform', error).message }] };
          }
        }
        return {
          contents: code,
          loader: args.path.endsWith('x') ? 'tsx' : 'ts',
          resolveDir: path.dirname(args.path),
        };
      });
    },
  };
}

/** Run one hook across plugins, wrapping failures with the plugin name. */
export async function runPluginHook(
  plugins: readonly JangoPlugin[],
  hook: keyof JangoPlugin,
  ...args: unknown[]
): Promise<void> {
  for (const plugin of orderPlugins(plugins)) {
    const fn = plugin[hook];
    if (typeof fn !== 'function') {
      continue;
    }
    try {
      await (fn as (...params: unknown[]) => unknown).apply(plugin, args);
    } catch (error) {
      throw pluginError(plugin, String(hook), error);
    }
  }
}

export function buildContext(
  config: BuildPluginContext['config'],
  dirs: { clientDir: string; serverDir: string },
): BuildPluginContext {
  return { root: config.root, mode: config.mode, config, ...dirs };
}
