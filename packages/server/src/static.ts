/**
 * Static file serving with path traversal protection.
 */
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { cacheControlFor, contentTypeFor } from './content-types';

export class PathTraversalError extends Error {
  constructor(readonly pathname: string) {
    super('Refusing to serve a path outside the static root.');
    this.name = 'PathTraversalError';
  }
}

/**
 * Resolve a URL pathname inside a static root, refusing traversal.
 * Returns null when the path does not point at an existing file.
 */
export async function resolveStaticFile(root: string, pathname: string): Promise<string | null> {
  if (pathname.includes('\0')) {
    throw new PathTraversalError(pathname);
  }
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  if (decoded.includes('\0')) {
    throw new PathTraversalError(pathname);
  }
  const resolved = path.resolve(root, `.${decoded}`);
  const rootWithSep = root.endsWith(path.sep) ? root : root + path.sep;
  if (resolved !== root && !resolved.startsWith(rootWithSep)) {
    throw new PathTraversalError(pathname);
  }
  try {
    const stats = await stat(resolved);
    if (!stats.isFile()) {
      return null;
    }
  } catch {
    return null;
  }
  return resolved;
}

/** Serve a file as a Response with content type and cache headers. */
export function staticFileResponse(filePath: string, pathname: string, isHead = false): Response {
  const contentType = contentTypeFor(filePath);
  const cacheControl = cacheControlFor(pathname);
  const headers = {
    'content-type': contentType,
    'cache-control': cacheControl,
    'x-content-type-options': 'nosniff',
  };
  if (isHead) {
    return new Response(null, { status: 200, headers });
  }
  const stream = Readable.toWeb(createReadStream(filePath)) as ReadableStream<Uint8Array>;
  return new Response(stream, { status: 200, headers });
}
