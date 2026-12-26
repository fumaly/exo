/**
 * Project configuration loading: finds exo.config.ts, compiles it with
 * esbuild, validates the export and resolves it with env/flag overrides.
 */

import { stat, unlink } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  ConfigError,
  type ExoMode,
  type ResolvedConfig,
  resolveConfig,
  type UserConfig,
  validateUserConfig,
} from '@exo-js/shared';
import * as esbuild from 'esbuild';

const CONFIG_CANDIDATES = ['exo.config.ts', 'exo.config.mts', 'exo.config.js', 'exo.config.mjs'];

export interface ConfigFlagOverrides {
  port?: number;
  host?: string;
  open?: boolean;
  outDir?: string;
}

export interface LoadedConfig {
  /** Absolute path of the config file, or null when using defaults. */
  file: string | null;
  config: ResolvedConfig;
}

/** Load, validate and resolve the project configuration. */
export async function loadProjectConfig(
  root: string,
  mode: ExoMode,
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

  const label = configPath ?? 'defaults';
  const validated = validateUserConfig(user, label);
  const config = resolveConfig(validated, {
    root,
    mode,
    env: {
      EXO_PORT: process.env.EXO_PORT,
      EXO_HOST: process.env.EXO_HOST,
    },
    overrides,
  });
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
      `.exo.config.compiled-${process.pid}-${Date.now()}.mjs`,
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
