/**
 * Redirect helpers for loaders, actions and middleware.
 *
 * ```ts
 * export async function loader() { redirect('/login'); }
 * ```
 *
 * The server turns the thrown value into an HTTP redirect; the client router
 * follows it with a client navigation.
 */
export class RedirectError extends Error {
  constructor(
    readonly location: string,
    readonly status: number = 303,
  ) {
    super(`Redirect to ${location}`);
    this.name = 'RedirectError';
  }
}

/** Throw a redirect. Never returns. */
export function redirect(location: string, status = 303): never {
  if (typeof location !== 'string' || location.length === 0) {
    throw new TypeError('[jango] redirect() requires a non-empty location.');
  }
  if (status < 300 || status > 399) {
    throw new TypeError(`[jango] redirect() status must be a 3xx code, received ${status}.`);
  }
  throw new RedirectError(location, status);
}

/** True when a thrown value is a redirect. */
export function isRedirect(error: unknown): error is RedirectError {
  return error instanceof RedirectError;
}
