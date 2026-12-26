/** `exo start` — run the production server from dist/server/entry.js. */
import { spawn } from 'node:child_process';
import { stat } from 'node:fs/promises';
import path from 'node:path';

export async function runStart(options: { port?: number; host?: string }): Promise<void> {
  const root = process.cwd();
  const entry = path.join(root, 'dist', 'server', 'entry.js');
  try {
    await stat(entry);
  } catch {
    throw new Error(
      `No production build found at ${entry}. Run "exo build" first, then "exo start".`,
    );
  }

  const env: NodeJS.ProcessEnv = { ...process.env };
  if (options.port !== undefined) {
    env.EXO_PORT = String(options.port);
  }
  if (options.host !== undefined) {
    env.EXO_HOST = options.host;
  }

  const child = spawn(process.execPath, [entry], { stdio: 'inherit', env, cwd: root });
  const forward = (signal: NodeJS.Signals): void => {
    child.kill(signal);
  };
  process.on('SIGINT', () => forward('SIGINT'));
  process.on('SIGTERM', () => forward('SIGTERM'));

  child.on('exit', (code, signal) => {
    if (signal !== null) {
      process.exit(0);
    }
    process.exit(code ?? 0);
  });

  await new Promise<never>(() => {});
}
