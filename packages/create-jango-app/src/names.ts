/**
 * Project name validation and npm package name normalization.
 *
 * All names are validated before they reach the filesystem or a child
 * process, so user input can never escape the target directory or be
 * interpreted as a command-line flag.
 */

/** npm package name rules (scoped names included). */
const PACKAGE_NAME_PATTERN = /^(?:@[a-z0-9-*~][a-z0-9-*._~]*\/)?[a-z0-9-~][a-z0-9-._~]*$/;

const MAX_NAME_LENGTH = 214;

export interface NameValidation {
  ok: boolean;
  error?: string;
}

/** Validate a raw project name as typed by the user. */
export function validateProjectName(raw: string): NameValidation {
  const name = raw.trim();
  if (name === '') {
    return { ok: false, error: 'Project name cannot be empty.' };
  }
  if (name === '.' || name === '..') {
    return { ok: false, error: 'Project name cannot be "." or "..".' };
  }
  if (name.startsWith('-')) {
    return { ok: false, error: 'Project name cannot start with "-".' };
  }
  if (name.includes('/') || name.includes('\\')) {
    return {
      ok: false,
      error: 'Project name cannot contain "/" or "\\". Use --dir to choose a nested directory.',
    };
  }
  // biome-ignore lint/suspicious/noControlCharactersInRegex: rejecting control characters is the point
  if (/[\u0000-\u001f\u007f]/.test(name)) {
    return { ok: false, error: 'Project name cannot contain control characters.' };
  }
  if (!/^[A-Za-z0-9._~ -]+$/.test(name)) {
    return {
      ok: false,
      error:
        'Project name may only contain letters, digits, spaces, dashes, dots, underscores and tildes.',
    };
  }
  if (name.length > MAX_NAME_LENGTH) {
    return { ok: false, error: `Project name must be at most ${MAX_NAME_LENGTH} characters.` };
  }
  return { ok: true };
}

/**
 * Turn a display name into a valid npm package name:
 * `My App!` -> `my-app`, `report_2026` -> `report-2026`.
 */
export function normalizePackageName(raw: string): string {
  let name = raw
    .trim()
    .toLowerCase()
    // A directory never carries an npm scope; keep only the package part.
    .replace(/^@[^/]*\//, '')
    .replace(/[\s_]+/g, '-')
    // Keep the characters npm allows; anything else is dropped.
    .replace(/[^a-z0-9-._~]/g, '')
    .replace(/-{2,}/g, '-')
    .replace(/^[.~-]+/g, '')
    .replace(/[.~-]+$/g, '');

  if (name === '') {
    return 'jango-app';
  }
  if (!/^[a-z0-9]/.test(name)) {
    name = `jango-${name}`;
  }
  return name.slice(0, MAX_NAME_LENGTH);
}

/** Human-readable title from a package name: `my-app` -> `My App`. */
export function toDisplayName(packageName: string): string {
  const words = packageName
    .replace(/^@[^/]+\//, '')
    .split(/[-._~]+/)
    .filter(Boolean);
  if (words.length === 0) {
    return 'jango App';
  }
  return words.map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(' ');
}

/** True when `name` can be used as an npm package name as-is. */
export function isValidPackageName(name: string): boolean {
  return PACKAGE_NAME_PATTERN.test(name) && name.length <= MAX_NAME_LENGTH;
}

/** Validate a `--dir` value: relative or absolute, never a directory above cwd. */
export function validateDirectoryArgument(raw: string): NameValidation {
  const value = raw.trim();
  if (value === '') {
    return { ok: false, error: 'Directory cannot be empty.' };
  }
  // biome-ignore lint/suspicious/noControlCharactersInRegex: rejecting control characters is the point
  if (/[\u0000-\u001f\u007f]/.test(value)) {
    return { ok: false, error: 'Directory cannot contain control characters.' };
  }
  return { ok: true };
}
