/**
 * Request body helpers that only use web-standard APIs, so they run in Node,
 * serverless functions and edge runtimes alike.
 */
import { RequestBodyTooLargeError } from './errors';

export const DEFAULT_MAX_BODY_BYTES = 1024 * 1024; // 1 MiB

function concatChunks(chunks: Uint8Array[], total: number): Uint8Array {
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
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
  return concatChunks(chunks, total);
}

/** Read a request body as UTF-8 text with a size limit. */
export async function readRequestBodyText(request: Request, maxBytes: number): Promise<string> {
  return new TextDecoder().decode(await readRequestBodyBytes(request, maxBytes));
}

/**
 * Parse a form submission with a size limit. The body is read (and counted)
 * before `FormData()` runs so a chunked upload cannot bypass the limit.
 */
export async function readRequestFormData(request: Request, maxBytes: number): Promise<FormData> {
  const bytes = await readRequestBodyBytes(request, maxBytes);
  const headers = new Headers(request.headers);
  headers.delete('content-length');
  headers.delete('content-encoding');
  const rebuilt = new Request(request.url, {
    method: request.method,
    headers,
    body: bytes.byteLength > 0 ? (bytes as unknown as BodyInit) : undefined,
  });
  return rebuilt.formData();
}
