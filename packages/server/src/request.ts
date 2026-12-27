/**
 * Node <-> Web request/response conversion. The framework speaks the
 * standard Request/Response objects internally.
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream as NodeWebReadableStream } from 'node:stream/web';
import { RequestBodyTooLargeError } from './errors';

export const DEFAULT_MAX_BODY_BYTES = 1024 * 1024; // 1 MiB

/** Convert a Node.js request into a standard Request. */
export async function nodeToWebRequest(
  req: IncomingMessage,
  maxBodyBytes: number,
): Promise<Request> {
  const host = req.headers.host ?? 'localhost';
  const url = `http://${host}${req.url ?? '/'}`;
  const method = req.method ?? 'GET';

  const headers = new Headers();
  // rawHeaders preserves duplicates (e.g. set-cookie) and casing.
  for (let i = 0; i < req.rawHeaders.length; i += 2) {
    headers.append(req.rawHeaders[i] ?? '', req.rawHeaders[i + 1] ?? '');
  }

  if (method === 'GET' || method === 'HEAD') {
    return new Request(url, { method, headers });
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
    headers,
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

/**
 * Read a request body, enforcing `maxBytes`. Declared `content-length` is
 * checked before reading; chunked bodies are counted as they arrive.
 */
export async function readRequestBodyBytes(
  request: Request,
  maxBytes: number,
): Promise<Uint8Array> {
  const declared = Number.parseInt(request.headers.get('content-length') ?? '0', 10);
  if (Number.isFinite(declared) && declared > maxBytes) {
    throw new RequestBodyTooLargeError(maxBytes);
  }
  if (request.body === null) {
    return new Uint8Array();
  }
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }
    total += value.byteLength;
    if (total > maxBytes) {
      void reader.cancel();
      throw new RequestBodyTooLargeError(maxBytes);
    }
    chunks.push(value);
  }
  return new Uint8Array(Buffer.concat(chunks.map((chunk) => Buffer.from(chunk))));
}

/** Read a request body as UTF-8 text with a size limit. */
export async function readRequestBodyText(request: Request, maxBytes: number): Promise<string> {
  return Buffer.from(await readRequestBodyBytes(request, maxBytes)).toString('utf8');
}

/**
 * Parse a form submission with a size limit. The body is read (and counted)
 * before `FormData()` runs so a chunked upload cannot bypass the limit.
 */
export async function readRequestFormData(request: Request, maxBytes: number): Promise<FormData> {
  const bytes = await readRequestBodyBytes(request, maxBytes);
  const headers = new Headers(request.headers);
  // The body is re-encoded from the bytes we just read.
  headers.delete('content-length');
  headers.delete('content-encoding');
  const rebuilt = new Request(request.url, {
    method: request.method,
    headers,
    body: bytes.byteLength > 0 ? (bytes as unknown as BodyInit) : undefined,
  });
  return rebuilt.formData();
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
  for (const [key, value] of response.headers) {
    res.setHeader(key, value);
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
