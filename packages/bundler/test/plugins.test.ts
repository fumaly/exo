import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { BuildFailureError, buildProject, loadProjectConfig } from '../src/index';

const dirs: string[] = [];

afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

async function createProject(configSource: string): Promise<string> {
  const root = await mkdtemp(path.join(tmpdir(), 'jango-plugin-'));
  dirs.push(root);
  await mkdir(path.join(root, 'src/pages'), { recursive: true });
  await writeFile(
    path.join(root, 'src/pages/index.tsx'),
    [
      'export default function Home() {',
      '  return <main><h1>PLUGIN_ORIGINAL</h1></main>;',
      '}',
    ].join('\n'),
  );
  await writeFile(path.join(root, 'jango.config.ts'), configSource);
  return root;
}

describe('plugins', () => {
  it('runs config, transform and build lifecycle hooks', async () => {
    delete (globalThis as { __JANGO_PLUGIN_EVENTS__?: string[] }).__JANGO_PLUGIN_EVENTS__;
    const root = await createProject(`
const events = (globalThis.__JANGO_PLUGIN_EVENTS__ ??= []);
export default {
  plugins: [
    {
      name: 'test-plugin',
      config(config) {
        events.push('config');
        return { ...config, app: { name: 'Plugin App' } };
      },
      configResolved(config) {
        events.push('configResolved:' + config.app.name);
      },
      transform(code, id) {
        if (!id.endsWith('index.tsx')) return null;
        events.push('transform');
        return { code: code.replace('PLUGIN_ORIGINAL', 'PLUGIN_REPLACED') };
      },
      buildStart() {
        events.push('buildStart');
      },
      buildEnd(context) {
        events.push('buildEnd:' + context.success);
      },
    },
  ],
};
`);
    const { config } = await loadProjectConfig(root, 'production', {});
    expect(config.app.name).toBe('Plugin App');
    await buildProject(config);

    const events = (globalThis as { __JANGO_PLUGIN_EVENTS__?: string[] }).__JANGO_PLUGIN_EVENTS__;
    expect(events).toContain('config');
    expect(events).toContain('configResolved:Plugin App');
    expect(events).toContain('transform');
    expect(events).toContain('buildStart');
    expect(events).toContain('buildEnd:true');

    const server = await readFile(path.join(root, 'dist/server/entry.js'), 'utf8');
    expect(server).toContain('PLUGIN_REPLACED');
    expect(server).not.toContain('PLUGIN_ORIGINAL');
  }, 120_000);

  it('reports the plugin name when a transform fails', async () => {
    const root = await createProject(`
export default {
  plugins: [
    {
      name: 'broken-plugin',
      transform() {
        throw new Error('boom');
      },
    },
  ],
};
`);
    const { config } = await loadProjectConfig(root, 'production', {});
    const error = await buildProject(config).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(BuildFailureError);
    expect((error as BuildFailureError).formattedErrors.join('\n')).toMatch(/broken-plugin.*boom/s);
  }, 120_000);
});
