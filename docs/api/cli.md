# API reference: CLI

The `exo` binary (package `@fumaly/exo`):

```bash
npx @fumaly/exo <command>     # or, inside a project: npm exec -- exo <command>
```

## Commands

### `exo create [name] [--template <name>] [--dir <path>] [--install|--no-install]`

Scaffolds a project from the official templates. `--template` accepts `minimal` (default),
`dashboard`, `blog` or `forms`; `--dir` chooses the target directory; `--package-manager` selects
`npm`, `pnpm`, `yarn` or `bun`; `--git`/`--no-git` controls repository initialization; `--yes`
skips the interactive prompts. Prints next steps. Fails for invalid names and non-empty target
directories, and never overwrites files. See [create](../getting-started/create.md).

### `exo dev [--port] [--host] [--open]`

Starts the development server. See [the dev server](../concepts/dev-server.md).

### `exo build [--outDir <dir>]`

Production build into `dist/` (configurable): client chunks + CSS (hashed), the self-contained server bundle, copied public files, and both manifests.

### `exo start [--port] [--host]`

Runs `node dist/server/entry.js` with `EXO_PORT`/`EXO_HOST` applied. Errors clearly when no build exists. Forwards SIGINT/SIGTERM and mirrors the exit code.

### `exo routes`

Prints the discovered route table (type, route, file).

### `exo inspect [--json]`

Prints the resolved configuration, app/server/build settings, plugin names, routes with layouts, not-found configuration and server actions. `--json` emits machine-readable output for tooling.

### `exo check [--no-types]`

Loads and validates `exo.config.ts`, discovers routes and actions (surfacing route conflicts) and then runs `tsc --noEmit` when a `tsconfig.json` and local TypeScript installation exist. `--no-types` skips the compiler step.

### `exo upgrade [--dry-run] [--no-install]`

Updates `@fumaly/exo` in `package.json` to `^<CLI version>` and installs with the detected package manager. `--dry-run` prints the planned change; `--no-install` writes `package.json` without installing.

### `exo --version` / `exo --help`

Version and help (command-specific help via `exo <command> --help`).

## Exit codes

| Code | Meaning                                                      |
| ---- | ------------------------------------------------------------ |
| 0    | success                                                      |
| 1    | runtime failure (build error, invalid project, server error) |
| 2    | usage error (unknown command, bad flags)                     |

## Environment variables

| Variable            | Effect                                                              |
| ------------------- | ------------------------------------------------------------------- |
| `EXO_PORT` / `PORT` | Server port (start, and generated prod server)                      |
| `EXO_HOST` / `HOST` | Server host                                                         |
| `EXO_PKG_MANAGER`   | Force install package manager for `--install` (`pnpm`/`npm`/`yarn`) |
| `EXO_DEBUG=1`       | Print full error stacks from the CLI                                |
| `NO_COLOR`          | Disable terminal colors                                             |
