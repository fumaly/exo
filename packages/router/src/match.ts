/** URL matching for discovered routes. */
import { normalizeUrlPath } from '@fumaly/jango-shared';
import type { Routable, RouteMatch, RouteParams } from './types';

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
    throw new Error(`[jango] The URL segment "${segment}" contains an invalid percent-encoding.`);
  }
}

/**
 * Match a pathname against route records ordered by precedence.
 * Static segments win over dynamic ones (`/blog/new` beats `/blog/:slug`),
 * dynamic segments beat catch-alls.
 */
export function matchRoute<T extends Routable>(
  routes: readonly T[],
  pathname: string,
): RouteMatch<T> | null {
  const parts = splitPath(pathname);
  for (const record of routes) {
    const params = matchSegments(record.segments, parts);
    if (params !== null) {
      return { record, params };
    }
  }
  return null;
}

/** Segment weight used for precedence: static > dynamic > catch-all > optional. */
function segmentWeight(segment: string): number {
  if (segment.startsWith(':')) {
    return 2;
  }
  if (segment.startsWith('*')) {
    return segment.endsWith('?') ? 0 : 1;
  }
  return 3;
}

/**
 * Match decoded URL parts against a route's pattern segments.
 * Catch-all patterns consume the remaining parts.
 */
export function matchSegments(
  segments: readonly string[],
  parts: readonly string[],
): RouteParams | null {
  const params: RouteParams = {};
  let index = 0;
  for (let i = 0; i < segments.length; i++) {
    const pattern = segments[i]!;
    if (pattern.startsWith('*')) {
      const optional = pattern.endsWith('?');
      const name = pattern.slice(1, optional ? -1 : undefined);
      const rest = parts.slice(index);
      if (rest.length === 0 && !optional) {
        return null;
      }
      params[name] = rest.join('/');
      index = parts.length;
      continue;
    }
    const part = parts[index];
    if (part === undefined) {
      return null;
    }
    if (pattern.startsWith(':')) {
      params[pattern.slice(1)] = part;
    } else if (pattern !== part) {
      return null;
    }
    index += 1;
  }
  if (index !== parts.length) {
    return null;
  }
  return params;
}

/**
 * Precedence: more static segments first; static beats dynamic beats
 * catch-all at the first differing position; ties broken deterministically.
 */
export function compareRoutePrecedence<T extends Routable>(a: T, b: T): number {
  const length = Math.min(a.segments.length, b.segments.length);
  for (let i = 0; i < length; i++) {
    const weightA = segmentWeight(a.segments[i]!);
    const weightB = segmentWeight(b.segments[i]!);
    if (weightA !== weightB) {
      return weightB - weightA;
    }
  }
  if (a.segments.length !== b.segments.length) {
    const extra = a.segments.length > b.segments.length ? a.segments : b.segments;
    const extraIsOptional = extra
      .slice(length)
      .every((segment) => segment.startsWith('*') && segment.endsWith('?'));
    if (extraIsOptional) {
      // `/docs` should beat `/docs/[[...path]]` for exactly `/docs`.
      return a.segments.length - b.segments.length;
    }
    return b.segments.length - a.segments.length;
  }
  return a.path < b.path ? -1 : a.path > b.path ? 1 : 0;
}

/** True when a route path pattern contains a catch-all segment. */
export function hasCatchAll(segments: readonly string[]): boolean {
  return segments.some((segment) => segment.startsWith('*'));
}
