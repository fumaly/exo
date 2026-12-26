/**
 * The exo development engine.
 *
 * - compiles all page entries in memory (no client files written to disk)
 * - rebuilds the SSR bundle into `.exo/dev/server-<n>.js` and hot-swaps the
 *   module without restarting the process
 * - serves client outputs, public files and dev endpoints
 * - pushes "reload" or error-overlay messages over a WebSocket
 *
 * exo v0.1.0 uses full page reloads on rebuild (no in-place HMR), which
 * this engine reports honestly to the browser.
 */

import { mkdir, rm, stat, writeFile } from 'node:fs/promises';
import * as http from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  formatEsbuildMessages,
  serverOnlyGuardPlugin,
  virtualEntryPlugin,
  type WatchHandle,
  watchPaths,
} from '@exo-js/compiler';
import type { PageRouteInfo, RouteInfo } from '@exo-js/router';
import { discoverRoutes } from '@exo-js/router';
import {
  DEFAULT_MAX_BODY_BYTES,
  nodeToWebRequest,
  resolveStaticFile,
  sendWebResponse,
  staticFileResponse,
} from '@exo-js/server';
import type { ResolvedConfig } from '@exo-js/shared';
import * as esbuild from 'esbuild';
import { collectEsbuildErrors } from './build';
import { DEV_CLIENT_SCRIPT } from './dev-client';
import { generateClientEntry, generateDevServerEntry, routeEntryName } from './entries';
import { exoRuntimePlugin } from './runtime';
import { createDevSocketServer } from './ws';

export interface DevEngineOptions {
  config: ResolvedConfig;
  /** Override the port from the resolved config. */
  port?: number;
  host?: string;
}

export interface DevServerInfo {
  port: number;
  host: string;
  url: string;
  /** Milliseconds the initial build took. */
  buildMs: number;
}

export interface DevEngine {
  start(): Promise<DevServerInfo>;
  close(): Promise<void>;
}

interface InMemoryOutput {
  contents: Uint8Array;
  contentType: string;
}

type VirtualModules = Map<string, { contents: string; loader: esbuild.Loader; resolveDir: string }>;

export function createDevEngine(options: DevEngineOptions): DevEngine {
  const config = options.config;
  const root = config.root;
  const devDir = path.join(root, '.exo', 'dev');
  const outBase = path.join(root, '.exo', 'client');
  const publicDir = path.join(root, 'public');

  const inMemory = new Map<string, InMemoryOutput>();
  const ws = createDevSocketServer();
  let serverBundleGeneration = 0;
  let currentHandler: ((request: Request) => Promise<Response>) | null = null;
  let watcher: WatchHandle | null = null;
  let clientContext: esbuild.BuildContext | null = null;
  let serverContext: esbuild.BuildContext | null = null;
  let clientVirtual: VirtualModules = new Map();
  let serverVirtual: VirtualModules = new Map();
  let routes: RouteInfo[] = [];
  let notFoundRoute: PageRouteInfo | null = null;
  let appFile: string | null = null;
  let closed = false;
  let rebuilding = false;
  let pendingRebuild = false;

  const httpServer = http.createServer((req, res) => {
    void handleRequest(req, res);
  });
  httpServer.on('upgrade', (req, socket) => {
    const url = req.url ?? '/';
    if (url.startsWith('/__exo/dev')) {
      ws.handleUpgrade(req, socket);
    } else {
      socket.destroy();
    }
  });

  const start = async (): Promise<DevServerInfo> => {
    ({ routes, notFoundRoute } = discoverRoutes({
      pagesDir: config.pagesDir,
      notFoundFile: config.notFoundFile,
    }));
    if (routes.length === 0) {
      throw new Error(
        `[exo] No pages were found in ${config.pagesDir}. Create src/pages/index.tsx to get started.`,
      );
    }
    appFile = (await fileExists(config.appFile)) ? config.appFile : null;

    await rm(devDir, { recursive: true, force: true });
    await mkdir(devDir, { recursive: true });

    const buildStart = Date.now();
    await createClientContext();
    await buildClientAndServer();
    const buildMs = Date.now() - buildStart;

    const listenHost = options.host ?? config.dev.host;
    const requestedPort = options.port ?? config.dev.port;
    const info = await listenWithFallback(httpServer, requestedPort, listenHost);

    watcher = watchPaths([config.srcDir], (events) => {
      void onFilesChanged(events);
    });

    return { ...info, buildMs };
  };

  // ---------------------------------------------------------------------
  // Build management
  // ---------------------------------------------------------------------

  async function createClientContext(): Promise<void> {
    try {
      await createClientContextInner();
    } catch (error) {
      if (error instanceof DevCompileError) {
        throw error;
      }
      throw new DevCompileError(collectEsbuildErrors(error));
    }
  }

  async function createClientContextInner(): Promise<void> {
    const allPages: PageRouteInfo[] = [
      ...routes.filter((route): route is PageRouteInfo => route.kind === 'page'),
      ...(notFoundRoute !== null ? [notFoundRoute] : []),
    ];
    clientVirtual = new Map();
    for (const page of allPages) {
      clientVirtual.set(`exo-page-${routeEntryName(page)}`, {
        contents: generateClientEntry(page, devEntryOptions()),
        loader: 'ts',
        resolveDir: root,
      });
    }
    if (clientContext !== null) {
      await clientContext.dispose();
    }
    clientContext = await esbuild.context({
      entryPoints: [...clientVirtual.keys()],
      outdir: outBase,
      bundle: true,
      splitting: true,
      format: 'esm',
      platform: 'browser',
      entryNames: 'chunks/[name]',
      chunkNames: 'chunks/[name]-[hash]',
      assetNames: 'assets/[name]-[hash]',
      write: false,
      metafile: true,
      sourcemap: 'external',
      minify: false,
      target: 'es2022',
      logLevel: 'silent',
      absWorkingDir: root,
      define: { 'process.env.NODE_ENV': '"development"' },
      loader: ASSET_LOADERS_DEV,
      plugins: [
        serverOnlyGuardPlugin({ apiDir: path.join(config.pagesDir, 'api') }),
        exoRuntimePlugin(),
        virtualEntryPlugin(clientVirtual),
      ],
    });
  }

  function devEntryOptions(): {
    appFile: string | null;
    mode: 'development';
    appName: string;
    appDescription: string;
    pageAssets: Record<string, { js: string; css: string[] }>;
  } {
    return {
      appFile,
      mode: 'development',
      appName: config.app.name,
      appDescription: config.app.description,
      pageAssets: {},
    };
  }

  async function createServerContext(
    pageAssets: Record<string, { js: string; css: string[] }>,
  ): Promise<void> {
    serverVirtual = new Map();
    serverVirtual.set('exo-server', {
      contents: generateDevServerEntry(routes, notFoundRoute, {
        appFile,
        mode: 'development',
        appName: config.app.name,
        appDescription: config.app.description,
        pageAssets,
      }),
      loader: 'ts',
      resolveDir: root,
    });
    if (serverContext !== null) {
      await serverContext.dispose();
    }
    serverContext = await esbuild.context({
      entryPoints: ['exo-server'],
      outdir: devDir,
      bundle: true,
      format: 'esm',
      platform: 'node',
      entryNames: 'entry',
      write: false,
      metafile: true,
      sourcemap: 'inline',
      minify: false,
      target: 'node22',
      logLevel: 'silent',
      absWorkingDir: root,
      define: { 'process.env.NODE_ENV': '"development"' },
      loader: { '.css': 'empty', ...ASSET_LOADERS_DEV },
      plugins: [exoRuntimePlugin(), virtualEntryPlugin(serverVirtual)],
    });
  }

  /** Build the client bundle, update in-memory outputs, then rebuild + swap the SSR bundle. */
  async function buildClientAndServer(): Promise<void> {
    try {
      await buildClientAndServerInner();
    } catch (error) {
      if (error instanceof DevCompileError) {
        throw error;
      }
      throw new DevCompileError(collectEsbuildErrors(error));
    }
  }

  async function buildClientAndServerInner(): Promise<void> {
    if (clientContext === null) {
      throw new Error('[exo] Internal error: client build context missing.');
    }
    const clientResult = await clientContext.rebuild();
    if (clientResult.errors.length > 0) {
      throw new DevCompileError(formatEsbuildMessages(clientResult.errors));
    }
    updateInMemoryOutputs(clientResult);
    const pageAssets = computeDevAssets(clientResult);
    await createServerContext(pageAssets);
    await swapServerBundle();
  }

  async function swapServerBundle(): Promise<void> {
    if (serverContext === null) {
      throw new Error('[exo] Internal error: server build context missing.');
    }
    const result = await serverContext.rebuild();
    if (result.errors.length > 0) {
      throw new DevCompileError(formatEsbuildMessages(result.errors));
    }
    serverBundleGeneration += 1;
    const outFile = path.join(devDir, `server-${serverBundleGeneration}.js`);
    const output = result.outputFiles?.[0];
    if (output === undefined) {
      throw new Error('[exo] Internal error: server bundle produced no output.');
    }
    await writeFile(outFile, output.contents, 'utf8');
    const mod = (await import(pathToFileURL(outFile).href)) as {
      handler: (request: Request) => Promise<Response>;
    };
    if (typeof mod.handler !== 'function') {
      throw new Error('[exo] Internal error: dev server bundle did not export a handler.');
    }
    currentHandler = mod.handler;
    for (let i = 1; i < serverBundleGeneration; i++) {
      await rm(path.join(devDir, `server-${i}.js`), { force: true });
    }
  }

  function updateInMemoryOutputs(result: esbuild.BuildResult): void {
    inMemory.clear();
    for (const file of result.outputFiles ?? []) {
      const relative = path.relative(outBase, file.path).split(path.sep).join('/');
      inMemory.set(`/${relative}`, {
        contents: file.contents,
        contentType: contentTypeFor(relative),
      });
    }
  }

  function computeDevAssets(
    result: esbuild.BuildResult,
  ): Record<string, { js: string; css: string[] }> {
    const outputs = result.metafile?.outputs ?? {};
    const assets: Record<string, { js: string; css: string[] }> = {};
    const allPages: PageRouteInfo[] = [
      ...routes.filter((route): route is PageRouteInfo => route.kind === 'page'),
      ...(notFoundRoute !== null ? [notFoundRoute] : []),
    ];
    for (const page of allPages) {
      const entryPath = `exo-page-${routeEntryName(page)}`;
      const entryOutput = Object.entries(outputs).find(
        ([key, output]) => output.entryPoint?.endsWith(entryPath) && key.endsWith('.js'),
      );
      const jsUrl = entryOutput
        ? `/${path.relative(outBase, path.resolve(root, entryOutput[0])).split(path.sep).join('/')}`
        : `/chunks/${routeEntryName(page)}.js`;
      const cssUrls = collectCssUrls(entryOutput ? entryOutput[0] : null, outputs);
      assets[page.path] = { js: jsUrl, css: cssUrls };
    }
    return assets;
  }

  function collectCssUrls(entryKey: string | null, outputs: esbuild.Metafile['outputs']): string[] {
    if (entryKey === null) {
      return [];
    }
    const css = new Set<string>();
    const seen = new Set<string>();
    const queue: string[] = [entryKey];
    while (queue.length > 0) {
      const key = queue.shift()!;
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);
      const output = outputs[key];
      if (output === undefined) {
        continue;
      }
      if (key.endsWith('.css')) {
        css.add(`/${path.relative(outBase, path.resolve(root, key)).split(path.sep).join('/')}`);
        continue;
      }
      if (output.cssBundle !== undefined) {
        css.add(
          `/${path.relative(outBase, path.resolve(root, output.cssBundle)).split(path.sep).join('/')}`,
        );
      }
      for (const imported of output.imports) {
        queue.push(
          path.isAbsolute(imported.path) ? path.relative(root, imported.path) : imported.path,
        );
      }
    }
    return [...css].sort();
  }

  // ---------------------------------------------------------------------
  // Watching
  // ---------------------------------------------------------------------

  async function onFilesChanged(events: Set<string>): Promise<void> {
    if (closed) {
      return;
    }
    if (rebuilding) {
      pendingRebuild = true;
      return;
    }
    rebuilding = true;
    try {
      const previousCount = routes.length + (notFoundRoute !== null ? 1 : 0);
      ({ routes, notFoundRoute } = discoverRoutes({
        pagesDir: config.pagesDir,
        notFoundFile: config.notFoundFile,
      }));
      appFile = (await fileExists(config.appFile)) ? config.appFile : null;
      const routeCount = routes.length + (notFoundRoute !== null ? 1 : 0);
      const structural = events.has('rename') || routeCount !== previousCount;
      if (structural) {
        await createClientContext();
      }
      await buildClientAndServer();
      ws.broadcast({ type: 'reload' });
    } catch (error) {
      reportCompileError(error);
    } finally {
      rebuilding = false;
      if (pendingRebuild) {
        pendingRebuild = false;
        void onFilesChanged(new Set(['change']));
      }
    }
  }

  function reportCompileError(error: unknown): void {
    if (error instanceof DevCompileError) {
      console.error(`\n${error.formatted.join('\n')}\n`);
      ws.broadcast({ type: 'error', errors: error.formatted });
    } else {
      console.error('[exo] Rebuild failed:', error);
      ws.broadcast({ type: 'error', errors: [String(error)] });
    }
  }

  // ---------------------------------------------------------------------
  // HTTP handling
  // ---------------------------------------------------------------------

  async function handleRequest(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    try {
      const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
      const pathname = url.pathname;

      if (req.method === 'GET' && pathname === '/__exo/dev-client.js') {
        res.writeHead(200, {
          'content-type': 'text/javascript; charset=utf-8',
          'cache-control': 'no-store',
        });
        res.end(DEV_CLIENT_SCRIPT);
        return;
      }

      if (req.method === 'GET' || req.method === 'HEAD') {
        const output = inMemory.get(pathname);
        if (output !== undefined) {
          res.writeHead(200, {
            'content-type': output.contentType,
            'cache-control': 'no-store',
          });
          res.end(req.method === 'HEAD' ? undefined : output.contents);
          return;
        }
        if (await fileExists(publicDir)) {
          const file = await resolveStaticFile(publicDir, pathname);
          if (file !== null) {
            const response = staticFileResponse(file, pathname, req.method === 'HEAD');
            await sendWebResponse(res, response, req.method === 'HEAD');
            return;
          }
        }
      }

      if (currentHandler === null) {
        res.writeHead(503, { 'content-type': 'text/plain; charset=utf-8' });
        res.end('exo dev server is still compiling. Try again in a moment.');
        return;
      }

      const request = await nodeToWebRequest(req, DEFAULT_MAX_BODY_BYTES);
      const response = await currentHandler(request);
      await sendWebResponse(res, response, req.method === 'HEAD');
    } catch (error) {
      console.error('[exo] Dev server request failed:', error);
      if (!res.headersSent) {
        res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
        res.end('exo dev server error. Check the terminal for details.');
      } else {
        res.destroy();
      }
    }
  }

  async function close(): Promise<void> {
    closed = true;
    watcher?.close();
    ws.close();
    await clientContext?.dispose().catch(() => undefined);
    await serverContext?.dispose().catch(() => undefined);
    await rm(devDir, { recursive: true, force: true }).catch(() => undefined);
    await rm(outBase, { recursive: true, force: true }).catch(() => undefined);
    await new Promise<void>((resolve) => {
      httpServer.close(() => resolve());
      httpServer.closeAllConnections();
    });
  }

  return { start, close };
}

export class DevCompileError extends Error {
  constructor(readonly formatted: string[]) {
    super(`Compilation failed with ${formatted.length} error(s).`);
    this.name = 'DevCompileError';
  }
}

const ASSET_LOADERS_DEV: Record<string, esbuild.Loader> = {
  '.svg': 'file',
  '.png': 'file',
  '.jpg': 'file',
  '.jpeg': 'file',
  '.gif': 'file',
  '.webp': 'file',
  '.avif': 'file',
  '.ico': 'file',
  '.woff': 'file',
  '.woff2': 'file',
  '.ttf': 'file',
  '.otf': 'file',
  '.mp4': 'file',
  '.webm': 'file',
  '.mp3': 'file',
  '.wav': 'file',
};

async function fileExists(target: string): Promise<boolean> {
  try {
    await stat(target);
    return true;
  } catch {
    return false;
  }
}

function contentTypeFor(pathname: string): string {
  if (pathname.endsWith('.js')) {
    return 'text/javascript; charset=utf-8';
  }
  if (pathname.endsWith('.css')) {
    return 'text/css; charset=utf-8';
  }
  if (pathname.endsWith('.json') || pathname.endsWith('.map')) {
    return 'application/json; charset=utf-8';
  }
  if (pathname.endsWith('.svg')) {
    return 'image/svg+xml';
  }
  return 'application/octet-stream';
}

async function listenWithFallback(
  server: http.Server,
  port: number,
  host: string,
): Promise<Omit<DevServerInfo, 'buildMs'>> {
  let attemptPort = port;
  for (let attempt = 0; attempt < 100; attempt++) {
    const result = await tryListen(server, attemptPort, host);
    if (result !== null) {
      return result;
    }
    console.warn(`[exo] Port ${attemptPort} is in use, trying ${attemptPort + 1}...`);
    attemptPort += 1;
  }
  throw new Error(`[exo] Could not find an open port between ${port} and ${attemptPort}.`);
}

function tryListen(
  server: http.Server,
  port: number,
  host: string,
): Promise<Omit<DevServerInfo, 'buildMs'> | null> {
  return new Promise((resolve, reject) => {
    const onError = (error: NodeJS.ErrnoException): void => {
      cleanup();
      if (error.code === 'EADDRINUSE') {
        resolve(null);
      } else {
        reject(error);
      }
    };
    const onListening = (): void => {
      cleanup();
      const address = server.address();
      const actualPort = typeof address === 'object' && address !== null ? address.port : port;
      const displayHost = host === '0.0.0.0' || host === '::' ? 'localhost' : host;
      resolve({ port: actualPort, host, url: `http://${displayHost}:${actualPort}` });
    };
    const cleanup = (): void => {
      server.off('error', onError);
      server.off('listening', onListening);
    };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(port, host);
  });
}
