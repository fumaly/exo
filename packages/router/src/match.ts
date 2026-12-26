/** URL matching for discovered routes. */
import { normalizeUrlPath } from '@exo-js/shared';
import type { Routable } from './types';

export interface RouteMatch<T extends Routable = Routable> {
  record: T;
  params: Record<string, string>;
}

/** Split a URL pathname into decoded segments. */
export function splitPath(pathname: string): string[] {
  return normalizeUrlPath(pathname)
    .split('/')
    .filter((part) => part.length > 0)
    .map(decodeSegment);
}

function decodeSegment(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    throw new Error(`[exo] The URL segment "${segment}" contains an invalid percent-encoding.`);
  }
}

/**
 * Match a pathname against route records ordered by precedence.
 * Static segments win over dynamic ones (`/blog/new` beats `/blog/:slug`).
 */
export function matchRoute<T extends Routable>(
  routes: readonly T[],
  pathname: string,
): RouteMatch<T> | null {
  const parts = splitPath(pathname);
  for (const record of routes) {
    const match = matchSegments(record.segments, parts);
    if (match !== null) {
      return { record, params: match };
    }
  }
  return null;
}

/** Match decoded URL parts against a route's pattern segments. */
export function matchSegments(
  segments: readonly string[],
  parts: readonly string[],
): Record<string, string> | null {
  if (segments.length !== parts.length) {
    return null;
  }
  const params: Record<string, string> = {};
  for (let i = 0; i < segments.length; i++) {
    const pattern = segments[i];
    const part = parts[i];
    if (pattern === undefined || part === undefined) {
      return null;
    }
    if (pattern.startsWith(':')) {
      params[pattern.slice(1)] = part;
    } else if (pattern !== part) {
      return null;
    }
  }
  return params;
}

/**
 * Precedence: routes with more static segments first; static beats dynamic
 * within a position; ties broken deterministically by path.
 */
export function compareRoutePrecedence<T extends Routable>(a: T, b: T): number {
  const scoreA = routeScore(a);
  const scoreB = routeScore(b);
  if (scoreA !== scoreB) {
    return scoreB - scoreA;
  }
  for (let i = 0; i < a.segments.length; i++) {
    const segA = a.segments[i] ?? '';
    const segB = b.segments[i] ?? '';
    const dynA = segA.startsWith(':') ? 1 : 0;
    const dynB = segB.startsWith(':') ? 1 : 0;
    if (dynA !== dynB) {
      return dynA - dynB;
    }
  }
  return a.path < b.path ? -1 : a.path > b.path ? 1 : 0;
}

function routeScore(route: Routable): number {
  let score = 0;
  for (const segment of route.segments) {
    score += segment.startsWith(':') ? 1 : 2;
  }
  return score;
}
