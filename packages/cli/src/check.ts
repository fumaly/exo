/** `jango check`: validate configuration, routes and TypeScript types. */
import { spawn } from 'node:child_process';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { discoverActionModules, loadProjectConfig } from '@fumaly/jango-bundler';
import { discoverRoutes } from '@fumaly/jango-router/node';

export interface CheckOptions {
  /** Run `tsc --noEmit` when a tsconfig.json and local TypeScript exist. */
  types: boolean;
}

export async function runCheck(options: CheckOptions): Promise<void> {
  const root = process.cwd();
  const { config, file } = await loadProjectConfig(root, 'development', {});
  const { routes, notFoundRoute, notFoundComponentFile } = discoverRoutes({
    pagesDir: config.pagesDir,
    notFoundFile: config.notFoundFile,
  });
  const actions = discoverActionModules({ root, srcDir: config.srcDir });
  const pages = routes.filter((route) => route.kind === 'page');
  const api = routes.filter((route) => route.kind === 'api');

  console.log(`\n  Configuration: ${file ?? 'defaults (no jango.config.ts)'}  ok`);
  console.log(
    `  Routes: ${pages.length} page(s), ${api.length} API route(s), ${actions.length} action module(s)`,
  );
  if (notFoundRoute !== null || notFoundComponentFile !== null) {
    console.log('  Not found: configured');
  }
  if (routes.length === 0) {
    console.warn('  Warning: no routes found. Add src/pages/index.tsx.');
  }

  if (options.types) {
    const result = await typecheck(root);
    if (result === 'skipped') {
      console.log('  Types: skipped (no tsconfig.json or local typescript)');
    } else if (result !== 0) {
      throw new Error('TypeScript checks failed.');
    } else {
      console.log('  Types: ok');
    }
  }
  console.log('');
}

async function typecheck(root: string): Promise<number | 'skipped'> {
  if (!(await exists(path.join(root, 'tsconfig.json')))) {
    return 'skipped';
  }
  const candidates = [
    path.join(root, 'node_modules/typescript/bin/tsc'),
    path.join(root, 'node_modules/.bin/tsc'),
  ];
  let binary: string | null = null;
  for (const candidate of candidates) {
    if (await exists(candidate)) {
      binary = candidate;
      break;
    }
  }
  if (binary === null) {
    return 'skipped';
  }
  console.log('  Types: running tsc --noEmit...');
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [binary, '--noEmit', '-p', 'tsconfig.json'], {
      cwd: root,
      stdio: 'inherit',
    });
    child.on('exit', (code) => resolve(code ?? 1));
    child.on('error', reject);
  });
}

async function exists(target: string): Promise<boolean> {
  try {
    await stat(target);
    return true;
  } catch {
    return false;
  }
}
