import { defineMiddleware } from '@fumaly/exo/server';

export default defineMiddleware(async (context, next) => {
  context.locals.set('startedAt', Date.now());
  if (context.url.pathname === '/blocked') {
    return new Response('Blocked by middleware', {
      status: 403,
      headers: { 'content-type': 'text/plain' },
    });
  }
  const response = await next();
  const headers = new Headers(response.headers);
  headers.set('x-showcase', 'middleware');
  headers.set('x-request-path', context.url.pathname);
  return new Response(response.body, { status: response.status, headers });
});
