/**
 * Signed cookie sessions.
 *
 * ```ts
 * const session = loadSession(ctx.cookies, { secret: process.env.SESSION_SECRET! });
 * session.set('userId', user.id);
 * commitSession(session, ctx.cookies, { secret });
 * ```
 *
 * The payload is JSON signed with HMAC-SHA256. The cookie is `HttpOnly`,
 * `SameSite=Lax` and `Secure` on HTTPS by default. There is no server-side
 * session store: data lives in the cookie, so keep it small and non-secret.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { CookieJar, CookieOptions } from './cookies';

export interface SessionOptions {
  /** HMAC secret. At least 32 characters. */
  secret: string;
  cookieName?: string;
  maxAge?: number;
  secure?: boolean;
  sameSite?: CookieOptions['sameSite'];
  path?: string;
}

export interface Session {
  readonly data: Record<string, unknown>;
  get<T = unknown>(key: string): T | undefined;
  set(key: string, value: unknown): void;
  delete(key: string): void;
  clear(): void;
  readonly isDirty: boolean;
}

const DEFAULT_COOKIE = 'jango_session';

function assertSecret(secret: string): void {
  if (typeof secret !== 'string' || secret.length < 32) {
    throw new Error(
      '[jango] Session secret must be at least 32 characters. Generate one with: node -e "console.log(crypto.randomBytes(32).toString(\'base64url\'))"',
    );
  }
}

function sign(payload: string, secret: string): string {
  return createHmac('sha256', secret).update(payload).digest('base64url');
}

/** Sign a JSON payload into a session cookie value. */
export function signSessionPayload(payload: Record<string, unknown>, secret: string): string {
  assertSecret(secret);
  const json = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  return `${json}.${sign(json, secret)}`;
}

/** Verify and decode a session cookie value. Returns null when invalid. */
export function verifySessionPayload(
  token: string,
  secret: string,
): Record<string, unknown> | null {
  assertSecret(secret);
  const index = token.lastIndexOf('.');
  if (index <= 0) {
    return null;
  }
  const json = token.slice(0, index);
  const signature = token.slice(index + 1);
  const expected = sign(json, secret);
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return null;
  }
  try {
    const decoded = JSON.parse(Buffer.from(json, 'base64url').toString('utf8')) as unknown;
    if (typeof decoded !== 'object' || decoded === null || Array.isArray(decoded)) {
      return null;
    }
    return decoded as Record<string, unknown>;
  } catch {
    return null;
  }
}

class SessionImpl implements Session {
  readonly data: Record<string, unknown>;
  isDirty = false;

  constructor(initial: Record<string, unknown>) {
    this.data = { ...initial };
  }

  get<T = unknown>(key: string): T | undefined {
    return this.data[key] as T | undefined;
  }

  set(key: string, value: unknown): void {
    this.data[key] = value;
    this.isDirty = true;
  }

  delete(key: string): void {
    if (Object.hasOwn(this.data, key)) {
      delete this.data[key];
      this.isDirty = true;
    }
  }

  clear(): void {
    for (const key of Object.keys(this.data)) {
      delete this.data[key];
    }
    this.isDirty = true;
  }
}

/** Load a session from the request cookies. Invalid signatures start empty. */
export function loadSession(cookies: CookieJar, options: SessionOptions): Session {
  assertSecret(options.secret);
  const name = options.cookieName ?? DEFAULT_COOKIE;
  const token = cookies.get(name);
  if (token === undefined) {
    return new SessionImpl({});
  }
  const payload = verifySessionPayload(token, options.secret);
  return new SessionImpl(payload ?? {});
}

/** Write the session back to a `Set-Cookie` header. */
export function commitSession(session: Session, cookies: CookieJar, options: SessionOptions): void {
  assertSecret(options.secret);
  const name = options.cookieName ?? DEFAULT_COOKIE;
  cookies.set(name, signSessionPayload(session.data, options.secret), {
    path: options.path ?? '/',
    maxAge: options.maxAge ?? 60 * 60 * 24 * 7,
    httpOnly: true,
    secure: options.secure,
    sameSite: options.sameSite ?? 'Lax',
  });
}

/** Delete the session cookie. */
export function destroySession(cookies: CookieJar, options: SessionOptions): void {
  cookies.delete(options.cookieName ?? DEFAULT_COOKIE, { path: options.path ?? '/' });
}
