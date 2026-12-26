/**
 * Typed configuration: user-facing schema, validation and resolution.
 * Shared by the CLI, bundler and server entry points.
 */

export interface AppConfig {
  /** Document title. Defaults to "<name> — @fumaly/exo". */
  name?: string;
  /** Meta description. */
  description?: string;
}

export interface ServerConfig {
  port?: number;
  host?: string;
}

export interface BuildConfig {
  outDir?: string;
  minify?: boolean;
  sourcemap?: boolean;
  target?: 'es2022' | 'esnext';
}

export interface DevConfig {
  port?: number;
  host?: string;
  open?: boolean;
}

export interface RoutesConfig {
  /** Pages directory, relative to `src`. Default: `pages`. */
  pagesDir?: string;
  /** App wrapper module, relative to `src`. Default: `app.tsx`. */
  appFile?: string;
  /** Not-found page, relative to the pages directory. Default: `404.tsx`. */
  notFoundFile?: string;
}

export interface UserConfig {
  app?: AppConfig;
  server?: ServerConfig;
  build?: BuildConfig;
  dev?: DevConfig;
  routes?: RoutesConfig;
}

export type ExoMode = 'development' | 'production';

export interface ResolvedConfig {
  mode: ExoMode;
  /** Absolute project root. */
  root: string;
  srcDir: string;
  pagesDir: string;
  appFile: string;
  notFoundFile: string;
  app: { name: string; description: string };
  server: { port: number; host: string };
  dev: { port: number; host: string; open: boolean };
  build: { outDir: string; minify: boolean; sourcemap: boolean; target: 'es2022' | 'esnext' };
}

export const DEFAULT_APP_NAME = 'exo Application';
export const DEFAULT_DEV_PORT = 3000;
export const DEFAULT_HOST = 'localhost';

/** Identity helper giving full type inference for `exo.config.ts`. */
export function defineConfig(config: UserConfig): UserConfig {
  return config;
}

/** A configuration validation error with a pointer to the offending field. */
export class ConfigError extends Error {
  readonly field: string;
  constructor(message: string, field: string) {
    super(message);
    this.name = 'ConfigError';
    this.field = field;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function checkPort(field: string, value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 65535) {
    throw new ConfigError(
      `${field} must be an integer between 0 and 65535, received ${JSON.stringify(value)}.`,
      field,
    );
  }
  return value;
}

function checkBool(field: string, value: unknown): boolean {
  if (typeof value !== 'boolean') {
    throw new ConfigError(`${field} must be a boolean, received ${JSON.stringify(value)}.`, field);
  }
  return value;
}

function checkHost(field: string, value: unknown): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new ConfigError(
      `${field} must be a non-empty string such as "localhost" or "0.0.0.0", received ${JSON.stringify(value)}.`,
      field,
    );
  }
  return value;
}

function checkOutDir(field: string, value: unknown): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new ConfigError(`${field} must be a non-empty directory name.`, field);
  }
  if (value.startsWith('/') || value.includes('\\')) {
    throw new ConfigError(`${field} must be a relative path, e.g. "dist".`, field);
  }
  if (value.split('/').includes('..')) {
    throw new ConfigError(`${field} must not contain ".." segments.`, field);
  }
  return value;
}

/**
 * Validate a raw parsed config value. Unknown top-level keys are rejected so
 * typos surface early instead of being silently ignored.
 */
export function validateUserConfig(raw: unknown, sourceLabel = 'exo.config.ts'): UserConfig {
  if (raw === undefined || raw === null) {
    return {};
  }
  if (!isRecord(raw)) {
    throw new ConfigError(
      `${sourceLabel} must export a configuration object, received ${typeof raw}.`,
      'config',
    );
  }
  const known: ReadonlyArray<keyof UserConfig> = ['app', 'server', 'build', 'dev', 'routes'];
  for (const key of Object.keys(raw)) {
    if (!known.includes(key as keyof UserConfig)) {
      throw new ConfigError(
        `Unknown configuration key "${key}". Valid keys: ${known.join(', ')}.`,
        key,
      );
    }
  }

  const config: UserConfig = {};
  if (raw.app !== undefined) {
    if (!isRecord(raw.app)) throw new ConfigError('app must be an object.', 'app');
    for (const key of Object.keys(raw.app)) {
      if (key !== 'name' && key !== 'description') {
        throw new ConfigError(
          `Unknown key "app.${key}". Valid keys: name, description.`,
          `app.${key}`,
        );
      }
    }
    if (raw.app.name !== undefined && typeof raw.app.name !== 'string') {
      throw new ConfigError('app.name must be a string.', 'app.name');
    }
    if (raw.app.description !== undefined && typeof raw.app.description !== 'string') {
      throw new ConfigError('app.description must be a string.', 'app.description');
    }
    config.app = {
      name: raw.app.name as string | undefined,
      description: raw.app.description as string | undefined,
    };
  }
  if (raw.server !== undefined) {
    if (!isRecord(raw.server)) throw new ConfigError('server must be an object.', 'server');
    if (raw.server.port !== undefined) checkPort('server.port', raw.server.port);
    if (raw.server.host !== undefined) checkHost('server.host', raw.server.host);
    config.server = {
      port: raw.server.port as number | undefined,
      host: raw.server.host as string | undefined,
    };
  }
  if (raw.build !== undefined) {
    if (!isRecord(raw.build)) throw new ConfigError('build must be an object.', 'build');
    if (raw.build.outDir !== undefined) checkOutDir('build.outDir', raw.build.outDir);
    if (raw.build.minify !== undefined) checkBool('build.minify', raw.build.minify);
    if (raw.build.sourcemap !== undefined) checkBool('build.sourcemap', raw.build.sourcemap);
    if (
      raw.build.target !== undefined &&
      raw.build.target !== 'es2022' &&
      raw.build.target !== 'esnext'
    ) {
      throw new ConfigError(
        `build.target must be "es2022" or "esnext", received ${JSON.stringify(raw.build.target)}.`,
        'build.target',
      );
    }
    config.build = {
      outDir: raw.build.outDir as string | undefined,
      minify: raw.build.minify as boolean | undefined,
      sourcemap: raw.build.sourcemap as boolean | undefined,
      target: raw.build.target as BuildConfig['target'],
    };
  }
  if (raw.dev !== undefined) {
    if (!isRecord(raw.dev)) throw new ConfigError('dev must be an object.', 'dev');
    if (raw.dev.port !== undefined) checkPort('dev.port', raw.dev.port);
    if (raw.dev.host !== undefined) checkHost('dev.host', raw.dev.host);
    if (raw.dev.open !== undefined) checkBool('dev.open', raw.dev.open);
    config.dev = {
      port: raw.dev.port as number | undefined,
      host: raw.dev.host as string | undefined,
      open: raw.dev.open as boolean | undefined,
    };
  }
  if (raw.routes !== undefined) {
    if (!isRecord(raw.routes)) throw new ConfigError('routes must be an object.', 'routes');
    for (const key of Object.keys(raw.routes)) {
      if (key !== 'pagesDir' && key !== 'appFile' && key !== 'notFoundFile') {
        throw new ConfigError(
          `Unknown key "routes.${key}". Valid keys: pagesDir, appFile, notFoundFile.`,
          `routes.${key}`,
        );
      }
      if (typeof (raw.routes as Record<string, unknown>)[key] !== 'string') {
        throw new ConfigError(`routes.${key} must be a string.`, `routes.${key}`);
      }
    }
    config.routes = raw.routes as RoutesConfig;
  }
  return config;
}

export interface ResolveConfigOptions {
  root: string;
  mode: ExoMode;
  /** Environment overrides (EXO_PORT / EXO_HOST). */
  env?: { EXO_PORT?: string; EXO_HOST?: string };
  /** CLI flag overrides, applied last. */
  overrides?: { port?: number; host?: string; open?: boolean; outDir?: string };
}

/**
 * Merge validated user config, environment variables, mode defaults and CLI
 * flags into the fully resolved configuration used across the framework.
 */
export function resolveConfig(user: UserConfig, options: ResolveConfigOptions): ResolvedConfig {
  const { root, mode } = options;
  const envPort = options.env?.EXO_PORT ? Number.parseInt(options.env.EXO_PORT, 10) : undefined;
  if (options.env?.EXO_PORT !== undefined && (envPort === undefined || Number.isNaN(envPort))) {
    throw new ConfigError(
      `EXO_PORT must be an integer, received ${JSON.stringify(options.env.EXO_PORT)}.`,
      'EXO_PORT',
    );
  }

  const serverPort = options.overrides?.port ?? envPort ?? user.server?.port ?? DEFAULT_DEV_PORT;
  const devPort =
    options.overrides?.port ?? envPort ?? user.dev?.port ?? user.server?.port ?? DEFAULT_DEV_PORT;
  const host =
    options.overrides?.host ??
    options.env?.EXO_HOST ??
    user.dev?.host ??
    user.server?.host ??
    DEFAULT_HOST;

  const outDir = options.overrides?.outDir ?? user.build?.outDir ?? 'dist';
  const sourcemap = user.build?.sourcemap ?? true;

  return {
    mode,
    root,
    srcDir: joinPath(root, 'src'),
    pagesDir: joinPath(root, 'src', user.routes?.pagesDir ?? 'pages'),
    appFile: joinPath(root, 'src', user.routes?.appFile ?? 'app.tsx'),
    notFoundFile: user.routes?.notFoundFile ?? '404.tsx',
    app: {
      name: user.app?.name ?? DEFAULT_APP_NAME,
      description: user.app?.description ?? '',
    },
    server: { port: checkPort('server.port', serverPort), host: checkHost('server.host', host) },
    dev: {
      port: checkPort('dev.port', devPort),
      host: checkHost('dev.host', host),
      open: options.overrides?.open ?? user.dev?.open ?? false,
    },
    build: {
      outDir: checkOutDir('build.outDir', outDir),
      minify: user.build?.minify ?? mode === 'production',
      sourcemap: checkBool('build.sourcemap', sourcemap),
      target: user.build?.target ?? 'es2022',
    },
  };
}

function joinPath(...parts: string[]): string {
  return parts.join('/').replace(/\/{2,}/g, '/');
}
