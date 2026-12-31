/** Small shared helpers used across the framework. */

let warningsSilenced = false;
const warned = new Set<string>();

export function setWarningsSilenced(silenced: boolean): void {
  warningsSilenced = silenced;
}

/**
 * Development warning. Duplicated messages are emitted only once per process
 * so render loops cannot flood the console. Production bundles replace
 * `process.env.NODE_ENV`, so the call and its arguments are dropped by the
 * bundler.
 */
export function devWarn(message: string): void {
  if (process.env.NODE_ENV === 'production') {
    return;
  }
  if (warningsSilenced || warned.has(message)) {
    return;
  }
  warned.add(message);
  console.warn(`[jango] ${message}`);
}

/** Assert a condition that should be impossible to violate. */
export function invariant(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(`[jango] Internal invariant failed: ${message}`);
  }
}

/** Format a byte count for build reports. */
export function formatSize(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} kB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/** Format a duration for build reports. */
export function formatDuration(ms: number): string {
  if (ms < 1000) {
    return `${Math.round(ms)}ms`;
  }
  return `${(ms / 1000).toFixed(1)}s`;
}

/** True when the two values are shallowly equal (same keys, Object.is values). */
export function shallowEqual(a: Record<string, unknown>, b: Record<string, unknown>): boolean {
  const aKeys = Object.keys(a);
  const bKeys = Object.keys(b);
  if (aKeys.length !== bKeys.length) {
    return false;
  }
  for (const key of aKeys) {
    if (!Object.is(a[key], b[key])) {
      return false;
    }
  }
  return true;
}

/** Normalize a URL path: strip trailing slash (except root). */
export function normalizeUrlPath(pathname: string): string {
  if (pathname.length > 1 && pathname.endsWith('/')) {
    return pathname.slice(0, -1);
  }
  return pathname;
}
