import {
  loaderForExtension,
  serverOnlyGuardPlugin,
  transformSource,
  virtualEntryPlugin,
} from '@fumaly/exo-compiler';
import * as esbuild from 'esbuild';
import { describe, expect, it } from 'vitest';

describe('transformSource', () => {
  it('compiles TSX to JavaScript using the @fumaly/exo automatic JSX runtime', () => {
    const result = transformSource(
      "export default function App() {\n  return <div class='app'>hi</div>;\n}\n",
      { filename: 'App.tsx', mode: 'production', platform: 'browser' },
    );
    expect(result.code).toContain('@fumaly/exo/jsx-runtime');
    expect(result.code).not.toContain('<div');
    expect(result.code).toContain('jsx("div"');
  });

  it('uses the dev runtime in development mode', () => {
    const result = transformSource('export const A = () => <p>hi</p>;', {
      filename: 'A.tsx',
      mode: 'development',
      platform: 'browser',
    });
    expect(result.code).toContain('@fumaly/exo/jsx-dev-runtime');
    expect(result.code).toContain('jsxDEV');
  });

  it('compiles plain TypeScript', () => {
    const result = transformSource('export const x: number = 41 + 1;', {
      filename: 'mod.ts',
      mode: 'production',
      platform: 'node',
    });
    expect(result.code).toContain('const x = 41 + 1');
    expect(result.code).toContain('export {');
    expect(result.code).not.toContain('number');
  });

  it('produces a source map when requested', () => {
    const result = transformSource('export const y = 1;', {
      filename: 'y.ts',
      mode: 'production',
      platform: 'node',
      sourcemap: true,
    });
    expect(result.map).not.toBeNull();
    expect(JSON.parse(result.map ?? '{}')).toHaveProperty('sources');
  });

  it('reports syntax errors with positions', () => {
    expect(() =>
      transformSource('const = broken', {
        filename: 'bad.ts',
        mode: 'production',
        platform: 'node',
      }),
    ).toThrowError();
  });
});

describe('loaderForExtension', () => {
  it('maps extensions to loaders', () => {
    expect(loaderForExtension('.ts')).toBe('ts');
    expect(loaderForExtension('.tsx')).toBe('tsx');
    expect(loaderForExtension('.jsx')).toBe('jsx');
    expect(loaderForExtension('.css')).toBe('css');
    expect(loaderForExtension('.png')).toBeNull();
  });
});

describe('serverOnlyGuardPlugin', () => {
  async function buildWithClient(
    plugin: esbuild.Plugin,
    stdin: string,
    resolveDir = process.cwd(),
  ): Promise<string[]> {
    try {
      const result = await esbuild.build({
        stdin: { contents: stdin, resolveDir, loader: 'ts' },
        bundle: true,
        write: false,
        platform: 'browser',
        format: 'esm',
        logLevel: 'silent',
        plugins: [plugin],
      });
      return result.errors.map((error) => error.text);
    } catch (error) {
      const thrown = error as { errors?: esbuild.Message[] };
      if (thrown.errors !== undefined) {
        return thrown.errors.map((message) => message.text);
      }
      return [String(error)];
    }
  }

  it('blocks node: imports in client bundles', async () => {
    const errors = await buildWithClient(
      serverOnlyGuardPlugin({}),
      "import { readFileSync } from 'node:fs';\nreadFileSync;",
    );
    expect(errors.join('\n')).toContain('node:fs');
  });

  it('blocks bare node builtin imports in client bundles', async () => {
    const errors = await buildWithClient(
      serverOnlyGuardPlugin({}),
      "import path from 'path';\npath;",
    );
    expect(errors.join('\n')).toContain('Cannot import Node.js module');
  });

  it('blocks @fumaly/exo/server imports in client bundles', async () => {
    const errors = await buildWithClient(
      serverOnlyGuardPlugin({}),
      "import { createServer } from '@fumaly/exo/server';\ncreateServer;",
    );
    expect(errors.join('\n')).toContain('server-only');
  });

  it('does not interfere with node platform builds', async () => {
    const result = await esbuild.build({
      stdin: {
        contents: "import { join } from 'node:path';\nexport const p = join('a', 'b');",
        resolveDir: process.cwd(),
        loader: 'ts',
      },
      bundle: true,
      write: false,
      platform: 'node',
      format: 'esm',
      logLevel: 'silent',
      plugins: [serverOnlyGuardPlugin({})],
    });
    expect(result.errors).toHaveLength(0);
    expect(result.outputFiles?.[0]?.text).toContain('join');
  });

  it('blocks API route modules from client bundles', async () => {
    const apiDir = '/virtual/pages/api';
    const errors = await buildWithClient(
      serverOnlyGuardPlugin({ apiDir }),
      "import { GET } from './pages/api/users.ts';\nGET;",
      '/virtual',
    );
    expect(errors.join('\n')).toContain('API route modules are server-only');
  });
});

describe('virtualEntryPlugin', () => {
  it('provides generated modules to the bundler', async () => {
    const modules = new Map([
      [
        'exo-page-test',
        { contents: 'export const value = 42;', loader: 'ts' as const, resolveDir: process.cwd() },
      ],
    ]);
    const result = await esbuild.build({
      entryPoints: ['exo-page-test'],
      bundle: true,
      write: false,
      format: 'esm',
      logLevel: 'silent',
      plugins: [virtualEntryPlugin(modules)],
    });
    expect(result.errors).toHaveLength(0);
    expect(result.outputFiles?.[0]?.text).toContain('42');
  });

  it('fails for unknown virtual modules', async () => {
    let message = '';
    try {
      await esbuild.build({
        entryPoints: ['exo-page-missing'],
        bundle: true,
        write: false,
        format: 'esm',
        logLevel: 'silent',
        plugins: [virtualEntryPlugin(new Map())],
      });
    } catch (error) {
      const thrown = error as { errors?: esbuild.Message[] };
      message = (thrown.errors ?? [{ text: String(error) }]).map((e) => e.text).join('\n');
    }
    expect(message).toContain('Unknown virtual module');
  });
});
