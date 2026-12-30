/**
 * Middleware: an ordered chain around the jango request handler.
 *
 * ```ts
 * export default defineMiddleware(async (ctx, next) => {
 *   const started = Date.now();
 *   const response = await next();
 *   console.log(ctx.request.method, ctx.url.pathname, Date.now() - started);
 *   return response;
 * });
 * ```
 *
 * A middleware can short-circuit (return a Response without calling `next()`)
 * or post-process the response. Errors thrown by middleware are handled by the
 * framework error pipeline.
 */
import type { CookieJar } from './cookies';

export interface MiddlewareContext {
  request: Request;
  url: URL;
  cookies: CookieJar;
  locals: Map<string, unknown>;
}

export type NextFunction = () => Promise<Response>;

export type Middleware = (
  context: MiddlewareContext,
  next: NextFunction,
) => Response | Promise<Response>;

/** Identity helper for typed middleware modules. */
export function defineMiddleware(middleware: Middleware): Middleware {
  if (typeof middleware !== 'function') {
    throw new TypeError('[jango] defineMiddleware() expects a function.');
  }
  return middleware;
}

/**
 * Compose middleware into a single function. The first middleware is the
 * outermost; the terminal handler runs last.
 */
export function composeMiddleware(
  middlewares: readonly Middleware[],
  terminal: (context: MiddlewareContext) => Promise<Response>,
): (context: MiddlewareContext) => Promise<Response> {
  return async (context: MiddlewareContext): Promise<Response> => {
    let index = -1;
    const dispatch = async (position: number): Promise<Response> => {
      if (position <= index) {
        throw new Error('[jango] next() was called more than once in a middleware.');
      }
      index = position;
      const middleware = middlewares[position];
      if (middleware === undefined) {
        return terminal(context);
      }
      return middleware(context, () => dispatch(position + 1));
    };
    return dispatch(0);
  };
}

/** True when a value is an array of middleware functions. */
export function isMiddlewareList(value: unknown): value is Middleware[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'function');
}
