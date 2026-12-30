/**
 * Argument parsing and validation for `jango create`.
 *
 * Parsing is deliberately strict: unknown options, missing values and
 * contradictory flags are reported instead of being ignored.
 */

export const TEMPLATE_NAMES = ['minimal', 'dashboard', 'blog', 'forms'] as const;
export type TemplateName = (typeof TEMPLATE_NAMES)[number];

export const PACKAGE_MANAGERS = ['npm', 'pnpm', 'yarn', 'bun'] as const;
export type PackageManagerName = (typeof PACKAGE_MANAGERS)[number];

export interface CliOptions {
  projectName?: string;
  directory?: string;
  template?: TemplateName;
  packageManager?: PackageManagerName;
  /** undefined means "use the default" (install). */
  install?: boolean;
  /** undefined means "ask, or auto-detect when non-interactive". */
  git?: boolean;
  yes: boolean;
  help: boolean;
  version: boolean;
}

export type ParseResult = { ok: true; options: CliOptions } | { ok: false; error: string };

export function isTemplateName(value: string): value is TemplateName {
  return (TEMPLATE_NAMES as readonly string[]).includes(value);
}

export function isPackageManagerName(value: string): value is PackageManagerName {
  return (PACKAGE_MANAGERS as readonly string[]).includes(value);
}

const VALUE_FLAGS: Record<string, 'template' | 'packageManager' | 'directory'> = {
  '--template': 'template',
  '-t': 'template',
  '--package-manager': 'packageManager',
  '--pm': 'packageManager',
  '--dir': 'directory',
  '--directory': 'directory',
};

const BOOLEAN_FLAGS: Record<string, 'yes' | 'install' | 'git' | 'help' | 'version'> = {
  '--yes': 'yes',
  '-y': 'yes',
  '--install': 'install',
  '--no-install': 'install',
  '--git': 'git',
  '--no-git': 'git',
  '--help': 'help',
  '-h': 'help',
  '--version': 'version',
  '-v': 'version',
};

/** Parse `process.argv.slice(2)`-style arguments. */
export function parseArgs(argv: readonly string[]): ParseResult {
  const options: CliOptions = { yes: false, help: false, version: false };
  const positionals: string[] = [];
  const seen = new Set<string>();

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index] ?? '';
    if (arg === '--') {
      positionals.push(...argv.slice(index + 1));
      break;
    }
    if (arg === '' || arg === '-') {
      return { ok: false, error: `Unexpected argument "${arg}".` };
    }
    if (!arg.startsWith('-')) {
      positionals.push(arg);
      continue;
    }

    const [flagName = '', inlineValue] = splitFlag(arg);

    const valueFlag = VALUE_FLAGS[flagName];
    if (valueFlag !== undefined) {
      let value = inlineValue;
      if (value === undefined) {
        value = argv[index + 1];
        if (value === undefined || value.startsWith('-')) {
          return { ok: false, error: `Option ${flagName} requires a value.` };
        }
        index += 1;
      }
      if (seen.has(flagName) || seen.has(String(valueFlag))) {
        return { ok: false, error: `Option ${flagName} was given more than once.` };
      }
      seen.add(flagName);
      seen.add(String(valueFlag));
      if (valueFlag === 'template') {
        if (!isTemplateName(value)) {
          return {
            ok: false,
            error: `Unknown template "${value}". Available templates: ${TEMPLATE_NAMES.join(', ')}.`,
          };
        }
        options.template = value;
      } else if (valueFlag === 'packageManager') {
        if (!isPackageManagerName(value)) {
          return {
            ok: false,
            error: `Unsupported package manager "${value}". Use one of: ${PACKAGE_MANAGERS.join(', ')}.`,
          };
        }
        options.packageManager = value;
      } else {
        if (value.trim() === '') {
          return { ok: false, error: `Option ${flagName} requires a non-empty value.` };
        }
        options.directory = value;
      }
      continue;
    }

    const booleanFlag = BOOLEAN_FLAGS[flagName];
    if (booleanFlag === undefined) {
      return { ok: false, error: `Unknown option "${flagName}".` };
    }
    if (inlineValue !== undefined) {
      return { ok: false, error: `Option ${flagName} does not take a value.` };
    }
    if (seen.has(flagName)) {
      return { ok: false, error: `Option ${flagName} was given more than once.` };
    }
    seen.add(flagName);

    switch (booleanFlag) {
      case 'yes':
        options.yes = true;
        break;
      case 'help':
        options.help = true;
        break;
      case 'version':
        options.version = true;
        break;
      case 'install': {
        const value = flagName === '--install';
        if (options.install !== undefined && options.install !== value) {
          return { ok: false, error: 'Options --install and --no-install cannot be combined.' };
        }
        options.install = value;
        break;
      }
      case 'git': {
        const value = flagName === '--git';
        if (options.git !== undefined && options.git !== value) {
          return { ok: false, error: 'Options --git and --no-git cannot be combined.' };
        }
        options.git = value;
        break;
      }
      default:
        break;
    }
  }

  if (positionals.length > 1) {
    return {
      ok: false,
      error: `Expected one project name, received ${positionals.length}: ${positionals.join(' ')}.`,
    };
  }
  if (positionals.length === 1) {
    options.projectName = positionals[0];
  }
  return { ok: true, options };
}

function splitFlag(arg: string): [string, string | undefined] {
  const equals = arg.indexOf('=');
  if (equals === -1) {
    return [arg, undefined];
  }
  return [arg.slice(0, equals), arg.slice(equals + 1)];
}

export const HELP_TEXT = `Create a new Jango application.

Usage:
  create-jango-app [project-name] [options]
  jango create [project-name] [options]

Both commands accept the same options.

Options:
  -t, --template <name>        Template: ${TEMPLATE_NAMES.join(', ')} (default: minimal)
      --pm, --package-manager  Package manager: ${PACKAGE_MANAGERS.join(', ')}
      --dir <path>             Target directory (default: ./<project-name>)
  -y, --yes                    Accept all defaults, never prompt
      --install                Install dependencies (default)
      --no-install             Skip dependency installation
      --git                    Initialize a git repository
      --no-git                 Skip git initialization
  -h, --help                   Show this help
  -v, --version                Show the version

Examples:
  npx create-jango-app my-app
  npx create-jango-app my-app --template dashboard
  npx create-jango-app my-app --template blog --no-install
  npx create-jango-app my-app --template forms --package-manager pnpm
  npx create-jango-app my-app --yes
  npx jango-web create my-app

Documentation: https://github.com/fumaly/jango
`;
