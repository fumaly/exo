import type { SessionOptions } from 'jango-web/server';

export const SESSION_SECRET = 'showcase-session-secret-0123456789abcdef';

export function sessionOptions(): SessionOptions {
  return { secret: SESSION_SECRET, secure: false, cookieName: 'showcase_session' };
}
