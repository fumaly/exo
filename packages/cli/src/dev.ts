/** `jango dev`: start the development server. */

import { spawn } from 'node:child_process';
import type { DevEngine } from '@fumaly/jango-bundler';
import { createDevEngine, loadProjectConfig } from '@fumaly/jango-bundler';

export interface DevCommandOptions {
  port?: number;
  host?: string;
  open?: boolean;
}

export async function runDev(options: DevCommandOptions): Promise<void> {
  const root = process.cwd();
  const { config, file } = await loadProjectConfig(root, 'development', {
    port: options.port,
    host: options.host,
    open: options.open,
  });

  const engine: DevEngine = createDevEngine({ config, port: options.port, host: options.host });

  let shuttingDown = false;
  const shutdown = (): void => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    console.log('\n[jango] Shutting down development server...');
    void engine.close().then(() => process.exit(0));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  try {
    const info = await engine.start();
    const configNote = file !== null ? '' : ' (no jango.config.ts found, using defaults)';
    console.log(`\n  jango.js dev server${configNote}`);
    console.log(`  ${'-'.repeat(40)}`);
    console.log(`  ➜  ${info.url}  (ready in ${info.buildMs}ms)`);
    console.log('  ➜  watching for file changes (full page reload on rebuild)');
    console.log('  ➜  press Ctrl+C to stop\n');
    if (options.open) {
      openBrowser(info.url);
    }
  } catch (error) {
    console.error('[jango] Failed to start the development server:');
    throw error;
  }

  // Keep the process alive.
  await new Promise<never>(() => {});
}

function openBrowser(url: string): void {
  const platform = process.platform;
  const command = platform === 'darwin' ? 'open' : platform === 'win32' ? 'start' : 'xdg-open';
  const child = spawn(command, [url], { stdio: 'ignore', detached: true });
  child.on('error', () => {
    console.warn(`[jango] Could not open a browser automatically. Open ${url} manually.`);
  });
  child.unref();
}
