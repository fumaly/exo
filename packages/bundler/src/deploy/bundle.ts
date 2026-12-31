/**
 * Serverless bundling shared by the adapters.
 *
 * Adapters never re-implement the framework compiler: they take the
 * production handler bundle written by `jango build` and wrap it in the
 * platform entry signature with esbuild. The only platform-specific pieces
 * are the module format, the target platform and the runtime shims.
 */
import { mkdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import * as esbuild from 'esbuild';
import { jangoRuntimePlugin } from '../runtime';

export type BundlePlatform = 'node' | 'worker';

export interface BundleServerlessOptions {
  /** Project root (esbuild working directory and module resolution base). */
  root: string;
  /** Source of the platform entry module (must import the handler). */
  entrySource: string;
  /** Absolute output path. */
  outfile: string;
  platform: BundlePlatform;
  minify: boolean;
  sourcemap: boolean;
}

/**
 * Replace `node:fs` with a module that throws on use. Edge runtimes have no
 * filesystem; the handler only reaches that code when it is configured to
 * serve static files from disk, which edge adapters never do.
 */
function edgeFsStubPlugin(): esbuild.Plugin {
  const namespace = 'jango-edge-fs-stub';
  return {
    name: 'jango-edge-fs-stub',
    setup(build) {
      build.onResolve({ filter: /^node:fs(\/promises)?$/ }, () => ({
        path: 'fs',
        namespace,
      }));
      build.onLoad({ filter: /.*/, namespace }, () => ({
        contents: `
const unavailable = (name) => () => {
  throw new Error(
    'The filesystem is not available in this runtime. Edge deployments serve static assets through the platform, not node:fs.',
  );
};
export const createReadStream = unavailable('createReadStream');
export const stat = unavailable('stat');
export const readFile = unavailable('readFile');
export const readdir = unavailable('readdir');
export default { createReadStream, stat, readFile, readdir };
`,
        loader: 'js',
      }));
    },
  };
}

export async function bundleServerless(options: BundleServerlessOptions): Promise<number> {
  await mkdir(path.dirname(options.outfile), { recursive: true });
  const isWorker = options.platform === 'worker';
  const result = await esbuild.build({
    stdin: {
      contents: options.entrySource,
      resolveDir: options.root,
      sourcefile: isWorker ? 'jango-worker-entry.js' : 'jango-serverless-entry.js',
      loader: 'js',
    },
    outfile: options.outfile,
    bundle: true,
    format: 'esm',
    platform: isWorker ? 'neutral' : 'node',
    target: isWorker ? 'es2022' : 'node22',
    conditions: isWorker ? ['workerd', 'worker', 'browser'] : undefined,
    mainFields: isWorker ? ['module', 'main'] : undefined,
    minify: options.minify,
    sourcemap: options.sourcemap ? 'external' : false,
    logLevel: 'silent',
    absWorkingDir: options.root,
    define: { 'process.env.NODE_ENV': '"production"' },
    external: isWorker ? ['node:*', 'cloudflare:*'] : [],
    plugins: [jangoRuntimePlugin(), ...(isWorker ? [edgeFsStubPlugin()] : [])],
  });
  if (result.errors.length > 0) {
    const messages = result.errors.map((error) => error.text).join('\n');
    throw new Error(`[jango] Failed to bundle the serverless entry:\n${messages}`);
  }
  return (await stat(options.outfile)).size;
}

/** Write a JSON file with a trailing newline and return its byte length. */
export async function writeJson(target: string, value: unknown): Promise<number> {
  const contents = `${JSON.stringify(value, null, 2)}\n`;
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, contents, 'utf8');
  return Buffer.byteLength(contents);
}

/** Write a text file and return its byte length. */
export async function writeText(target: string, contents: string): Promise<number> {
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, contents, 'utf8');
  return Buffer.byteLength(contents);
}

/** Import a handler bundle produced by the build and return its fetch handler. */
export async function importHandler(
  handlerFile: string,
): Promise<(request: Request) => Promise<Response>> {
  const module = (await import(`${pathToFileURL(handlerFile).href}?t=${Date.now()}`)) as {
    handler?: unknown;
  };
  if (typeof module.handler !== 'function') {
    throw new Error(
      `[jango] ${handlerFile} does not export a request handler. Run "jango build" again.`,
    );
  }
  return module.handler as (request: Request) => Promise<Response>;
}
