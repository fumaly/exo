/**
 * The jango development engine.
 *
 * - compiles all page entries in memory (no client files written to disk)
 * - rebuilds the SSR bundle into `.jango/dev/server-<n>.js` and hot-swaps the
 *   module without restarting the process
 * - serves client outputs, public files and dev endpoints
 * - pushes "reload" or error-overlay messages over a WebSocket
 *
 * jango v0.1.0 uses full page reloads on rebuild (no in-place HMR), which
 * this engine reports honestly to the browser.
 */

import { mkdir, rm, stat, writeFile } from 'node:fs/promises';
import * as http from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  formatEsbuildMessages,
  serverActionStubPlugin,
  serverOnlyGuardPlugin,
  stripServerExportsPlugin,
  virtualEntryPlugin,
  type WatchHandle,
  watchPaths,
} from '@fumaly/jango-compiler';
import type { PageRouteInfo, RouteInfo } from '@fumaly/jango-router';
import { discoverRoutes } from '@fumaly/jango-router/node';
import {
  DEFAULT_MAX_BODY_BYTES,
  nodeToWebRequest,
  RequestBodyTooLargeError,
  resolveStaticFile,
  sendWebResponse,
  staticFileResponse,
} from '@fumaly/jango-server';
import type { ResolvedConfig } from '@fumaly/jango-shared';
import * as esbuild from 'esbuild';
import { discoverActionModules, toActionStubMap } from './actions';
import { collectEsbuildErrors } from './build';
import { DEV_CLIENT_SCRIPT } from './dev-client';
import {
  type EntryOptions,
  generateClientEntry,
  generateServerEntry,
  type PageAssets,
  routeEntryName,
} from './entries';
import { frameworkTransformPlugin, runPluginHook } from './plugins';
import { jangoRuntimePlugin } from './runtime';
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
  const devDir = path.join(root, '.jango', 'dev');
  const outBase = path.join(root, '.jango', 'client');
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
  let notFoundComponentFile: string | null = null;
  let appFile: string | null = null;
  let middlewareFile: string | null = null;
  let actions: import('./actions').ActionModuleInfo[] = [];
  let structureSignature = '';
  let closed = false;
  let rebuilding = false;
  let pendingRebuild = false;

  const httpServer = http.createServer((req, res) => {
    void handleRequest(req, res);
  });
  httpServer.on('upgrade', (req, socket) => {
    const url = req.url ?? '/';
    if (url.startsWith('/__jango/dev')) {
      ws.handleUpgrade(req, socket);
    } else {
      socket.destroy();
    }
  });

  const start = async (): Promise<DevServerInfo> => {
    ({ routes, notFoundRoute, notFoundComponentFile } = discoverRoutes({
      pagesDir: config.pagesDir,
      notFoundFile: config.notFoundFile,
    }));
    if (routes.length === 0) {
      throw new Error(
        `[jango] No pages were found in ${config.pagesDir}. Create src/pages/index.tsx to get started.`,
      );
    }
    appFile = (await fileExists(config.appFile)) ? config.appFile : null;
    await refreshAuxiliaryInputs();

    await rm(devDir, { recursive: true, force: true });
    await mkdir(devDir, { recursive: true });

    const buildStart = Date.now();
    await createClientContext();
    await buildClientAndServer();
    const buildMs = Date.now() - buildStart;

    const listenHost = options.host ?? config.dev.host;
    const requestedPort = options.port ?? config.dev.port;
    const info = await listenWithFallback(httpServer, requestedPort, listenHost);
    await runPluginHook(config.plugins, 'devStart', {
      root,
      mode: config.mode,
      config,
      host: info.host,
      port: info.port,
      url: info.url,
    });

    watcher = watchPaths([config.srcDir], (events, files) => {
      void onFilesChanged(events, files);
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

  async function refreshAuxiliaryInputs(): Promise<void> {
    middlewareFile = (await fileExists(path.join(config.srcDir, 'middleware.ts')))
      ? path.join(config.srcDir, 'middleware.ts')
      : (await fileExists(path.join(config.srcDir, 'middleware.tsx')))
        ? path.join(config.srcDir, 'middleware.tsx')
        : null;
    actions = discoverActionModules({ root, srcDir: config.srcDir });
  }

  function allPageRoutes(): PageRouteInfo[] {
    return [...routes, ...(notFoundRoute !== null ? [notFoundRoute] : [])].filter(
      (route): route is PageRouteInfo => route.kind === 'page',
    );
  }

  function clientSourceFiles(): string[] {
    return allPageRoutes().flatMap((route) => [
      route.file,
      ...route.layouts,
      ...(route.errorFile !== null ? [route.errorFile] : []),
      ...(route.loadingFile !== null ? [route.loadingFile] : []),
      ...(route.notFoundFile !== null ? [route.notFoundFile] : []),
    ]);
  }

  async function createClientContextInner(): Promise<void> {
    clientVirtual = new Map();
    const pageRoutes = allPageRoutes().filter((route) => route.isNotFound !== true);
    const usedNames = new Set<string>();
    for (const page of pageRoutes) {
      let name = routeEntryName(page);
      while (usedNames.has(name)) {
        name = `${name}-${clientVirtual.size}`;
      }
      usedNames.add(name);
      clientVirtual.set(`jango-page-${name}`, {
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
      assetNames: 'assets/[name]',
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
        serverActionStubPlugin(toActionStubMap(actions)),
        stripServerExportsPlugin(clientSourceFiles()),
        serverOnlyGuardPlugin({ apiDir: path.join(config.pagesDir, 'api') }),
        jangoRuntimePlugin(),
        virtualEntryPlugin(clientVirtual),
        frameworkTransformPlugin(config.plugins),
      ],
    });
  }

  function devEntryOptions(pageAssets: Record<string, PageAssets> = {}): EntryOptions {
    return {
      appFile,
      routes: allPageRoutes().filter((route) => route.isNotFound !== true),
      apiRoutes: routes.filter((route) => route.kind === 'api'),
      notFoundRoute,
      notFoundComponentFile,
      actions,
      middlewareFile,
      mode: 'development',
      appName: config.app.name,
      appDescription: config.app.description,
      pageAssets,
      staleTime: config.data.staleTime,
      csp: config.security.csp,
      allowNoOrigin: config.security.allowNoOrigin,
      maxBodyBytes: config.server.bodyLimit,
    };
  }

  async function createServerContext(pageAssets: Record<string, PageAssets>): Promise<void> {
    // Recreate the client virtual entries so newly generated data (assets,
    // action stubs) is consistent with the server build.
    for (const [name, entry] of clientVirtual) {
      const route = allPageRoutes().find((page) => name === `jango-page-${routeEntryName(page)}`);
      if (route !== undefined) {
        entry.contents = generateClientEntry(route, devEntryOptions(pageAssets));
      }
    }
    serverVirtual = new Map();
    serverVirtual.set('jango-server', {
      contents: generateServerEntry(notFoundRoute, devEntryOptions(pageAssets), 'development'),
      loader: 'ts',
      resolveDir: root,
    });
    if (serverContext !== null) {
      await serverContext.dispose();
    }
    serverContext = await esbuild.context({
      entryPoints: ['jango-server'],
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
      plugins: [
        jangoRuntimePlugin(),
        virtualEntryPlugin(serverVirtual),
        frameworkTransformPlugin(config.plugins),
      ],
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
      throw new Error('[jango] Internal error: client build context missing.');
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
      throw new Error('[jango] Internal error: server build context missing.');
    }
    const result = await serverContext.rebuild();
    if (result.errors.length > 0) {
      throw new DevCompileError(formatEsbuildMessages(result.errors));
    }
    serverBundleGeneration += 1;
    const outFile = path.join(devDir, `server-${serverBundleGeneration}.js`);
    const output = result.outputFiles?.[0];
    if (output === undefined) {
      throw new Error('[jango] Internal error: server bundle produced no output.');
    }
    await writeFile(outFile, output.contents, 'utf8');
    const mod = (await import(pathToFileURL(outFile).href)) as {
      handler: (request: Request) => Promise<Response>;
    };
    if (typeof mod.handler !== 'function') {
      throw new Error('[jango] Internal error: dev server bundle did not export a handler.');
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
      const entryPath = `jango-page-${routeEntryName(page)}`;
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

  async function onFilesChanged(events: Set<string>, files: Set<string>): Promise<void> {
    if (closed) {
      return;
    }
    if (rebuilding) {
      pendingRebuild = true;
      return;
    }
    rebuilding = true;
    try {
      await refreshAuxiliaryInputs();
      ({ routes, notFoundRoute, notFoundComponentFile } = discoverRoutes({
        pagesDir: config.pagesDir,
        notFoundFile: config.notFoundFile,
      }));
      appFile = (await fileExists(config.appFile)) ? config.appFile : null;
      const signature = JSON.stringify([
        routes.map((route) => [
          route.kind,
          route.path,
          route.file,
          route.kind === 'page' ? route.layouts : [],
        ]),
        actions.map((module) => [module.relativeFile, module.exports.map((item) => item.id)]),
        middlewareFile,
        appFile,
        notFoundComponentFile,
      ]);
      const structural = events.has('rename') || signature !== structureSignature;
      structureSignature = signature;

      const cssOnly =
        !structural &&
        files.size > 0 &&
        [...files].every((file) => file.endsWith('.css')) &&
        [...events].every((event) => event === 'change');

      if (structural) {
        await createClientContext();
        await buildClientAndServer();
        ws.broadcast({ type: 'reload' });
        return;
      }
      if (cssOnly) {
        // CSS-only change: rebuild the client bundle and reload stylesheets
        // in place instead of throwing away application state.
        await rebuildClientOnly();
        ws.broadcast({ type: 'css' });
        return;
      }
      await buildClientAndServer();
      ws.broadcast({ type: 'reload' });
    } catch (error) {
      reportCompileError(error);
    } finally {
      rebuilding = false;
      if (pendingRebuild) {
        pendingRebuild = false;
        void onFilesChanged(new Set(['change']), new Set());
      }
    }
  }

  async function rebuildClientOnly(): Promise<void> {
    if (clientContext === null) {
      throw new Error('[jango] Internal error: client build context missing.');
    }
    const result = await clientContext.rebuild();
    if (result.errors.length > 0) {
      throw new DevCompileError(formatEsbuildMessages(result.errors));
    }
    updateInMemoryOutputs(result);
  }

  function reportCompileError(error: unknown): void {
    if (error instanceof DevCompileError) {
      console.error(`\n${error.formatted.join('\n')}\n`);
      ws.broadcast({ type: 'error', errors: error.formatted });
    } else {
      console.error('[jango] Rebuild failed:', error);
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

      if (req.method === 'GET' && pathname === '/__jango/dev-client.js') {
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
        res.end('jango dev server is still compiling. Try again in a moment.');
        return;
      }

      const request = await nodeToWebRequest(
        req,
        config.server.bodyLimit ?? DEFAULT_MAX_BODY_BYTES,
      );
      const response = await currentHandler(request);
      await sendWebResponse(res, response, req.method === 'HEAD');
    } catch (error) {
      if (error instanceof RequestBodyTooLargeError) {
        res.writeHead(413, { 'content-type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: error.message, status: 413 }));
        return;
      }
      console.error('[jango] Dev server request failed:', error);
      if (!res.headersSent) {
        res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
        res.end('jango dev server error. Check the terminal for details.');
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
    await runPluginHook(config.plugins, 'close');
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
    console.warn(`[jango] Port ${attemptPort} is in use, trying ${attemptPort + 1}...`);
    attemptPort += 1;
  }
  throw new Error(`[jango] Could not find an open port between ${port} and ${attemptPort}.`);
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
