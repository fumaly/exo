/**
 * File-based route discovery.
 *
 * ```text
 * src/pages/index.tsx                 -> /
 * src/pages/about.tsx                 -> /about
 * src/pages/blog/index.tsx            -> /blog
 * src/pages/blog/[slug].tsx           -> /blog/:slug
 * src/pages/docs/[...path].tsx        -> /docs/*path
 * src/pages/shop/[[...path]].tsx      -> /shop/*path?
 * src/pages/(marketing)/layout.tsx    -> route group (not in the URL)
 * src/pages/dashboard/layout.tsx      -> layout for /dashboard/**
 * src/pages/dashboard/error.tsx       -> error boundary for /dashboard/**
 * src/pages/404.tsx                   -> not-found route
 * src/pages/api/users.ts              -> /api/users  (API route)
 * src/pages/api/users/[id].ts         -> /api/users/:id
 * ```
 *
 * Files and directories starting with `_` or `.` are not routes; they are
 * co-located modules.
 */
import { readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { normalizeUrlPath } from '@fumaly/jango-shared';
import { compareRoutePrecedence } from './match';
import { type PageRouteInfo, RouteConflictError, type RouteInfo } from './types';

const PAGE_EXTENSIONS = ['.tsx', '.ts'];
const ROUTE_GROUP = /^\((.+)\)$/;

export interface DiscoveryOptions {
  /** Absolute pages directory. */
  pagesDir: string;
  /** Legacy not-found file name inside the pages dir. Default: `404.tsx` */
  notFoundFile?: string;
}

export interface DiscoveryResult {
  routes: RouteInfo[];
  /** Legacy `404.tsx` route (full page route). */
  notFoundRoute: PageRouteInfo | null;
  /** Root `not-found.tsx` boundary component, rendered for unmatched URLs. */
  notFoundComponentFile: string | null;
}

interface DirectoryContext {
  layouts: string[];
  errorFile: string | null;
  loadingFile: string | null;
  notFoundFile: string | null;
  group: string | null;
}

/** Discover all routes synchronously (used by `jango dev`, `jango build`, `jango routes`). */
export function discoverRoutes(options: DiscoveryOptions): DiscoveryResult {
  const notFoundFile = options.notFoundFile ?? '404.tsx';
  const routes: RouteInfo[] = [];
  const notFound: PageRouteInfo[] = [];
  const seen = new Map<string, string>();
  let rootNotFoundComponent: string | null = null;

  if (!exists(options.pagesDir)) {
    return { routes, notFoundRoute: null, notFoundComponentFile: null };
  }

  const rootContext: DirectoryContext = {
    layouts: [],
    errorFile: null,
    loadingFile: null,
    notFoundFile: null,
    group: null,
  };

  walk(options.pagesDir, [], rootContext);

  const notFoundRoute = notFound.length > 0 ? { ...notFound[0]!, isNotFound: true } : null;
  routes.sort(compareRoutePrecedence);
  return { routes, notFoundRoute, notFoundComponentFile: rootNotFoundComponent };

  function walk(dir: string, segments: string[], context: DirectoryContext): void {
    const entries = readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
      a.name < b.name ? -1 : a.name > b.name ? 1 : 0,
    );

    let nextContext: DirectoryContext = context;
    const special: Record<string, string> = {};
    const isRoot = path.resolve(dir) === path.resolve(options.pagesDir);
    for (const entry of entries) {
      if (entry.isFile()) {
        const base = path.basename(entry.name, path.extname(entry.name));
        if (entry.name.endsWith('.tsx') || entry.name.endsWith('.ts')) {
          if (
            base === 'layout' ||
            base === 'error' ||
            base === 'loading' ||
            base === 'not-found' ||
            base === 'template'
          ) {
            special[base] = path.join(dir, entry.name);
          }
        }
      }
    }
    if (special.layout !== undefined) {
      nextContext = { ...nextContext, layouts: [...nextContext.layouts, special.layout] };
    }
    if (special.error !== undefined) {
      nextContext = { ...nextContext, errorFile: special.error };
    }
    if (special.loading !== undefined) {
      nextContext = { ...nextContext, loadingFile: special.loading };
    }
    if (special['not-found'] !== undefined) {
      nextContext = { ...nextContext, notFoundFile: special['not-found'] };
      if (isRoot) {
        rootNotFoundComponent = special['not-found']!;
      }
    }

    for (const entry of entries) {
      const name = entry.name;
      if (name.startsWith('.') || name.startsWith('_')) {
        continue;
      }
      const fullPath = path.join(dir, name);
      if (entry.isDirectory()) {
        walkDirectory(fullPath, name, segments, nextContext);
        continue;
      }
      const ext = path.extname(name);
      if (!PAGE_EXTENSIONS.includes(ext)) {
        continue;
      }
      const base = name.slice(0, -ext.length);
      if (base === '' || base.startsWith('_')) {
        continue;
      }
      if (
        base === 'layout' ||
        base === 'error' ||
        base === 'loading' ||
        base === 'not-found' ||
        base === 'template'
      ) {
        continue;
      }
      addRoute(fullPath, name, base, segments, nextContext);
    }
  }

  function walkDirectory(
    fullPath: string,
    name: string,
    segments: string[],
    context: DirectoryContext,
  ): void {
    const group = ROUTE_GROUP.exec(name);
    if (group !== null) {
      // Route groups do not contribute to the URL, but their layout applies.
      walk(fullPath, segments, { ...context, group: group[1] ?? null });
      return;
    }
    if (name === 'api' && segments.length === 0) {
      walkApiDirectory(fullPath);
      return;
    }
    walk(fullPath, [...segments, fileSegmentToPattern(name, name)], context);
  }

  function walkApiDirectory(dir: string): void {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const name = entry.name;
      if (name.startsWith('.') || name.startsWith('_')) {
        continue;
      }
      const fullPath = path.join(dir, name);
      if (entry.isDirectory()) {
        walkApiDirectory(fullPath);
        continue;
      }
      const ext = path.extname(name);
      if (!PAGE_EXTENSIONS.includes(ext)) {
        continue;
      }
      const base = name.slice(0, -ext.length);
      if (base === '' || base.startsWith('_')) {
        continue;
      }
      const relative = path.relative(options.pagesDir, fullPath);
      const { segments: apiSegments } = apiFileToSegments(relative);
      const routePath = `/${apiSegments.join('/')}`;
      register({ kind: 'api', path: routePath, segments: apiSegments, file: fullPath });
    }
  }

  function addRoute(
    fullPath: string,
    fileName: string,
    base: string,
    segments: string[],
    context: DirectoryContext,
  ): void {
    const relative = path.relative(options.pagesDir, fullPath);
    const routeSegments = [...segments];
    if (base !== 'index' && base !== '') {
      routeSegments.push(fileSegmentToPattern(base, fileName));
    }
    const routePath = routeSegments.length === 0 ? '/' : `/${routeSegments.join('/')}`;

    // The legacy root `404.tsx` is the not-found route.
    if (relative === notFoundFile) {
      notFound.push({
        kind: 'page',
        path: routePath,
        segments: routeSegments,
        file: fullPath,
        layouts: context.layouts,
        errorFile: context.errorFile,
        loadingFile: context.loadingFile,
        notFoundFile: context.notFoundFile,
        group: context.group,
      });
      return;
    }
    if (
      context.notFoundFile !== null &&
      path.resolve(context.notFoundFile) === path.resolve(fullPath)
    ) {
      // `not-found.tsx` is a boundary, not a route.
      return;
    }
    register({
      kind: 'page',
      path: routePath,
      segments: routeSegments,
      file: fullPath,
      layouts: [...context.layouts],
      errorFile: context.errorFile,
      loadingFile: context.loadingFile,
      notFoundFile: context.notFoundFile,
      group: context.group,
    });
  }

  function register(route: RouteInfo): void {
    const existing = seen.get(`${route.kind} ${route.path}`);
    if (existing !== undefined) {
      throw new RouteConflictError(route.path, existing, route.file);
    }
    seen.set(`${route.kind} ${route.path}`, route.file);
    routes.push(route);
  }
}

function exists(p: string): boolean {
  try {
    statSync(p);
    return true;
  } catch {
    return false;
  }
}

/** Convert a pages-relative API file path into pattern segments. */
export function apiFileToSegments(relativeFile: string): { segments: string[] } {
  const parts = relativeFile.split(path.sep).filter((part) => part.length > 0);
  const ext = path.extname(parts[parts.length - 1] ?? '');
  const base = (parts[parts.length - 1] ?? '').slice(0, -ext.length || undefined);
  const segments: string[] = [];
  for (let i = 0; i < parts.length - 1; i++) {
    segments.push(fileSegmentToPattern(parts[i]!, parts[i]!));
  }
  if (base !== 'index' && base !== '') {
    segments.push(fileSegmentToPattern(base, base));
  }
  return { segments };
}

/**
 * Convert a file path relative to the pages directory into pattern segments.
 * Any path containing an `api` directory segment becomes an API route.
 */
export function fileToSegments(relativeFile: string): {
  segments: string[];
  kind: 'page' | 'api';
} {
  const parts = relativeFile.split(path.sep).filter((part) => part.length > 0);
  const hasApi = parts.slice(0, -1).includes('api');
  const { segments } = apiFileToSegments(relativeFile);
  return { segments, kind: hasApi ? 'api' : 'page' };
}

const PARAM_NAME = /^[A-Za-z0-9_]+$/;

/** Convert one path segment (file or directory name) to a pattern segment. */
export function fileSegmentToPattern(segment: string, original: string): string {
  if (segment.startsWith('[[') && segment.endsWith(']]')) {
    const name = segment.slice(2, -2).trim();
    if (!name.startsWith('...') || name.length <= 3) {
      throw new Error(
        `[jango] Invalid optional catch-all segment "${original}": use [[...param]] with a parameter name.`,
      );
    }
    return validateCatchAll(name.slice(3), segment, true);
  }
  if (segment.startsWith('[...') && segment.endsWith(']')) {
    const name = segment.slice(4, -1).trim();
    return validateCatchAll(name, segment, false);
  }
  const dynamic = /^\[(.*)\]$/.exec(segment);
  if (dynamic !== null) {
    const name = dynamic[1]!.trim();
    if (name === '') {
      throw new Error(
        `[jango] Invalid dynamic route segment "${original}": the parameter name cannot be empty.`,
      );
    }
    if (name.startsWith('...')) {
      throw new Error(
        `[jango] Catch-all routes must use the "[...param]" form (or "[[...param]]" for optional).`,
      );
    }
    if (!PARAM_NAME.test(name)) {
      throw new Error(
        `[jango] Invalid dynamic route parameter "${name}": use letters, digits and underscores.`,
      );
    }
    return `:${name}`;
  }
  return segment;
}

function validateCatchAll(name: string, original: string, optional: boolean): string {
  if (name === '' || !PARAM_NAME.test(name)) {
    throw new Error(
      `[jango] Invalid catch-all segment "${original}": use letters, digits and underscores for the parameter name.`,
    );
  }
  return optional ? `*${name}?` : `*${name}`;
}

/** Human-readable route path for reports. */
export function displayPath(route: { path: string; kind: string }): string {
  return route.path;
}

export { normalizeUrlPath };
