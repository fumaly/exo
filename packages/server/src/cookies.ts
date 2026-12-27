/**
 * Cookie parsing and serialization.
 *
 * Defaults are deliberately strict: `HttpOnly`, `SameSite=Lax`, `Path=/`
 * and `Secure` when the request is HTTPS. Cookie names and values are
 * validated so a value can never inject extra headers.
 */

export type SameSite = 'Strict' | 'Lax' | 'None';

export interface CookieOptions {
  path?: string;
  domain?: string;
  maxAge?: number;
  expires?: Date;
  httpOnly?: boolean;
  secure?: boolean;
  sameSite?: SameSite | 'none' | 'lax' | 'strict';
  /** `Partitioned` (CHIPS) cookies. */
  partitioned?: boolean;
}

const COOKIE_NAME = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;

export class CookieError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CookieError';
  }
}

function assertCookieName(name: string): void {
  if (!COOKIE_NAME.test(name)) {
    throw new CookieError(`Invalid cookie name "${name}".`);
  }
}

/** Cookie Path: printable ASCII, no ';' or ',' (RFC 6265 path-value). */
const COOKIE_PATH = /^\/[\x20-\x3a\x3c-\x7e]*$/;
/** Cookie Domain: a host name or a dot-prefixed host name. */
const COOKIE_DOMAIN = /^\.?[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*$/i;

function assertCookiePath(path: string): void {
  if (!COOKIE_PATH.test(path)) {
    throw new CookieError(
      `Invalid cookie path "${path}". Paths must start with "/" and contain no ";".`,
    );
  }
}

function assertCookieDomain(domain: string): void {
  if (!COOKIE_DOMAIN.test(domain)) {
    throw new CookieError(`Invalid cookie domain "${domain}".`);
  }
}

function assertCookieValue(value: string): void {
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0;
    if (code < 0x20 || code === 0x7f) {
      throw new CookieError('Cookie values must not contain control characters.');
    }
  }
}

/** Parse a `Cookie` request header into a name -> value map. */
export function parseCookieHeader(header: string | null | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (header === null || header === undefined || header === '') {
    return out;
  }
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index === -1) {
      continue;
    }
    const name = part.slice(0, index).trim();
    if (name === '' || !COOKIE_NAME.test(name)) {
      continue;
    }
    const raw = part.slice(index + 1).trim();
    try {
      out[name] = decodeURIComponent(raw);
    } catch {
      out[name] = raw;
    }
  }
  return out;
}

function normalizeSameSite(value: CookieOptions['sameSite']): SameSite | undefined {
  if (value === undefined) {
    return undefined;
  }
  switch (value.toLowerCase()) {
    case 'strict':
      return 'Strict';
    case 'lax':
      return 'Lax';
    case 'none':
      return 'None';
    default:
      throw new CookieError(`Invalid sameSite value "${String(value)}".`);
  }
}

/** Serialize one `Set-Cookie` header value. */
export function serializeCookie(name: string, value: string, options: CookieOptions = {}): string {
  assertCookieName(name);
  assertCookieValue(value);
  const path = options.path ?? '/';
  assertCookiePath(path);
  const parts = [`${name}=${encodeURIComponent(value)}`];
  parts.push(`Path=${path}`);
  if (options.domain !== undefined) {
    assertCookieDomain(options.domain);
    parts.push(`Domain=${options.domain}`);
  }
  if (options.maxAge !== undefined) {
    parts.push(`Max-Age=${Math.floor(options.maxAge)}`);
  }
  if (options.expires !== undefined) {
    parts.push(`Expires=${options.expires.toUTCString()}`);
  }
  if (options.httpOnly !== false) {
    parts.push('HttpOnly');
  }
  if (options.secure === true) {
    parts.push('Secure');
  }
  const sameSite = normalizeSameSite(options.sameSite ?? 'Lax');
  if (sameSite !== undefined) {
    parts.push(`SameSite=${sameSite}`);
  }
  if (options.partitioned === true) {
    parts.push('Partitioned');
  }
  return parts.join('; ');
}

/**
 * A per-request cookie jar. Reads come from the request header; writes are
 * collected and must be merged into the outgoing response headers.
 */
export class CookieJar {
  private readonly values: Record<string, string>;
  private readonly pending: string[] = [];
  private readonly secureDefault: boolean;

  constructor(cookieHeader?: string | null, options: { secure?: boolean } = {}) {
    this.values = parseCookieHeader(cookieHeader);
    this.secureDefault = options.secure ?? false;
  }

  get(name: string): string | undefined {
    return this.values[name];
  }

  has(name: string): boolean {
    return Object.hasOwn(this.values, name);
  }

  getAll(): Record<string, string> {
    return { ...this.values };
  }

  set(name: string, value: string, options: CookieOptions = {}): void {
    this.values[name] = value;
    this.pending.push(
      serializeCookie(name, value, {
        ...options,
        httpOnly: options.httpOnly ?? true,
        secure: options.secure ?? this.secureDefault,
        sameSite: options.sameSite ?? 'Lax',
      }),
    );
  }

  /** Set a cookie readable by client JavaScript (e.g. the CSRF token). */
  setClientReadable(name: string, value: string, options: CookieOptions = {}): void {
    this.set(name, value, { ...options, httpOnly: false });
  }

  delete(name: string, options: CookieOptions = {}): void {
    delete this.values[name];
    this.pending.push(
      serializeCookie(name, '', {
        ...options,
        maxAge: 0,
        expires: new Date(0),
        secure: options.secure ?? this.secureDefault,
      }),
    );
  }

  /** `Set-Cookie` headers collected during this request. */
  setCookieHeaders(): string[] {
    return [...this.pending];
  }

  /** True once any cookie mutation was made. */
  get dirty(): boolean {
    return this.pending.length > 0;
  }
}
