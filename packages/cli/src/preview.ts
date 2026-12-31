/** `jango preview`: build, then serve the production output locally. */
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { buildProject, loadProjectConfig, printBuildReport } from '@fumaly/jango-bundler';
import { runStart } from './start';

const DEFAULT_PREVIEW_PORT = 4173;

export interface PreviewOptions {
  port?: number;
  host?: string;
}

export async function runPreview(options: PreviewOptions): Promise<void> {
  const root = process.cwd();
  const { config } = await loadProjectConfig(root, 'production', {
    port: options.port ?? DEFAULT_PREVIEW_PORT,
    host: options.host,
  });

  console.log('[jango] Building the production bundle for preview...');
  const report = await buildProject(config);
  printBuildReport(report);

  const entry = path.resolve(root, config.build.outDir, 'server', 'entry.js');
  try {
    await stat(entry);
  } catch {
    throw new Error(`Preview build did not produce ${entry}.`);
  }

  console.log(`[jango] Previewing the production build on port ${config.server.port}.`);
  await runStart({ port: config.server.port, host: config.server.host });
}
