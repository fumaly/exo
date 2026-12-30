/** `jango start`: run the production server from dist/server/entry.js. */
import { spawn } from 'node:child_process';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { loadProjectConfig, runPluginHook } from '@fumaly/jango-bundler';

export async function runStart(options: { port?: number; host?: string }): Promise<void> {
  const root = process.cwd();
  const { config } = await loadProjectConfig(root, 'production', {
    port: options.port,
    host: options.host,
  });
  const entry = path.join(root, config.build.outDir, 'server', 'entry.js');
  try {
    await stat(entry);
  } catch {
    throw new Error(
      `No production build found at ${entry}. Run "jango build" first, then "jango start".`,
    );
  }

  const env: NodeJS.ProcessEnv = { ...process.env };
  if (options.port !== undefined) {
    env.JANGO_PORT = String(options.port);
  }
  if (options.host !== undefined) {
    env.JANGO_HOST = options.host;
  }

  const host = options.host ?? config.server.host;
  const port = options.port ?? config.server.port;
  const child = spawn(process.execPath, [entry], { stdio: 'inherit', env, cwd: root });
  const probeHost = host === '0.0.0.0' || host === '::' ? '127.0.0.1' : host;
  const url = `http://${probeHost}:${port}`;
  child.on('spawn', () => {
    void waitForServer(url)
      .then(() =>
        runPluginHook(config.plugins, 'serverStart', {
          root,
          mode: 'production',
          config,
          host,
          port,
          url,
        }),
      )
      .catch((error: unknown) => {
        console.error(error instanceof Error ? error.message : String(error));
      });
  });
  const forward = (signal: NodeJS.Signals): void => {
    child.kill(signal);
  };
  process.on('SIGINT', () => forward('SIGINT'));
  process.on('SIGTERM', () => forward('SIGTERM'));

  child.on('exit', (code, signal) => {
    void runPluginHook(config.plugins, 'close').catch(() => undefined);
    if (signal !== null) {
      process.exit(0);
    }
    process.exit(code ?? 0);
  });

  await new Promise<never>(() => {});
}

async function waitForServer(url: string, attempts = 120): Promise<void> {
  let lastError: unknown = null;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      const response = await fetch(url);
      await response.body?.cancel();
      return;
    } catch (error) {
      lastError = error;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`[jango] production server did not respond at ${url}: ${String(lastError)}`);
}
