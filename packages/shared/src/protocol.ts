/** Protocol constants shared by the server, client router and compiler. */

export const CSRF_COOKIE = 'jango_csrf';
export const CSRF_HEADER = 'x-jango-csrf';
export const CSRF_FIELD = '__jango_csrf';
export const DATA_HEADER = 'x-jango-data';
export const ACTION_HEADER = 'x-jango-action';
export const ACTION_KIND_HEADER = 'x-jango-action-kind';

export const DATA_ENDPOINT = '/_jango/data';
export const ACTION_ENDPOINT = '/_jango/actions';

/** Global script globals used to hand SSR state to the client entry. */
export const DATA_GLOBAL = '__JANGO_DATA__';
export const ROUTE_GLOBAL = '__JANGO_ROUTE__';
export const ACTION_GLOBAL = '__JANGO_ACTION__';

/** Response header telling the client router a redirect should be followed. */
export const REDIRECT_HEADER = 'x-jango-redirect';

/** Maximum request body size for JSON/action/API requests (bytes). */
export const DEFAULT_MAX_ACTION_BYTES = 1024 * 1024;

/** Maximum number of action arguments accepted from the client. */
export const MAX_ACTION_ARGS = 16;
