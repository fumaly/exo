/**
 * The exo command-line interface.
 *
 * Commands: create, dev, build, start, routes, inspect, check, upgrade
 * Flags:    --version, --help, --port, --host, --open, --install, --json
 */
import { parseArgs } from './args';
import { HOMEPAGE, VERSION } from './version';

export async function main(argv: string[]): Promise<void> {
  const parsed = parseArgs(argv);
  const { command, flags } = parsed;

  try {
    if (flags.has('version') || flags.has('v')) {
      console.log(VERSION);
      return;
    }
    if (flags.has('help') || flags.has('h')) {
      printHelp(command);
      return;
    }
    if (parsed.unknownFlags.length > 0) {
      console.error(`Unknown option: --${parsed.unknownFlags[0]}`);
      console.error(`Run "exo${command !== null ? ` ${command}` : ''} --help" for usage.`);
      process.exitCode = 2;
      return;
    }

    switch (command) {
      case null:
        printHelp(null);
        process.exitCode = 2;
        return;
      case 'create': {
        const { createProject, describeCreateResult } = await import('./create');
        const name = parsed.positionals[0];
        if (name === undefined) {
          console.error('Usage: exo create <project-name> [--template minimal]');
          console.error('Creates a new @fumaly/exo project.');
          console.error('For the full interactive experience use: npx create-exo-app <name>');
          process.exitCode = 2;
          return;
        }
        const install = flags.get('install') === true;
        const template =
          typeof flags.get('template') === 'string' ? String(flags.get('template')) : undefined;
        const directory =
          typeof flags.get('dir') === 'string'
            ? String(flags.get('dir'))
            : typeof flags.get('directory') === 'string'
              ? String(flags.get('directory'))
              : undefined;
        const result = await createProject(name, {
          install,
          ...(template !== undefined ? { template } : {}),
          ...(directory !== undefined ? { directory } : {}),
        });
        console.log(describeCreateResult(result));
        return;
      }
      case 'dev': {
        const { runDev } = await import('./dev');
        const { numericFlag } = await import('./args');
        await runDev({
          port: numericFlag(flags, 'port'),
          host: typeof flags.get('host') === 'string' ? String(flags.get('host')) : undefined,
          open: flags.get('open') === true,
        });
        return;
      }
      case 'build': {
        const { runBuild } = await import('./build');
        await runBuild({
          outDir: typeof flags.get('outDir') === 'string' ? String(flags.get('outDir')) : undefined,
        });
        return;
      }
      case 'start': {
        const { runStart } = await import('./start');
        const { numericFlag } = await import('./args');
        await runStart({
          port: numericFlag(flags, 'port'),
          host: typeof flags.get('host') === 'string' ? String(flags.get('host')) : undefined,
        });
        return;
      }
      case 'routes': {
        const { runRoutes } = await import('./routes');
        await runRoutes();
        return;
      }
      case 'inspect': {
        const { runInspect } = await import('./inspect');
        await runInspect({ json: flags.get('json') === true });
        return;
      }
      case 'check': {
        const { runCheck } = await import('./check');
        await runCheck({ types: flags.get('no-types') !== true });
        return;
      }
      case 'upgrade': {
        const { runUpgrade } = await import('./upgrade');
        await runUpgrade({
          dryRun: flags.get('dry-run') === true,
          install: flags.get('no-install') !== true,
        });
        return;
      }
      default:
        console.error(`Unknown command: ${command}`);
        console.error('Run "exo --help" to see available commands.');
        process.exitCode = 2;
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (process.env.EXO_DEBUG === '1') {
      console.error(error);
    }
    console.error(`[exo] ${message}`);
    process.exitCode = 1;
  }
}

// When executed as the `exo` binary (dist/cli.js) rather than imported as a
// library, run the CLI with the provided arguments. resolve the real path so
// invocations through bin symlinks (node_modules/.bin/exo) are detected too.
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

function isMain(): boolean {
  const argv1 = process.argv[1];
  if (argv1 === undefined) {
    return false;
  }
  try {
    return realpathSync(argv1) === fileURLToPath(import.meta.url);
  } catch {
    return false;
  }
}

if (isMain()) {
  await main(process.argv.slice(2));
}

function printHelp(command: string | null): void {
  if (command === 'create') {
    console.log(`exo create <project-name> [--template <name>] [--dir <path>] [--install]

Create a new @fumaly/exo project from the official templates.

Options:
  --template <name>  minimal, dashboard, blog or forms (default: minimal)
  --dir <path>       Target directory (default: ./<project-name>)
  --install          Install dependencies after creating the project

The recommended command is: npx create-exo-app <name>
`);
    return;
  }
  if (command === 'dev') {
    console.log(`exo dev [--port <number>] [--host <host>] [--open]

Start the development server with live rebuilds.

Options:
  --port <number>   Port to listen on (default: 3000, or EXO_PORT)
  --host <host>     Host to bind (default: localhost, or EXO_HOST)
  --open            Open the browser after the server starts
`);
    return;
  }
  if (command === 'inspect') {
    console.log(`exo inspect [--json]

Print the resolved configuration, routes, layouts and server actions.
Use --json for machine-readable output.
`);
    return;
  }
  if (command === 'check') {
    console.log(`exo check [--no-types]

Validate exo.config.ts and route definitions, then run tsc --noEmit when a
tsconfig.json and local TypeScript installation are present.
`);
    return;
  }
  if (command === 'upgrade') {
    console.log(`exo upgrade [--dry-run] [--no-install]

Update @fumaly/exo in package.json to the CLI's version and install it.
`);
    return;
  }
  if (command === 'build') {
    console.log(`exo build [--outDir <dir>]

Build the project for production into the configured output directory.
`);
    return;
  }
  if (command === 'start') {
    console.log(`exo start [--port <number>] [--host <host>]

Start the production server from dist/server/entry.js.
Requires a prior "exo build".
`);
    return;
  }
  console.log(`@fumaly/exo v${VERSION} — full-stack web framework

Usage:
  exo create <name>   Create a new @fumaly/exo project
  exo dev             Start the development server
  exo build           Build the project for production
  exo start           Start the production server
  exo routes          List the routes discovered for this project
  exo inspect         Show resolved configuration, routes and actions
  exo check           Validate configuration, routes and TypeScript types
  exo upgrade         Update @fumaly/exo in package.json

Options:
  --version           Print the @fumaly/exo version
  --help              Show this help

Learn more: ${HOMEPAGE}
`);
}
