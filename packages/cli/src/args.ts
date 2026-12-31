/** Minimal, dependency-free CLI argument parser. */

export interface ParsedArgs {
  command: string | null;
  positionals: string[];
  flags: Map<string, string | boolean>;
  unknownFlags: string[];
}

/**
 * Parse arguments of the form:
 *   jango <command> [positional...] [--flag] [--key value] [--key=value]
 */
export function parseArgs(argv: readonly string[]): ParsedArgs {
  const args = [...argv];
  const positionals: string[] = [];
  const flags = new Map<string, string | boolean>();
  const unknownFlags: string[] = [];
  let command: string | null = null;

  let i = 0;
  while (i < args.length) {
    const arg = args[i];
    if (arg === undefined) {
      break;
    }
    if (arg === '--') {
      positionals.push(...args.slice(i + 1));
      break;
    }
    if (arg.startsWith('--') || (arg.startsWith('-') && arg.length > 1 && arg !== '-')) {
      const raw = arg.replace(/^--?/, '');
      const eq = raw.indexOf('=');
      let name: string;
      let inlineValue: string | undefined;
      if (eq !== -1) {
        name = raw.slice(0, eq);
        inlineValue = raw.slice(eq + 1);
      } else {
        name = raw;
      }
      const next = args[i + 1];
      if (inlineValue !== undefined) {
        flags.set(name, inlineValue);
        i += 1;
      } else if (next !== undefined && !next.startsWith('-')) {
        // Value-taking flags; the rest are boolean flags.
        if (isValueFlag(name)) {
          flags.set(name, next);
          i += 2;
        } else {
          flags.set(name, true);
          i += 1;
        }
      } else {
        flags.set(name, true);
        i += 1;
      }
      continue;
    }
    if (command === null) {
      command = arg;
    } else {
      positionals.push(arg);
    }
    i += 1;
  }

  const known = new Set([
    'port',
    'host',
    'open',
    'help',
    'h',
    'version',
    'v',
    'install',
    'template',
    'json',
    'types',
    'no-types',
    'dry-run',
    'no-install',
    'outDir',
    'dir',
    'directory',
    'target',
  ]);
  for (const key of flags.keys()) {
    if (!known.has(key)) {
      unknownFlags.push(key);
    }
  }

  return { command, positionals, flags, unknownFlags };
}

function isValueFlag(name: string): boolean {
  return (
    name === 'port' ||
    name === 'host' ||
    name === 'template' ||
    name === 'dir' ||
    name === 'directory' ||
    name === 'target'
  );
}

/** Read a numeric flag value with a helpful error on invalid input. */
export function numericFlag(
  flags: Map<string, string | boolean>,
  name: string,
): number | undefined {
  const value = flags.get(name);
  if (value === undefined) {
    return undefined;
  }
  const parsed = typeof value === 'number' ? value : Number.parseInt(String(value), 10);
  if (Number.isNaN(parsed) || parsed < 1 || parsed > 65535) {
    throw new Error(`--${name} must be an integer between 1 and 65535, received "${value}".`);
  }
  return parsed;
}

/** Read a boolean flag (supports `--no-x` as false). */
export function booleanFlag(
  flags: Map<string, string | boolean>,
  name: string,
  fallback = false,
): boolean {
  if (flags.has(`no-${name}`)) {
    return false;
  }
  const value = flags.get(name);
  if (value === undefined) {
    return fallback;
  }
  return value !== 'false';
}
