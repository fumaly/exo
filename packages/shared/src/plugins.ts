/**
 * Minimal plugin API.
 *
 * Plugins are plain objects with a stable `name` and optional lifecycle
 * hooks. They participate in configuration, compilation, builds, the dev
 * server and server startup. Hooks run in declaration order, with
 * `enforce: 'pre'` plugins first and `enforce: 'post'` plugins last.
 */
import type { ResolvedConfig, UserConfig } from './config';

export type PluginEnforce = 'pre' | 'post';

export interface PluginContext {
  root: string;
  mode: 'development' | 'production';
  config: ResolvedConfig;
}

export interface BuildPluginContext extends PluginContext {
  clientDir: string;
  serverDir: string;
}

export interface BuildEndContext extends BuildPluginContext {
  success: boolean;
  error?: unknown;
}

export interface DevPluginContext extends PluginContext {
  host: string;
  port: number;
  url: string;
}

export interface ImportTransformResult {
  code: string;
  map?: string | null;
}

export type ImportTransformHook = (
  code: string,
  id: string,
) =>
  | ImportTransformResult
  | string
  | null
  | undefined
  | Promise<ImportTransformResult | string | null | undefined>;

export interface JangoPlugin {
  /** Stable plugin name, used in diagnostics and hook errors. */
  name: string;
  /** Run this plugin before (`pre`) or after (`post`) the default plugins. */
  enforce?: PluginEnforce;
  /** Adjust the user configuration before validation and resolution. */
  config?(config: UserConfig): UserConfig | undefined | Promise<UserConfig | undefined>;
  /** Receive the fully resolved configuration. */
  configResolved?(config: ResolvedConfig): void | Promise<void>;
  /** Rewrite project source before it is compiled (client and server). */
  transform?: ImportTransformHook;
  /** Called before a production build or a dev rebuild starts. */
  buildStart?(context: BuildPluginContext): void | Promise<void>;
  /** Called after a production build finishes (including on failure). */
  buildEnd?(context: BuildEndContext): void | Promise<void>;
  /** Called once the development server is listening. */
  devStart?(context: DevPluginContext): void | Promise<void>;
  /** Called once a production server is listening. */
  serverStart?(context: DevPluginContext): void | Promise<void>;
  /** Release resources when the process shuts down. */
  close?(): void | Promise<void>;
}

/** Identity helper giving full type inference for a plugin. */
export function definePlugin<P extends JangoPlugin>(plugin: P): P {
  return plugin;
}

/** Sort plugins by `enforce`, preserving declaration order within a group. */
export function orderPlugins(plugins: readonly JangoPlugin[]): JangoPlugin[] {
  const pre = plugins.filter((plugin) => plugin.enforce === 'pre');
  const normal = plugins.filter((plugin) => plugin.enforce === undefined);
  const post = plugins.filter((plugin) => plugin.enforce === 'post');
  return [...pre, ...normal, ...post];
}

/** Format a plugin hook failure with the plugin name and hook. */
export function pluginError(plugin: JangoPlugin, hook: string, error: unknown): Error {
  const message = error instanceof Error ? error.message : String(error);
  return new Error(`[jango] plugin "${plugin.name}" failed in ${hook}: ${message}`, {
    cause: error,
  });
}
