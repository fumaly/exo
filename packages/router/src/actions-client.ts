/**
 * Browser-side invocation of server actions.
 *
 * Generated client stubs (see the compiler) call `invokeServerAction(id, args)`.
 * The id is a stable hash of the action module and export name; the server
 * implementation never ships to the browser.
 */
import { encodePayload } from '@fumaly/jango-shared';
import { getRouter, readCookie, readPayloadJson } from './client';

export interface ServerActionEndpointOptions {
  /** Default: `/_jango/actions`. */
  endpoint?: string;
  fetcher?: typeof fetch;
}

export class ServerActionError extends Error {
  constructor(
    message: string,
    readonly code: string | undefined,
    readonly status: number,
  ) {
    super(message);
    this.name = 'ServerActionError';
  }
}

/** Invoke a server action by its generated id. */
export async function invokeServerAction<T = unknown>(
  id: string,
  args: unknown[],
  options: ServerActionEndpointOptions = {},
): Promise<T> {
  const endpoint = `${options.endpoint ?? '/_jango/actions'}/${encodeURIComponent(id)}`;
  const fetcher = options.fetcher ?? ((...input) => fetch(...input));
  const csrfToken = readCookie('jango_csrf');
  const headers: Record<string, string> = {
    accept: 'application/json',
    ...(csrfToken !== null ? { 'x-jango-csrf': csrfToken } : {}),
  };

  let body: BodyInit;
  const first = args[0];
  if (first instanceof FormData) {
    body = first;
    headers['x-jango-action-kind'] = 'formdata';
  } else {
    headers['content-type'] = 'application/json';
    body = JSON.stringify({ args: encodePayload(args) });
  }

  const response = await fetcher(endpoint, {
    method: 'POST',
    body,
    headers,
    credentials: 'same-origin',
  });

  let payload: { result?: unknown; redirect?: string; error?: string; code?: string };
  try {
    payload = await readPayloadJson<typeof payload>(response);
  } catch {
    throw new ServerActionError(
      `Server action responded with status ${response.status} and a non-JSON body.`,
      undefined,
      response.status,
    );
  }

  if (!response.ok) {
    throw new ServerActionError(
      payload.error ?? `Server action failed with status ${response.status}.`,
      payload.code,
      response.status,
    );
  }
  if (payload.redirect !== undefined) {
    await getRouter()?.followRedirect(payload.redirect);
  }
  return payload.result as T;
}
