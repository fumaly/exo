/**
 * The jango command-line interface.
 *
 * Commands: create, dev, build, start, routes, inspect, check, upgrade
 * Flags:    --version, --help, --port, --host, --open, --install, --json
 */
import { CREATE_HELP_TEXT } from 'create-jango-app';
import { parseArgs } from './args';
import { HOMEPAGE, VERSION } from './version';

export async function main(argv: string[]): Promise<void> {
  const [first, ...rest] = argv;
  if (first === 'create') {
    const { runCreateCommand } = await import('./create');
    process.exitCode = await runCreateCommand(rest);
    return;
  }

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
      console.error(`Run "jango${command !== null ? ` ${command}` : ''} --help" for usage.`);
      process.exitCode = 2;
      return;
    }

    switch (command) {
      case null:
        printHelp(null);
        process.exitCode = 2;
        return;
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
          target: typeof flags.get('target') === 'string' ? String(flags.get('target')) : undefined,
        });
        return;
      }
      case 'preview': {
        const { runPreview } = await import('./preview');
        const { numericFlag } = await import('./args');
        await runPreview({
          port: numericFlag(flags, 'port'),
          host: typeof flags.get('host') === 'string' ? String(flags.get('host')) : undefined,
        });
        return;
      }
      case 'deploy': {
        const { runDeploy } = await import('./deploy');
        await runDeploy({
          target: typeof flags.get('target') === 'string' ? String(flags.get('target')) : undefined,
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
        console.error('Run "jango --help" to see available commands.');
        process.exitCode = 2;
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (process.env.JANGO_DEBUG === '1') {
      console.error(error);
    }
    console.error(`[jango] ${message}`);
    process.exitCode = 1;
  }
}

// When executed as the `jango` binary (dist/cli.js) rather than imported as a
// library, run the CLI with the provided arguments. resolve the real path so
// invocations through bin symlinks (node_modules/.bin/jango) are detected too.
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
    console.log(CREATE_HELP_TEXT);
    return;
  }
  if (command === 'dev') {
    console.log(`jango dev [--port <number>] [--host <host>] [--open]

Start the development server with live rebuilds.

Options:
  --port <number>   Port to listen on (default: 3000, or JANGO_PORT)
  --host <host>     Host to bind (default: localhost, or JANGO_HOST)
  --open            Open the browser after the server starts
`);
    return;
  }
  if (command === 'inspect') {
    console.log(`jango inspect [--json]

Print the resolved configuration, routes, layouts and server actions.
Use --json for machine-readable output.
`);
    return;
  }
  if (command === 'check') {
    console.log(`jango check [--no-types]

Validate jango.config.ts and route definitions, then run tsc --noEmit when a
tsconfig.json and local TypeScript installation are present.
`);
    return;
  }
  if (command === 'upgrade') {
    console.log(`jango upgrade [--dry-run] [--no-install]

Update jango-web in package.json to the CLI's version and install it.
`);
    return;
  }
  if (command === 'build') {
    console.log(`jango build [--outDir <dir>] [--target <platform>]

Build the project for production into the configured output directory.
With --target, also emit the deployment artifacts for that platform.
On Vercel (VERCEL=1) the Vercel artifacts are emitted automatically.

Targets: node, static, vercel, netlify, cloudflare-workers, cloudflare-pages
`);
    return;
  }
  if (command === 'preview') {
    console.log(`jango preview [--port <number>] [--host <host>]

Build the project for production and serve it locally (default port 4173).
`);
    return;
  }
  if (command === 'deploy') {
    console.log(`jango deploy [--target <platform>]

Build the project and emit deployment artifacts for a hosting platform.
The target comes from --target, deploy.target in jango.config.ts, or the CI
environment (VERCEL, NETLIFY, CF_PAGES, CLOUDFLARE_WORKERS).

Targets: node, static, vercel, netlify, cloudflare-workers, cloudflare-pages
`);
    return;
  }
  if (command === 'start') {
    console.log(`jango start [--port <number>] [--host <host>]

Start the production server from dist/server/entry.js.
Requires a prior "jango build".
`);
    return;
  }
  console.log(`Jango v${VERSION}, full-stack web framework

Usage:
  jango create <name>   Create a new Jango project from a template
  jango dev             Start the development server
  jango build           Build the project for production
  jango preview         Build and serve the production output locally
  jango start           Start the production server
  jango deploy          Build and emit deployment artifacts for a platform
  jango routes          List the routes discovered for this project
  jango inspect         Show resolved configuration, routes and actions
  jango check           Validate configuration, routes and TypeScript types
  jango upgrade         Update jango-web in package.json

Options:
  --version           Print the jango-web version
  --help              Show this help

Learn more: ${HOMEPAGE}
`);
}
