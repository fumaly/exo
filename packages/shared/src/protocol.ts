/** Protocol constants shared by the server, client router and compiler. */

export const CSRF_COOKIE = 'exo_csrf';
export const CSRF_HEADER = 'x-exo-csrf';
export const CSRF_FIELD = '__exo_csrf';
export const DATA_HEADER = 'x-exo-data';
export const ACTION_HEADER = 'x-exo-action';
export const ACTION_KIND_HEADER = 'x-exo-action-kind';

export const DATA_ENDPOINT = '/_exo/data';
export const ACTION_ENDPOINT = '/_exo/actions';

/** Global script globals used to hand SSR state to the client entry. */
export const DATA_GLOBAL = '__EXO_DATA__';
export const ROUTE_GLOBAL = '__EXO_ROUTE__';
export const ACTION_GLOBAL = '__EXO_ACTION__';

/** Response header telling the client router a redirect should be followed. */
export const REDIRECT_HEADER = 'x-exo-redirect';

/** Maximum request body size for JSON/action/API requests (bytes). */
export const DEFAULT_MAX_ACTION_BYTES = 1024 * 1024;

/** Maximum number of action arguments accepted from the client. */
export const MAX_ACTION_ARGS = 16;
