/**
 * Node <-> Web request/response conversion. The framework speaks the
 * standard Request/Response objects internally.
 *
 * The body helpers live in `body.ts` because they are runtime-agnostic; this
 * module is Node-only and is never imported by the shared request handler.
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream as NodeWebReadableStream } from 'node:stream/web';
import {
  DEFAULT_MAX_BODY_BYTES,
  readRequestBodyBytes,
  readRequestBodyText,
  readRequestFormData,
} from './body';
import { RequestBodyTooLargeError } from './errors';

export { DEFAULT_MAX_BODY_BYTES, readRequestBodyBytes, readRequestBodyText, readRequestFormData };

export interface NodeRequestOptions {
  /** Trust `X-Forwarded-Host`/`X-Forwarded-Proto` from a reverse proxy. */
  trustProxy?: boolean;
}

function firstHeaderValue(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) {
    return value[0];
  }
  if (typeof value !== 'string') {
    return undefined;
  }
  const [first] = value.split(',');
  const trimmed = first?.trim();
  return trimmed === undefined || trimmed === '' ? undefined : trimmed;
}

/**
 * The public request URL for a Node request.
 *
 * `X-Forwarded-Proto` is always honoured because TLS usually terminates at a
 * proxy and the `Secure` cookie flag depends on the real scheme.
 * `X-Forwarded-Host` is only honoured with `trustProxy`, so a client cannot
 * spoof the host used for same-origin (CSRF) checks.
 */
function requestUrl(req: IncomingMessage, options: NodeRequestOptions): string {
  const raw = req.url ?? '/';
  if (raw.startsWith('http://') || raw.startsWith('https://')) {
    return raw;
  }
  const forwardedProto = firstHeaderValue(req.headers['x-forwarded-proto']);
  const socket = req.socket as { encrypted?: boolean } | undefined;
  const protocol =
    forwardedProto === 'https' || forwardedProto === 'http'
      ? forwardedProto
      : socket?.encrypted === true
        ? 'https'
        : 'http';
  const forwardedHost =
    options.trustProxy === true ? firstHeaderValue(req.headers['x-forwarded-host']) : undefined;
  const host = forwardedHost ?? req.headers.host ?? 'localhost';
  return `${protocol}://${host}${raw.startsWith('/') ? raw : `/${raw}`}`;
}

function requestHeaders(req: IncomingMessage): Headers {
  const headers = new Headers();
  if (Array.isArray(req.rawHeaders) && req.rawHeaders.length > 0) {
    // rawHeaders preserves duplicates (e.g. multiple cookie headers) and casing.
    for (let i = 0; i < req.rawHeaders.length; i += 2) {
      headers.append(req.rawHeaders[i] ?? '', req.rawHeaders[i + 1] ?? '');
    }
    return headers;
  }
  for (const [name, value] of Object.entries(req.headers)) {
    if (value === undefined) {
      continue;
    }
    if (Array.isArray(value)) {
      for (const entry of value) {
        headers.append(name, entry);
      }
    } else {
      headers.append(name, value);
    }
  }
  return headers;
}

/** Convert a Node.js request into a standard Request. */
export async function nodeToWebRequest(
  req: IncomingMessage,
  maxBodyBytes: number = DEFAULT_MAX_BODY_BYTES,
  options: NodeRequestOptions = {},
): Promise<Request> {
  const url = requestUrl(req, options);
  const method = (req.method ?? 'GET').toUpperCase();

  if (method === 'GET' || method === 'HEAD') {
    return new Request(url, { method, headers: requestHeaders(req) });
  }

  const declaredLength = Number.parseInt(String(req.headers['content-length'] ?? '0'), 10);
  if (Number.isFinite(declaredLength) && declaredLength > maxBodyBytes) {
    throw new RequestBodyTooLargeError(maxBodyBytes);
  }

  const body = await readBody(req, maxBodyBytes);
  // Uint8Array is a valid BodyInit; the DOM type union in some TS libs
  // requires a direct cast here.
  return new Request(url, {
    method,
    headers: requestHeaders(req),
    body: body.byteLength > 0 ? (body as unknown as BodyInit) : undefined,
  });
}

async function readBody(req: IncomingMessage, maxBodyBytes: number): Promise<Uint8Array> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    total += (chunk as Buffer).byteLength;
    if (total > maxBodyBytes) {
      throw new RequestBodyTooLargeError(maxBodyBytes);
    }
    chunks.push(chunk as Buffer);
  }
  return new Uint8Array(Buffer.concat(chunks));
}

/** Write a standard Response into a Node.js response. */
export async function sendWebResponse(
  res: ServerResponse,
  response: Response,
  isHead = false,
): Promise<void> {
  if (res.writableEnded) {
    return;
  }
  res.statusCode = response.status;
  if (response.type === 'error') {
    // A network error Response; surface as a 500.
    res.statusCode = 500;
    res.end();
    return;
  }
  const setCookies =
    typeof response.headers.getSetCookie === 'function' ? response.headers.getSetCookie() : [];
  for (const [key, value] of response.headers) {
    if (key.toLowerCase() === 'set-cookie') {
      continue;
    }
    res.setHeader(key, value);
  }
  if (setCookies.length > 0) {
    res.setHeader('set-cookie', setCookies);
  }
  if (!res.hasHeader('x-content-type-options')) {
    res.setHeader('x-content-type-options', 'nosniff');
  }
  if (isHead || response.status === 204 || response.status === 304) {
    res.end();
    return;
  }
  if (!response.body) {
    res.end();
    return;
  }
  try {
    const nodeStream = Readable.fromWeb(response.body as unknown as NodeWebReadableStream);
    await pipeline(nodeStream, res);
  } catch {
    // Client disconnect or stream failure; make sure the socket is released.
    res.destroy();
  }
}

/**
 * Adapt a fetch-style handler to the Node `(req, res)` signature. Used by the
 * Vercel function bundle and by custom Node servers.
 */
export function toNodeHandler(
  handler: (request: Request) => Promise<Response>,
  options: { maxBodyBytes?: number } & NodeRequestOptions = {},
): (req: IncomingMessage, res: ServerResponse) => Promise<void> {
  const maxBodyBytes = options.maxBodyBytes ?? DEFAULT_MAX_BODY_BYTES;
  return async (req, res): Promise<void> => {
    let request: Request;
    try {
      request = await nodeToWebRequest(req, maxBodyBytes, options);
    } catch (error) {
      if (!res.headersSent) {
        if (error instanceof RequestBodyTooLargeError) {
          res.statusCode = 413;
          res.setHeader('content-type', 'application/json; charset=utf-8');
          res.end(JSON.stringify({ error: error.message, status: 413 }));
          return;
        }
        res.statusCode = 400;
        res.setHeader('content-type', 'text/plain; charset=utf-8');
        res.end('Bad Request');
        return;
      }
      res.destroy();
      return;
    }
    try {
      const response = await handler(request);
      await sendWebResponse(res, response, request.method === 'HEAD');
    } catch (error) {
      console.error('[jango] Unhandled server error:', error);
      if (!res.headersSent) {
        res.statusCode = 500;
        res.setHeader('content-type', 'text/plain; charset=utf-8');
        res.end('Internal Server Error');
      } else {
        res.destroy();
      }
    }
  };
}
