/**
 * Cookie and signed-session tests: serialization defaults, attribute
 * validation (no attribute smuggling), parsing, signature verification and
 * tamper resistance.
 */
import {
  CookieError,
  CookieJar,
  commitSession,
  destroySession,
  loadSession,
  parseCookieHeader,
  serializeCookie,
  signSessionPayload,
  verifySessionPayload,
} from '@fumaly/jango-server';
import { describe, expect, it } from 'vitest';

const secret = `${'a'.repeat(32)}-test-session-secret`;

describe('serializeCookie', () => {
  it('uses secure defaults', () => {
    const cookie = serializeCookie('jango', 'value');
    expect(cookie).toBe('jango=value; Path=/; HttpOnly; SameSite=Lax');
  });

  it('supports every attribute', () => {
    const cookie = serializeCookie('jango', 'v', {
      path: '/app',
      domain: 'example.com',
      maxAge: 60,
      expires: new Date('2026-01-01T00:00:00Z'),
      secure: true,
      sameSite: 'Strict',
      partitioned: true,
    });
    expect(cookie).toContain('Path=/app');
    expect(cookie).toContain('Domain=example.com');
    expect(cookie).toContain('Max-Age=60');
    expect(cookie).toContain('Expires=Thu, 01 Jan 2026 00:00:00 GMT');
    expect(cookie).toContain('Secure');
    expect(cookie).toContain('SameSite=Strict');
    expect(cookie).toContain('Partitioned');
  });

  it('encodes values', () => {
    expect(serializeCookie('jango', 'a b;c')).toBe(
      'jango=a%20b%3Bc; Path=/; HttpOnly; SameSite=Lax',
    );
  });

  it('accepts dot-prefixed domains', () => {
    expect(serializeCookie('jango', 'v', { domain: '.example.com' })).toContain(
      'Domain=.example.com',
    );
  });

  it.each([
    ['path with a semicolon', { path: '/; Domain=evil.example' }],
    ['path without a leading slash', { path: 'app' }],
    ['path with a newline', { path: '/\r\nX-Injected: 1' }],
    ['domain with a space', { domain: 'evil domain' }],
    ['domain with a slash', { domain: 'example.com/path' }],
  ])('rejects an invalid %s', (_label, options) => {
    expect(() => serializeCookie('jango', 'v', options)).toThrowError(CookieError);
  });

  it('rejects invalid names and values', () => {
    expect(() => serializeCookie('bad name', 'v')).toThrowError(/Invalid cookie name/);
    expect(() => serializeCookie('jango', 'a\u0000b')).toThrowError(/must not contain/);
  });
});

describe('parseCookieHeader', () => {
  it('decodes values and ignores malformed pairs', () => {
    expect(parseCookieHeader('a=1; b=hello%20world; broken; =x; c=a=b')).toEqual({
      a: '1',
      b: 'hello world',
      c: 'a=b',
    });
  });

  it('returns an empty object for missing headers', () => {
    expect(parseCookieHeader(null)).toEqual({});
    expect(parseCookieHeader(undefined)).toEqual({});
    expect(parseCookieHeader('')).toEqual({});
  });

  it('ignores invalid names', () => {
    expect(parseCookieHeader('bad name=1; ok=2')).toEqual({ ok: '2' });
  });
});

describe('CookieJar', () => {
  it('collects pending Set-Cookie headers', () => {
    const jar = new CookieJar('existing=1');
    expect(jar.get('existing')).toBe('1');
    jar.set('added', '2');
    jar.setClientReadable('csrf', 'token');
    jar.delete('existing');
    const headers = jar.setCookieHeaders();
    expect(headers).toHaveLength(3);
    expect(headers[0]).toContain('added=2');
    expect(headers[0]).toContain('HttpOnly');
    expect(headers[1]).toContain('csrf=token');
    expect(headers[1]).not.toContain('HttpOnly');
    expect(headers[2]).toContain('Max-Age=0');
  });

  it('marks cookies secure when the request is HTTPS', () => {
    const jar = new CookieJar(null, { secure: true });
    jar.set('jango', 'v');
    expect(jar.setCookieHeaders()[0]).toContain('Secure');
  });
});

describe('signed sessions', () => {
  it('round-trips a signed payload', () => {
    const token = signSessionPayload({ userId: 7 }, secret);
    expect(verifySessionPayload(token, secret)).toEqual({ userId: 7 });
  });

  it('rejects a tampered payload', () => {
    const token = signSessionPayload({ userId: 7, role: 'user' }, secret);
    const [payload, signature] = token.split('.');
    const forged = Buffer.from(JSON.stringify({ userId: 7, role: 'admin' }), 'utf8').toString(
      'base64url',
    );
    expect(verifySessionPayload(`${forged}.${signature}`, secret)).toBeNull();
    expect(verifySessionPayload(`${payload}.${'x'.repeat(43)}`, secret)).toBeNull();
    expect(verifySessionPayload(token, `${secret}other`)).toBeNull();
  });

  it('rejects malformed tokens instead of throwing', () => {
    expect(verifySessionPayload('', secret)).toBeNull();
    expect(verifySessionPayload('no-dot', secret)).toBeNull();
    expect(verifySessionPayload('.signature', secret)).toBeNull();
    expect(verifySessionPayload('payload.', secret)).toBeNull();
    expect(verifySessionPayload('a.b.c.d', secret)).toBeNull();
  });

  it('requires a strong secret', () => {
    expect(() => signSessionPayload({}, 'short')).toThrowError(/at least 32 characters/);
    expect(() => verifySessionPayload('a.b', 'short')).toThrowError(/at least 32 characters/);
  });

  it('loads, mutates and commits a session', () => {
    const jar = new CookieJar(null);
    const session = loadSession(jar, { secret });
    expect(session.get('count')).toBeUndefined();
    session.set('count', 1);
    expect(session.isDirty).toBe(true);
    commitSession(session, jar, { secret });
    const cookie = jar.setCookieHeaders()[0] ?? '';
    expect(cookie).toContain('jango_session=');
    expect(cookie).toContain('HttpOnly');

    const value = decodeURIComponent(cookie.split(';')[0]!.split('=')[1]!);
    const reloaded = loadSession(new CookieJar(`jango_session=${encodeURIComponent(value)}`), {
      secret,
    });
    expect(reloaded.get('count')).toBe(1);
  });

  it('starts empty for an invalid signature', () => {
    const jar = new CookieJar('jango_session=forged.value');
    const session = loadSession(jar, { secret });
    expect(session.data).toEqual({});
  });

  it('destroySession clears the cookie', () => {
    const jar = new CookieJar('jango_session=value');
    destroySession(jar, { secret });
    expect(jar.get('jango_session')).toBeUndefined();
    expect(jar.setCookieHeaders().at(-1)).toContain('Max-Age=0');
  });
});
