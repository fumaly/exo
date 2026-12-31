/**
 * Project configuration loading: finds jango.config.ts, compiles it with
 * esbuild, validates the export and resolves it with env/flag overrides.
 */

import { stat, unlink } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  ConfigError,
  type DeployTarget,
  type JangoMode,
  orderPlugins,
  pluginError,
  type ResolvedConfig,
  resolveConfig,
  type UserConfig,
  validateUserConfig,
} from '@fumaly/jango-shared';
import * as esbuild from 'esbuild';

const CONFIG_CANDIDATES = [
  'jango.config.ts',
  'jango.config.mts',
  'jango.config.js',
  'jango.config.mjs',
];

export interface ConfigFlagOverrides {
  port?: number;
  host?: string;
  open?: boolean;
  outDir?: string;
  deployTarget?: DeployTarget;
}

export interface LoadedConfig {
  /** Absolute path of the config file, or null when using defaults. */
  file: string | null;
  config: ResolvedConfig;
}

/** Load, validate and resolve the project configuration. */
export async function loadProjectConfig(
  root: string,
  mode: JangoMode,
  overrides: ConfigFlagOverrides = {},
): Promise<LoadedConfig> {
  let configPath: string | null = null;
  for (const candidate of CONFIG_CANDIDATES) {
    const full = path.join(root, candidate);
    if (await fileExists(full)) {
      configPath = full;
      break;
    }
  }

  let user: UserConfig = {};
  if (configPath !== null) {
    user = await importUserConfig(configPath);
  }

  // Plugins may adjust the configuration before validation; config() hooks
  // receive the raw user configuration and return a replacement or mutate it.
  for (const plugin of orderPlugins(Array.isArray(user.plugins) ? user.plugins : [])) {
    if (typeof plugin.config !== 'function') {
      continue;
    }
    try {
      const next = await plugin.config(user);
      if (next !== undefined) {
        user = next;
      }
    } catch (error) {
      throw pluginError(plugin, 'config', error);
    }
  }

  const label = configPath ?? 'defaults';
  const validated = validateUserConfig(user, label);
  const config = resolveConfig(validated, {
    root,
    mode,
    env: {
      JANGO_PORT: process.env.JANGO_PORT,
      JANGO_HOST: process.env.JANGO_HOST,
    },
    overrides,
  });
  for (const plugin of orderPlugins(config.plugins)) {
    if (typeof plugin.configResolved !== 'function') {
      continue;
    }
    try {
      await plugin.configResolved(config);
    } catch (error) {
      throw pluginError(plugin, 'configResolved', error);
    }
  }
  return { file: configPath, config };
}

async function importUserConfig(configPath: string): Promise<UserConfig> {
  const ext = path.extname(configPath);
  let imported: { default?: unknown };
  if (ext === '.ts' || ext === '.mts') {
    const source = await import('node:fs/promises').then((fs) => fs.readFile(configPath, 'utf8'));
    const result = esbuild.transformSync(source, {
      loader: 'ts',
      format: 'esm',
      target: 'node22',
      sourcefile: configPath,
    });
    const temp = path.join(
      path.dirname(configPath),
      `.jango.config.compiled-${process.pid}-${Date.now()}.mjs`,
    );
    try {
      await import('node:fs/promises').then((fs) => fs.writeFile(temp, result.code, 'utf8'));
      imported = (await import(pathToFileURL(temp).href)) as { default?: unknown };
    } finally {
      await unlink(temp).catch(() => undefined);
    }
  } else {
    imported = (await import(pathToFileURL(configPath).href)) as { default?: unknown };
  }

  const exported = imported.default;
  if (exported === undefined || exported === null) {
    throw new ConfigError(
      `${configPath} must have a default export. Use: export default defineConfig({ ... })`,
      configPath,
    );
  }
  return exported as UserConfig;
}

async function fileExists(target: string): Promise<boolean> {
  try {
    const stats = await stat(target);
    return stats.isFile();
  } catch {
    return false;
  }
}
