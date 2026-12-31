/**
 * Production build orchestration:
 *
 * dist/
 *   client/
 *     chunks/   per-page JS entries and shared chunks (content hashed)
 *     assets/   imported assets (images, fonts) and CSS
 *     manifest.json
 *   server/
 *     entry.js  self-contained production server (node dist/server/entry.js)
 *     entry.js.map
 *     manifest.json
 */

import { copyFile, mkdir, readdir, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  formatEsbuildMessages,
  serverActionStubPlugin,
  serverOnlyGuardPlugin,
  stripServerExportsPlugin,
  virtualEntryPlugin,
} from '@fumaly/jango-compiler';
import type { PageRouteInfo } from '@fumaly/jango-router';
import { discoverRoutes } from '@fumaly/jango-router/node';
import type { ResolvedConfig } from '@fumaly/jango-shared';
import * as esbuild from 'esbuild';
import { discoverActionModules, toActionStubMap } from './actions';
import {
  type EntryOptions,
  generateClientEntry,
  generateServerEntry,
  routeEntryName,
} from './entries';
import { buildContext, frameworkTransformPlugin, runPluginHook } from './plugins';
import { jangoRuntimePlugin } from './runtime';

export class BuildFailureError extends Error {
  constructor(readonly formattedErrors: string[]) {
    super(`Build failed with ${formattedErrors.length} error(s).`);
    this.name = 'BuildFailureError';
  }
}

export interface BuildOutput {
  path: string;
  bytes: number;
  kind: 'js' | 'css' | 'asset' | 'sourcemap' | 'copy' | 'manifest';
}

/** Route summary included in the build report and used by the adapters. */
export interface BuildRouteInfo {
  kind: 'page' | 'api';
  path: string;
  file: string;
  /** True when the route has dynamic parameters (`[id]`, `[...slug]`). */
  dynamic: boolean;
}

export interface BuildReport {
  outDir: string;
  clientDir: string;
  serverDir: string;
  /** Self-contained fetch handler bundle (dist/server/handler.js). */
  handlerFile: string;
  outputs: BuildOutput[];
  routes: BuildRouteInfo[];
  ms: number;
  warnings: string[];
}

const ASSET_LOADERS: Record<string, esbuild.Loader> = {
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
  '.eot': 'file',
  '.mp4': 'file',
  '.webm': 'file',
  '.mp3': 'file',
  '.wav': 'file',
};

export interface PageAssets {
  js: string | null;
  css: string[];
}

/** Run a production build for a Jango project. */
async function buildProjectInternal(config: ResolvedConfig): Promise<BuildReport> {
  const started = Date.now();
  const root = config.root;
  const outDir = path.resolve(root, config.build.outDir);
  const clientDir = path.join(outDir, 'client');
  const serverDir = path.join(outDir, 'server');

  const { routes, notFoundRoute, notFoundComponentFile } = discoverRoutes({
    pagesDir: config.pagesDir,
    notFoundFile: config.notFoundFile,
  });
  if (routes.length === 0) {
    throw new Error(
      `[jango] No pages were found in ${config.pagesDir}. Create src/pages/index.tsx to get started.`,
    );
  }

  const appFile = (await existsOrNull(config.appFile)) ? config.appFile : null;
  const middlewareFile =
    (await existsOrNull(path.join(config.srcDir, 'middleware.ts'))) ??
    (await existsOrNull(path.join(config.srcDir, 'middleware.tsx')));
  const actions = discoverActionModules({ root, srcDir: config.srcDir });
  const actionStubs = toActionStubMap(actions);
  const pageRoutes = routes.filter((route): route is PageRouteInfo => route.kind === 'page');
  const allPages: PageRouteInfo[] = [
    ...pageRoutes,
    ...(notFoundRoute !== null ? [notFoundRoute] : []),
  ];
  const clientSourceFiles = allPages.flatMap((route) => [
    route.file,
    ...route.layouts,
    ...(route.errorFile !== null ? [route.errorFile] : []),
    ...(route.loadingFile !== null ? [route.loadingFile] : []),
    ...(route.notFoundFile !== null ? [route.notFoundFile] : []),
  ]);

  const entryOptions: EntryOptions = {
    appFile,
    routes: pageRoutes,
    apiRoutes: routes.filter((route) => route.kind === 'api'),
    notFoundRoute,
    notFoundComponentFile,
    actions,
    middlewareFile,
    mode: 'production',
    appName: config.app.name,
    appDescription: config.app.description,
    pageAssets: {},
    staleTime: config.data.staleTime,
    csp: config.security.csp,
    allowNoOrigin: config.security.allowNoOrigin,
    maxBodyBytes: config.server.bodyLimit,
    streaming: config.server.streaming,
    trustProxy: config.server.trustProxy,
  };

  // ---- client build -------------------------------------------------------
  const virtual = new Map<
    string,
    { contents: string; loader: esbuild.Loader; resolveDir: string }
  >();
  const entryToRoute = new Map<string, PageRouteInfo>();
  const usedEntryNames = new Set<string>();
  for (const page of pageRoutes) {
    let name = routeEntryName(page);
    while (usedEntryNames.has(name)) {
      name = `${name}-${entryToRoute.size}`;
    }
    usedEntryNames.add(name);
    const entryPath = `jango-page-${name}`;
    virtual.set(entryPath, {
      contents: generateClientEntry(page, entryOptions),
      loader: 'ts',
      resolveDir: root,
    });
    entryToRoute.set(entryPath, page);
  }

  // Content hashes change whenever sources change, so a stale output
  // directory would otherwise accumulate unreferenced chunks forever.
  await rm(clientDir, { recursive: true, force: true });
  await rm(serverDir, { recursive: true, force: true });
  await mkdir(clientDir, { recursive: true });
  await mkdir(serverDir, { recursive: true });

  let clientResult: esbuild.BuildResult;
  try {
    clientResult = await esbuild.build({
      entryPoints: [...virtual.keys()],
      outdir: clientDir,
      bundle: true,
      splitting: true,
      format: 'esm',
      platform: 'browser',
      entryNames: 'chunks/[name]-[hash]',
      chunkNames: 'chunks/[name]-[hash]',
      assetNames: 'assets/[name]-[hash]',
      write: true,
      metafile: true,
      sourcemap: config.build.sourcemap ? 'external' : false,
      minify: config.build.minify,
      target: config.build.target,
      logLevel: 'silent',
      absWorkingDir: root,
      define: { 'process.env.NODE_ENV': '"production"' },
      loader: ASSET_LOADERS,
      plugins: [
        serverActionStubPlugin(actionStubs),
        stripServerExportsPlugin(clientSourceFiles),
        serverOnlyGuardPlugin({ apiDir: path.join(config.pagesDir, 'api') }),
        jangoRuntimePlugin(),
        virtualEntryPlugin(virtual),
        frameworkTransformPlugin(config.plugins),
      ],
    });
  } catch (error) {
    throw new BuildFailureError(collectEsbuildErrors(error));
  }

  if (clientResult.errors.length > 0) {
    throw new BuildFailureError(collectEsbuildErrors(null, clientResult));
  }

  // Map each route to its JS entry and CSS outputs via the metafile.
  const outputs = clientResult.metafile?.outputs ?? {};
  const pageAssets: Record<string, PageAssets> = {};
  for (const [entryPath, route] of entryToRoute) {
    const entryOutput = Object.entries(outputs).find(
      ([key, output]) => output.entryPoint?.endsWith(entryPath) && key.endsWith('.js'),
    );
    const jsUrl = entryOutput ? urlForClientOutput(root, entryOutput[0], clientDir) : null;
    const cssUrls = collectCss(entryOutput ? entryOutput[0] : null, outputs, root, clientDir);
    pageAssets[route.path] = { js: jsUrl, css: cssUrls };
  }

  // ---- server build -------------------------------------------------------
  const serverVirtual = new Map<
    string,
    { contents: string; loader: esbuild.Loader; resolveDir: string }
  >();
  const serverEntry = 'jango-server';
  serverVirtual.set(serverEntry, {
    contents: generateServerEntry(notFoundRoute, { ...entryOptions, pageAssets }, 'production'),
    loader: 'ts',
    resolveDir: root,
  });

  let serverResult: esbuild.BuildResult;
  try {
    serverResult = await esbuild.build(
      serverBuildOptions(config, root, serverDir, serverEntry, 'entry', serverVirtual),
    );
  } catch (error) {
    throw new BuildFailureError(collectEsbuildErrors(error));
  }
  if (serverResult.errors.length > 0) {
    throw new BuildFailureError(collectEsbuildErrors(null, serverResult));
  }

  // The serverless handler is the same request pipeline without the Node HTTP
  // listener. Deployment adapters wrap this bundle instead of rebuilding the
  // application for every platform.
  const handlerVirtual = new Map<
    string,
    { contents: string; loader: esbuild.Loader; resolveDir: string }
  >();
  const handlerEntry = 'jango-server-handler';
  handlerVirtual.set(handlerEntry, {
    contents: generateServerEntry(notFoundRoute, { ...entryOptions, pageAssets }, 'serverless'),
    loader: 'ts',
    resolveDir: root,
  });
  let handlerResult: esbuild.BuildResult;
  try {
    handlerResult = await esbuild.build(
      serverBuildOptions(config, root, serverDir, handlerEntry, 'handler', handlerVirtual),
    );
  } catch (error) {
    throw new BuildFailureError(collectEsbuildErrors(error));
  }
  if (handlerResult.errors.length > 0) {
    throw new BuildFailureError(collectEsbuildErrors(null, handlerResult));
  }
  const handlerFile = path.join(serverDir, 'handler.js');

  // ---- public directory ----------------------------------------------------
  const publicDir = path.join(root, 'public');
  const copied: BuildOutput[] = [];
  if (await isDirectory(publicDir)) {
    copied.push(...(await copyDir(publicDir, clientDir, root)));
  }

  // ---- manifests ------------------------------------------------------------
  const clientManifest = {
    version: 2,
    mode: 'production',
    pages: pageAssets,
    routes: routes.map((route) => ({
      kind: route.kind,
      path: route.path,
      segments: route.segments,
      file: relativeFile(root, route.file),
      layouts: route.kind === 'page' ? route.layouts.map((file) => relativeFile(root, file)) : [],
    })),
    actions: actions.flatMap((module) =>
      module.exports.map((exported) => ({
        id: exported.id,
        name: exported.name,
        file: module.relativeFile,
      })),
    ),
  };
  const serverManifest = {
    version: 2,
    mode: 'production',
    entry: 'entry.js',
    routes: routes.map((route) => ({
      kind: route.kind,
      path: route.path,
      segments: route.segments,
      file: relativeFile(root, route.file),
      layouts: route.kind === 'page' ? route.layouts.map((file) => relativeFile(root, file)) : [],
      error:
        route.kind === 'page' && route.errorFile !== null
          ? relativeFile(root, route.errorFile)
          : null,
      loading:
        route.kind === 'page' && route.loadingFile !== null
          ? relativeFile(root, route.loadingFile)
          : null,
    })),
    notFound: notFoundRoute !== null ? relativeFile(root, notFoundRoute.file) : null,
    actions: actions.flatMap((module) =>
      module.exports.map((exported) => ({
        id: exported.id,
        name: exported.name,
        file: module.relativeFile,
      })),
    ),
  };
  await writeFile(
    path.join(clientDir, 'manifest.json'),
    `${JSON.stringify(clientManifest, null, 2)}\n`,
    'utf8',
  );
  await writeFile(
    path.join(serverDir, 'manifest.json'),
    `${JSON.stringify(serverManifest, null, 2)}\n`,
    'utf8',
  );

  // ---- report ---------------------------------------------------------------
  const outputs2: BuildOutput[] = [];
  for (const [outPath, output] of Object.entries(outputs)) {
    const relative = path.relative(root, path.resolve(root, outPath));
    const kind: BuildOutput['kind'] = outPath.endsWith('.css')
      ? 'css'
      : outPath.endsWith('.js')
        ? 'js'
        : 'asset';
    outputs2.push({ path: relative, bytes: output.bytes, kind });
  }
  for (const [outPath, output] of Object.entries(serverResult.metafile?.outputs ?? {})) {
    const relative = path.relative(root, path.resolve(root, outPath));
    outputs2.push({
      path: relative,
      bytes: output.bytes,
      kind: outPath.endsWith('.map') ? 'sourcemap' : 'js',
    });
  }
  outputs2.push({
    path: path.relative(root, path.join(clientDir, 'manifest.json')),
    bytes: 0,
    kind: 'manifest',
  });
  outputs2.push({
    path: path.relative(root, path.join(serverDir, 'manifest.json')),
    bytes: 0,
    kind: 'manifest',
  });
  outputs2.push(...copied);

  const routeInfos: BuildRouteInfo[] = routes.map((route) => ({
    kind: route.kind,
    path: route.path,
    file: relativeFile(root, route.file),
    dynamic: route.segments.some((segment) => segment.startsWith(':')),
  }));
  const report: BuildReport = {
    outDir,
    clientDir,
    serverDir,
    handlerFile,
    outputs: outputs2,
    routes: routeInfos,
    ms: Date.now() - started,
    warnings: [
      ...formatEsbuildMessages(clientResult.warnings, 'Build warning'),
      ...formatEsbuildMessages(serverResult.warnings, 'Server build warning'),
      ...formatEsbuildMessages(handlerResult.warnings, 'Handler build warning'),
    ],
  };
  await verifyBuildArtifacts(report, pageAssets);
  return report;
}

function serverBuildOptions(
  config: ResolvedConfig,
  root: string,
  serverDir: string,
  entryPoint: string,
  entryName: string,
  virtual: Map<string, { contents: string; loader: esbuild.Loader; resolveDir: string }>,
): esbuild.BuildOptions {
  return {
    entryPoints: [entryPoint],
    outdir: serverDir,
    bundle: true,
    format: 'esm',
    platform: 'node',
    entryNames: entryName,
    write: true,
    metafile: true,
    sourcemap: config.build.sourcemap ? 'external' : false,
    minify: false,
    target: 'node22',
    logLevel: 'silent',
    absWorkingDir: root,
    define: { 'process.env.NODE_ENV': '"production"' },
    loader: { '.css': 'empty', ...ASSET_LOADERS },
    plugins: [
      jangoRuntimePlugin(),
      virtualEntryPlugin(virtual),
      frameworkTransformPlugin(config.plugins),
    ],
  };
}

/**
 * Fail the build when a required artifact is missing. A build that silently
 * omits the server entry, a page chunk or a CSS file breaks production in ways
 * that are hard to diagnose later, so these are hard errors.
 */
async function verifyBuildArtifacts(
  report: BuildReport,
  pageAssets: Record<string, PageAssets>,
): Promise<void> {
  const problems: string[] = [];
  const requireFile = async (file: string, label: string): Promise<void> => {
    try {
      const stats = await stat(file);
      if (stats.size === 0) {
        problems.push(`${label} is empty (${file}).`);
      }
    } catch {
      problems.push(`${label} is missing (${file}).`);
    }
  };

  await requireFile(path.join(report.serverDir, 'entry.js'), 'Production server entry');
  await requireFile(report.handlerFile, 'Serverless handler bundle');
  await requireFile(path.join(report.clientDir, 'manifest.json'), 'Client manifest');

  const hasClientJs = report.outputs.some(
    (output) => output.kind === 'js' && output.path.includes('/client/'),
  );
  if (!hasClientJs) {
    problems.push('No client JavaScript was emitted. Check that each page has a default export.');
  }

  for (const [routePath, assets] of Object.entries(pageAssets)) {
    if (assets.js !== null) {
      await requireFile(path.join(report.clientDir, assets.js), `Client entry for ${routePath}`);
    }
    for (const css of assets.css) {
      await requireFile(path.join(report.clientDir, css), `Stylesheet for ${routePath}`);
    }
  }

  if (problems.length > 0) {
    throw new BuildFailureError(problems.map((problem) => `[jango] ${problem}`));
  }
}

function urlForClientOutput(root: string, outPath: string, clientDir: string): string {
  const absolute = path.isAbsolute(outPath) ? outPath : path.resolve(root, outPath);
  return `/${path.relative(clientDir, absolute).split(path.sep).join('/')}`;
}

/**
 * All CSS outputs for an entry. esbuild attaches the entry's CSS bundle via
 * the `cssBundle` field of the entry's JS output (and via chunk imports).
 */
function collectCss(
  entryKey: string | null,
  outputs: esbuild.Metafile['outputs'],
  root: string,
  clientDir: string,
): string[] {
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
      css.add(urlForClientOutput(root, key, clientDir));
      continue;
    }
    if (output.cssBundle !== undefined) {
      css.add(urlForClientOutput(root, output.cssBundle, clientDir));
    }
    for (const imported of output.imports) {
      const resolved = path.isAbsolute(imported.path)
        ? path.relative(root, imported.path)
        : imported.path;
      queue.push(resolved);
    }
  }
  return [...css].sort();
}

export async function existsOrNull(target: string): Promise<string | null> {
  try {
    const stats = await stat(target);
    return stats.isFile() ? target : null;
  } catch {
    return null;
  }
}

async function isDirectory(target: string): Promise<boolean> {
  try {
    return (await stat(target)).isDirectory();
  } catch {
    return false;
  }
}

/** Collect esbuild errors from either a thrown failure or a result object. */
export function collectEsbuildErrors(error: unknown, fallback?: esbuild.BuildResult): string[] {
  const thrown = error as { errors?: esbuild.Message[]; message?: string } | null;
  const errors = thrown?.errors ?? fallback?.errors;
  if (errors === undefined || errors.length === 0) {
    return [String(thrown?.message ?? error ?? 'Build failed for an unknown reason.')];
  }
  return formatEsbuildMessages(
    errors.map((message) => ({
      text: enhanceErrorText(message.text),
      location: message.location,
    })),
  );
}

function enhanceErrorText(text: string): string {
  const unresolved =
    /Could not resolve "(node:[a-z:]+|fs|path|http|https|crypto|os|url|util|stream|zlib|buffer|events|child_process|net|dns|tls|readline|assert|querystring)"/.exec(
      text,
    );
  if (unresolved !== null) {
    return `${text} (Node.js built-in modules are server-only and cannot be imported in client code.)`;
  }
  return text;
}

async function copyDir(from: string, to: string, projectRoot: string): Promise<BuildOutput[]> {
  const copied: BuildOutput[] = [];
  await mkdir(to, { recursive: true });
  for (const entry of await readdir(from, { withFileTypes: true })) {
    const source = path.join(from, entry.name);
    const target = path.join(to, entry.name);
    if (entry.isDirectory()) {
      copied.push(...(await copyDir(source, target, projectRoot)));
    } else if (entry.isFile()) {
      await copyFile(source, target);
      const bytes = (await stat(source)).size;
      copied.push({ path: relativeFile(projectRoot, target), bytes, kind: 'copy' });
    }
  }
  return copied;
}

function relativeFile(root: string, file: string): string {
  return path.relative(root, file).split(path.sep).join('/');
}

/**
 * Build a project for production, running plugin lifecycle hooks around the
 * client and server bundles.
 */
export async function buildProject(config: ResolvedConfig): Promise<BuildReport> {
  const outDir = path.resolve(config.root, config.build.outDir);
  const context = buildContext(config, {
    clientDir: path.join(outDir, 'client'),
    serverDir: path.join(outDir, 'server'),
  });
  await runPluginHook(config.plugins, 'buildStart', context);
  let success = false;
  let failure: unknown;
  try {
    const report = await buildProjectInternal(config);
    success = true;
    return report;
  } catch (error) {
    failure = error;
    throw error;
  } finally {
    await runPluginHook(config.plugins, 'buildEnd', {
      ...context,
      success,
      error: failure,
    });
  }
}
