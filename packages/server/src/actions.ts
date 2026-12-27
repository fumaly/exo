/**
 * Server actions.
 *
 * Action modules live under `src/actions/` (or use a top-level
 * `"use server"` directive). The compiler generates stable ids from the
 * module path and export name; client stubs post to `/_exo/actions/<id>`.
 *
 * Security:
 * - only POST is accepted
 * - same-origin is enforced (Origin/Referer)
 * - a double-submit CSRF token is required
 * - arguments are decoded with the typed payload decoder and size limited
 * - implementation modules are never part of the client bundle (enforced by
 *   the compiler and bundler)
 */

import { isRedirect } from '@fumaly/exo-router';
import {
  ACTION_KIND_HEADER,
  CSRF_COOKIE,
  decodePayload,
  type ExoMode,
  encodePayload,
  MAX_ACTION_ARGS,
  PayloadError,
} from '@fumaly/exo-shared';
import { ApiRouteError } from './api';
import type { CookieJar } from './cookies';
import { HttpError, RequestBodyTooLargeError } from './errors';
import { errorBody, json, publicErrorMessage, readSubmittedCsrf, validateCsrf } from './security';

export interface ActionDefinition {
  /** Export name inside the module. */
  exportName: string;
  load: () => Promise<Record<string, unknown>>;
}

export type ActionRegistry = Record<string, ActionDefinition>;

export interface InvokeActionOptions {
  registry: ActionRegistry;
  request: Request;
  cookies: CookieJar;
  mode: ExoMode;
  maxArgs?: number;
  /** Per-action authorization hook. Return false to reject with 403. */
  authorize?: (id: string, request: Request) => boolean | Promise<boolean>;
  /** Argument validation hook. Throw to reject with 400. */
  validate?: (id: string, args: unknown[]) => void | Promise<void>;
  onError?: (error: unknown, id: string, request: Request) => void;
}

async function readBodyWithLimit(request: Request, maxBytes: number): Promise<string> {
  const declared = Number.parseInt(request.headers.get('content-length') ?? '0', 10);
  if (Number.isFinite(declared) && declared > maxBytes) {
    throw new RequestBodyTooLargeError(maxBytes);
  }
  if (request.body === null) {
    return '';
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
  return Buffer.concat(chunks.map((chunk) => Buffer.from(chunk))).toString('utf8');
}

function actionErrorResponse(
  error: unknown,
  mode: ExoMode,
  id: string,
  options: InvokeActionOptions,
): Response {
  options.onError?.(error, id, options.request);
  if (isRedirect(error)) {
    return json({ redirect: error.location, status: error.status });
  }
  if (error instanceof HttpError) {
    return json(errorBody(error.message), { status: error.status });
  }
  if (error instanceof PayloadError) {
    return json(errorBody(error.message, 'INVALID_PAYLOAD'), { status: 400 });
  }
  if (error instanceof ApiRouteError) {
    return json(errorBody(error.message, 'ACTION_ERROR'), { status: 500 });
  }
  if (error instanceof RequestBodyTooLargeError) {
    return json(errorBody(error.message, 'BODY_TOO_LARGE'), { status: 413 });
  }
  console.error(`[exo] Server action "${id}" failed:`, error);
  return json(errorBody(publicErrorMessage(error, mode), 'ACTION_FAILED'), { status: 500 });
}

/** Invoke one server action by id and produce a JSON Response. */
export async function invokeActionById(
  id: string,
  options: InvokeActionOptions,
): Promise<Response> {
  const definition = options.registry[id];
  if (definition === undefined) {
    return json(errorBody('Unknown server action.', 'UNKNOWN_ACTION'), { status: 404 });
  }
  if (options.request.method.toUpperCase() !== 'POST') {
    return json(errorBody('Server actions require POST.', 'METHOD_NOT_ALLOWED'), {
      status: 405,
      headers: { Allow: 'POST' },
    });
  }

  const cookieToken = options.cookies.get(CSRF_COOKIE);
  if (cookieToken === undefined) {
    return json(errorBody('Missing CSRF cookie. Reload the page first.', 'CSRF_MISSING'), {
      status: 403,
    });
  }

  const contentType = options.request.headers.get('content-type') ?? '';
  const kind = options.request.headers.get(ACTION_KIND_HEADER);

  let args: unknown[] = [];
  let formData: FormData | null = null;

  try {
    if (kind === 'formdata' || contentType.startsWith('multipart/form-data')) {
      formData = await options.request.formData();
    } else {
      const text = await readBodyWithLimit(options.request, 1024 * 1024);
      if (text !== '') {
        let parsed: unknown;
        try {
          parsed = JSON.parse(text);
        } catch {
          throw new PayloadError('Action body is not valid JSON.');
        }
        const payload = parsed as { args?: unknown };
        const decoded = decodePayload(payload.args as never);
        if (!Array.isArray(decoded)) {
          throw new PayloadError('Action arguments must be an array.');
        }
        args = decoded;
      }
    }
  } catch (error) {
    return actionErrorResponse(error, options.mode, id, options);
  }

  if (args.length > (options.maxArgs ?? MAX_ACTION_ARGS)) {
    return json(errorBody('Too many action arguments.', 'TOO_MANY_ARGS'), { status: 400 });
  }

  const csrfFailure = validateCsrf(options.request, {
    token: cookieToken,
    submitted: readSubmittedCsrf(options.request, formData),
  });
  if (csrfFailure !== null) {
    return json(errorBody(csrfFailure, 'CSRF_FAILED'), { status: 403 });
  }

  try {
    if (options.validate !== undefined) {
      await options.validate(id, formData !== null ? [formData] : args);
    }
    if (options.authorize !== undefined) {
      const allowed = await options.authorize(id, options.request);
      if (allowed === false) {
        return json(errorBody('Not authorized.', 'UNAUTHORIZED'), { status: 403 });
      }
    }
    const module = await definition.load();
    const fn = module[definition.exportName];
    if (typeof fn !== 'function') {
      throw new Error(
        `Action "${id}" is registered as export "${definition.exportName}" but the module does not export a function with that name.`,
      );
    }
    const result =
      formData !== null
        ? await (fn as (input: FormData) => unknown)(formData)
        : await (fn as (...input: unknown[]) => unknown)(...args);
    return json({ result: encodePayload(result), status: 200 });
  } catch (error) {
    return actionErrorResponse(error, options.mode, id, options);
  }
}

/** Encode an action result payload (used by tests and tooling). */
export function encodeActionResult(result: unknown): string {
  return JSON.stringify({ result: encodePayload(result) });
}
