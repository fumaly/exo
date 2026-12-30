/**
 * API route contract. API route modules live under `src/pages/api/` and
 * export named functions per HTTP method:
 *
 *   export async function GET({ params, query, request }) {
 *     return Response.json({ ok: true });
 *   }
 */
export type ApiMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'HEAD' | 'OPTIONS';

export const API_METHODS: readonly ApiMethod[] = [
  'GET',
  'POST',
  'PUT',
  'PATCH',
  'DELETE',
  'HEAD',
  'OPTIONS',
];

export interface ApiContext {
  /** Standard web Request. */
  request: Request;
  /** Request context: cookies, locals and matched params. */
  context: import('./context').JangoRequestContext;
  /** Dynamic route parameters, e.g. `{ id: "42" }` for `[id].ts`. */
  params: Record<string, string>;
  /** Parsed query string. */
  query: URLSearchParams;
  /** Full request URL. */
  url: URL;
}

export type ApiHandler = (ctx: ApiContext) => Response | Promise<Response>;

export interface ApiModule {
  GET?: ApiHandler;
  POST?: ApiHandler;
  PUT?: ApiHandler;
  PATCH?: ApiHandler;
  DELETE?: ApiHandler;
  HEAD?: ApiHandler;
  OPTIONS?: ApiHandler;
}

export class ApiRouteError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ApiRouteError';
  }
}

/**
 * Invoke the exported handler for the request method on an API module.
 * Produces 405 (with Allow) when the module does not export the method.
 */
export async function invokeApiModule(
  moduleName: string,
  module: ApiModule,
  method: string,
  ctx: ApiContext,
): Promise<Response> {
  const upper = method.toUpperCase();
  const handler = (module as Record<string, unknown>)[upper];

  const allow = API_METHODS.filter(
    (m) => typeof (module as Record<string, unknown>)[m] === 'function',
  );

  if (upper === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: { Allow: allow.length > 0 ? allow.join(', ') : 'OPTIONS' },
    });
  }

  if (typeof handler !== 'function') {
    return Response.json(
      { error: `Method ${upper} is not supported by this API route.` },
      { status: 405, headers: { Allow: allow.length > 0 ? allow.join(', ') : 'OPTIONS' } },
    );
  }

  let response: unknown;
  try {
    response = await (handler as ApiHandler)(ctx);
  } catch (error) {
    throw new ApiRouteError(
      `API handler ${upper} in ${moduleName} threw: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
  }

  if (!(response instanceof Response)) {
    throw new ApiRouteError(
      `API handler ${upper} in ${moduleName} must return a Response (use Response.json(...) or new Response(...)).`,
    );
  }
  return response as Response;
}
