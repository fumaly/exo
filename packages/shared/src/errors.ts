/**
 * Framework-neutral error types shared by the router, server and client.
 */

/** Signals "this resource does not exist"; rendered by the not-found boundary. */
export class NotFoundError extends Error {
  readonly status = 404;

  constructor(message = 'Not found') {
    super(message);
    this.name = 'NotFoundError';
  }
}

/**
 * Throw from a loader or action to render the not-found boundary with
 * status 404 instead of the route's error boundary.
 *
 * ```tsx
 * export const loader = ({ params }: LoaderContext) => {
 *   const post = posts.find((entry) => entry.slug === params.slug);
 *   if (!post) notFound(`No post named "${params.slug}"`);
 *   return post;
 * };
 * ```
 */
export function notFound(message?: string): never {
  throw new NotFoundError(message);
}

/** True when a thrown value is a not-found signal. */
export function isNotFound(error: unknown): error is NotFoundError {
  return error instanceof NotFoundError;
}
