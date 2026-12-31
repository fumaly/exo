/** `@fumaly/jango-server`: SSR, HTTP server, cookies, sessions, actions. */

export type { JangoMode, ResolvedConfig, UserConfig } from '@fumaly/jango-shared';
export {
  type ActionDefinition,
  type ActionRegistry,
  encodeActionResult,
  type InvokeActionOptions,
  invokeActionById,
} from './actions';
export {
  API_METHODS,
  type ApiContext,
  type ApiHandler,
  type ApiMethod,
  type ApiModule,
  invokeApiModule,
} from './api';
export { cacheControlFor, contentTypeFor } from './content-types';
export {
  createRequestContext,
  getRequestContext,
  type JangoRequestContext,
  runWithRequestContext,
  tryGetRequestContext,
} from './context';
export {
  CookieError,
  CookieJar,
  type CookieOptions,
  parseCookieHeader,
  type SameSite,
  serializeCookie,
} from './cookies';
export {
  type DocumentOptions,
  type DocumentState,
  renderDocument,
  renderDocumentStream,
  serializeInlineJson,
} from './document';
export { errorPageHtml, HttpError, RequestBodyTooLargeError } from './errors';
export {
  createRequestHandler,
  type HandlerOptions,
  type PageAssets,
  type RequestHandler,
} from './handler';
export { type CreateServerOptions, createServer, type JangoServer, type ListenInfo } from './http';
export {
  composeMiddleware,
  defineMiddleware,
  isMiddlewareList,
  type Middleware,
  type MiddlewareContext,
  type NextFunction,
} from './middleware';
export {
  type RenderedPage,
  type RenderPageOptions,
  renderPageToString,
  renderToStream,
  renderToString,
} from './render';
export {
  DEFAULT_MAX_BODY_BYTES,
  type NodeRequestOptions,
  nodeToWebRequest,
  readRequestBodyBytes,
  readRequestBodyText,
  readRequestFormData,
  sendWebResponse,
  toNodeHandler,
} from './request';
export {
  createCsrfToken,
  ensureCsrfToken,
  errorBody,
  json,
  publicErrorMessage,
  readSubmittedCsrf,
  safeEqual,
  text,
  validateCsrf,
} from './security';
export {
  escapeAttr,
  escapeText,
  serializeRenderResultAsync,
  serializeVNode,
  serializeVNodeAsync,
  streamRenderResult,
  streamVNode,
} from './serialize';
export {
  commitSession,
  destroySession,
  loadSession,
  type Session,
  type SessionOptions,
  signSessionPayload,
  verifySessionPayload,
} from './session';
export { PathTraversalError, resolveStaticFile, staticFileResponse } from './static';
