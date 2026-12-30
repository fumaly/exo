import { ConfigError, defineConfig, resolveConfig, validateUserConfig } from '@fumaly/jango-shared';
import { describe, expect, it } from 'vitest';

describe('validateUserConfig', () => {
  it('accepts an empty config', () => {
    expect(validateUserConfig({})).toEqual({});
  });

  it('accepts a full valid config', () => {
    const config = validateUserConfig({
      app: { name: 'My App', description: 'd' },
      server: { port: 3000, host: '0.0.0.0' },
      build: { outDir: 'dist', minify: false, sourcemap: true, target: 'esnext' },
      dev: { port: 4000, host: 'localhost', open: true },
      routes: { pagesDir: 'pages', appFile: 'app.tsx', notFoundFile: '404.tsx' },
    });
    expect(config.server?.port).toBe(3000);
    expect(config.dev?.open).toBe(true);
  });

  it('rejects unknown top-level keys with a helpful message', () => {
    expect(() => validateUserConfig({ servre: {} })).toThrowError(ConfigError);
    expect(() => validateUserConfig({ servre: {} })).toThrowError(/Unknown configuration key/);
  });

  it('rejects invalid ports', () => {
    expect(() => validateUserConfig({ server: { port: 99999 } })).toThrowError(
      /between 0 and 65535/,
    );
    expect(() => validateUserConfig({ server: { port: '3000' } })).toThrowError(ConfigError);
    expect(() => validateUserConfig({ server: { port: -1 } })).toThrowError(ConfigError);
    // port 0 is valid: it selects an ephemeral port
    expect(validateUserConfig({ server: { port: 0 } }).server?.port).toBe(0);
  });

  it('rejects invalid hosts', () => {
    expect(() => validateUserConfig({ server: { host: '' } })).toThrowError(/non-empty string/);
  });

  it('rejects absolute outDir paths', () => {
    expect(() => validateUserConfig({ build: { outDir: '/dist' } })).toThrowError(/relative/);
  });

  it('rejects outDir with traversal', () => {
    expect(() => validateUserConfig({ build: { outDir: '../out' } })).toThrowError(/\.\./);
  });

  it('rejects invalid build targets', () => {
    expect(() => validateUserConfig({ build: { target: 'es5' } })).toThrowError(
      /es2022" or "esnext/,
    );
  });

  it('rejects non-object sections', () => {
    expect(() => validateUserConfig({ app: 'My App' })).toThrowError(ConfigError);
  });
});

describe('resolveConfig', () => {
  const base = { root: '/project', mode: 'development' as const };

  it('fills in all defaults', () => {
    const config = resolveConfig({}, base);
    expect(config.server.port).toBe(3000);
    expect(config.server.host).toBe('localhost');
    expect(config.build.outDir).toBe('dist');
    expect(config.pagesDir).toBe('/project/src/pages');
    expect(config.appFile).toBe('/project/src/app.tsx');
    expect(config.build.minify).toBe(false); // development
  });

  it('production enables minification by default', () => {
    const config = resolveConfig({}, { root: '/project', mode: 'production' });
    expect(config.build.minify).toBe(true);
  });

  it('user config takes precedence over defaults', () => {
    const config = resolveConfig({ server: { port: 8080 } }, base);
    expect(config.server.port).toBe(8080);
    expect(config.dev.port).toBe(8080); // dev inherits server.port when unset
  });

  it('environment variables override user config', () => {
    const config = resolveConfig(
      { server: { port: 8080 } },
      { ...base, env: { JANGO_PORT: '9090' } },
    );
    expect(config.server.port).toBe(9090);
  });

  it('CLI flags override everything', () => {
    const config = resolveConfig(
      { server: { port: 8080 } },
      { ...base, env: { JANGO_PORT: '9090' }, overrides: { port: 7070 } },
    );
    expect(config.server.port).toBe(7070);
  });

  it('rejects a non-numeric JANGO_PORT', () => {
    expect(() => resolveConfig({}, { ...base, env: { JANGO_PORT: 'nope' } })).toThrowError(
      ConfigError,
    );
  });

  it('defineConfig is a typed identity', () => {
    const config = defineConfig({ app: { name: 'X' } });
    expect(config).toEqual({ app: { name: 'X' } });
  });
});
