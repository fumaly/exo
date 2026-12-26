/**
 * File-based route discovery. Walks `src/pages` and converts the file tree
 * into route infos:
 *
 *   src/pages/index.tsx          ->  /
 *   src/pages/about.tsx          ->  /about
 *   src/pages/blog/index.tsx     ->  /blog
 *   src/pages/blog/[slug].tsx    ->  /blog/:slug
 *   src/pages/api/users.ts       ->  /api/users   (API route)
 *   src/pages/api/users/[id].ts  ->  /api/users/:id
 *   src/pages/404.tsx            ->  not-found page
 */
import { readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { normalizeUrlPath } from '@exo-js/shared';
import { compareRoutePrecedence } from './match';
import { type PageRouteInfo, RouteConflictError, type RouteInfo } from './types';

const PAGE_EXTENSIONS = ['.tsx', '.ts'];

export interface DiscoveryOptions {
  /** Absolute pages directory. */
  pagesDir: string;
  /** File name (inside the pages dir) treated as the 404 page. Default: 404.tsx */
  notFoundFile?: string;
}

export interface DiscoveryResult {
  routes: RouteInfo[];
  notFoundRoute: PageRouteInfo | null;
}

/** Discover all routes synchronously (called by `exo dev`, `exo build`, `exo routes`). */
export function discoverRoutes(options: DiscoveryOptions): DiscoveryResult {
  const notFoundFile = options.notFoundFile ?? '404.tsx';
  const routes: RouteInfo[] = [];
  const notFound: PageRouteInfo[] = [];
  const seen = new Map<string, string>();

  if (!exists(options.pagesDir)) {
    return { routes, notFoundRoute: null };
  }

  walk(options.pagesDir, options.pagesDir, routes, notFound, seen);

  const notFoundRoute = notFound.length > 0 ? { ...notFound[0]!, isNotFound: true } : null;

  routes.sort(compareRoutePrecedence);
  return { routes, notFoundRoute };

  function walk(
    dir: string,
    pagesDir: string,
    out: RouteInfo[],
    nf: PageRouteInfo[],
    seenMap: Map<string, string>,
  ): void {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const name = entry.name;
      if (name.startsWith('.') || name.startsWith('_')) {
        continue; // hidden files and co-located modules are not routes
      }
      const fullPath = path.join(dir, name);
      if (entry.isDirectory()) {
        walk(fullPath, pagesDir, out, nf, seenMap);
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

      const relative = path.relative(pagesDir, fullPath);
      const { segments, kind } = fileToSegments(relative);
      const routePath = segments.length === 0 ? '/' : `/${segments.join('/')}`;

      if (kind === 'page' && relative === notFoundFile) {
        nf.push({ kind: 'page', path: routePath, segments, file: fullPath });
        continue;
      }

      const existing = seenMap.get(`${kind} ${routePath}`);
      if (existing !== undefined) {
        throw new RouteConflictError(routePath, existing, fullPath);
      }
      seenMap.set(`${kind} ${routePath}`, fullPath);

      if (kind === 'api') {
        out.push({ kind: 'api', path: routePath, segments, file: fullPath });
      } else {
        out.push({ kind: 'page', path: routePath, segments, file: fullPath });
      }
    }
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

/**
 * Convert a file path relative to the pages directory into pattern segments.
 * Any path containing an `api` directory segment becomes an API route.
 */
export function fileToSegments(relativeFile: string): {
  segments: string[];
  kind: 'page' | 'api';
} {
  const parts = relativeFile.split(path.sep).filter((part) => part.length > 0);
  const ext = path.extname(parts[parts.length - 1] ?? '');
  const base = (parts[parts.length - 1] ?? '').slice(0, -ext.length || undefined);

  let kind: 'page' | 'api' = 'page';
  const segments: string[] = [];
  for (let i = 0; i < parts.length - 1; i++) {
    const part = parts[i]!;
    if (part === 'api') {
      kind = 'api';
    }
    segments.push(fileSegmentToPattern(part));
  }
  if (base !== 'index' && base !== '') {
    segments.push(fileSegmentToPattern(base));
  }
  return { segments, kind };
}

function fileSegmentToPattern(segment: string): string {
  const dynamic = /^\[(.*)\]$/.exec(segment);
  if (dynamic) {
    const name = dynamic[1]!.trim();
    if (name === '') {
      throw new Error(
        `[exo] Invalid dynamic route segment "${segment}": the parameter name cannot be empty.`,
      );
    }
    if (name.startsWith('...')) {
      throw new Error(
        `[exo] Catch-all routes ("${segment}") are not supported in @fumaly/exo v0.1.0. Use a dynamic segment such as [slug] instead.`,
      );
    }
    if (!/^[A-Za-z0-9_]+$/.test(name)) {
      throw new Error(
        `[exo] Invalid dynamic route parameter "${name}": use letters, digits and underscores.`,
      );
    }
    return `:${name}`;
  }
  return segment;
}

/** Human-readable route path for reports. */
export function displayPath(route: { path: string; kind: string }): string {
  return route.kind === 'api' ? route.path : route.path;
}

export { normalizeUrlPath };
