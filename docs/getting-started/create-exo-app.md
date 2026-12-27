# Create a project with create-exo-app

`create-exo-app` is the official scaffolding tool for exo. It is published as its own npm package
(`create-exo-app`), so it works without installing the framework first.

```bash
npx create-exo-app my-app
```

Package-manager runners resolve to the same binary:

```bash
pnpm create exo-app my-app
yarn create exo-app my-app
bun create exo-app my-app
```

Requirements: Node.js 22 or newer and any of npm, pnpm, yarn or bun.

## What the wizard asks

1. **Project name** — validated before anything is written. `My App` becomes the directory
   `My App` and the package name `my-app`.
2. **Directory** — defaults to `./<project-name>`; press Enter to accept.
3. **Template** — `minimal`, `dashboard`, `blog` or `forms`.
4. **Package manager** — asked only when it cannot be detected from the environment.
5. **Git repository** — asked only when `git` is available; accepted by default.

Every question has a sensible default, and `--yes` skips all of them.

## Options

| Option                       | Description                                              |
| ---------------------------- | -------------------------------------------------------- |
| `--template <name>`          | `minimal` (default), `dashboard`, `blog` or `forms`      |
| `--dir <path>`               | Target directory, relative to the current directory      |
| `--package-manager <name>`   | `npm`, `pnpm`, `yarn` or `bun`                           |
| `--install` / `--no-install` | Install dependencies after generating (default: install) |
| `--git` / `--no-git`         | Force or skip `git init`                                 |
| `-y`, `--yes`                | Non-interactive; accept defaults                         |
| `-t <name>`                  | Alias for `--template`                                   |
| `-h`, `--help`               | Print usage                                              |
| `-v`, `--version`            | Print the version                                        |
| `--`                         | Treat the rest of the arguments as the project name      |

Unknown options, unknown templates, unknown package managers, contradictory flags
(`--install --no-install`) and extra positional arguments are rejected with exit code 2 before
anything is written.

## Examples

```bash
# Interactive, then install and initialize git
npx create-exo-app my-app

# Non-interactive with a template
npx create-exo-app my-app --template dashboard --yes

# Nested directory and an explicit package manager
npx create-exo-app marketing --dir apps/marketing --package-manager pnpm

# Generate only; install later
npx create-exo-app my-app --yes --no-install --no-git
```

## Templates

| Template    | Routes                                   | Demonstrates                                                              |
| ----------- | ---------------------------------------- | ------------------------------------------------------------------------- |
| `minimal`   | `/`, `/about`                            | App shell, two pages, a reactive `state()` counter, global CSS            |
| `dashboard` | `/`, `/dashboard`, `/dashboard/activity` | Nested layouts, persistent sidebar, loaders, loading boundary, tables     |
| `blog`      | `/`, `/blog/[slug]`, not-found           | Loaders, dynamic routes, `notFound()`, `useHead()` metadata, article data |
| `forms`     | `/`, `/feedback`                         | Route action validation, `use server` action, pending state, field errors |

Each template is a complete, responsive application with accessible markup, realistic content and
no placeholder TODOs. They are maintained in `packages/create-exo-app/templates` and are the same
templates used by `exo create`.

## Generated project

```
my-app/
├── src/
│   ├── app.tsx            # document shell
│   ├── app.css
│   ├── components/
│   └── pages/             # file-based routes
├── public/
├── package.json
├── exo.config.ts
├── tsconfig.json
├── .gitignore
└── README.md
```

`package.json` pins `@fumaly/exo` at the matching release, sets `"type": "module"` and defines the
standard scripts:

```json
{
  "scripts": {
    "dev": "exo dev",
    "build": "exo build",
    "start": "exo start",
    "routes": "exo routes",
    "check": "exo check",
    "typecheck": "tsc --noEmit"
  }
}
```

`tsconfig.json` uses `"jsx": "react-jsx"` with `"jsxImportSource": "@fumaly/exo"`, strict mode and
bundler module resolution.

## Package manager selection

1. `--package-manager`.
2. `npm_config_user_agent` (set by `npm exec`, `pnpm create`, `yarn create`, `bunx`).
3. A lockfile in the target directory.
4. The first available executable, preferring `pnpm`, then `yarn`, `bun`, `npm`.
5. `npm`.

The install command is `npm install`, `pnpm install`, `yarn install` or `bun install`; the dev
command is printed with the same manager. If the chosen executable is missing, generation stops
before writing anything. If an install fails, the project is kept and the exact retry command is
printed — the scaffolder never silently switches package managers mid-way.

## Safety guarantees

- Project names are validated (`/`, `\`, control characters and shell metacharacters are rejected).
- No shell interpolation: children are spawned with argument arrays.
- A non-empty target directory is never overwritten; an empty directory is reused.
- Symlinked targets are refused, and symbolic links inside templates are refused.
- A failed copy removes the partially written project.
- `git init` failures are reported but never delete the project.

## Troubleshooting

**`The directory "..." already exists and is not empty`** — pick another name or `--dir`. Existing
files are never changed or deleted.

**`Could not install dependencies`** — the project is complete. `cd` into it and run the printed
install command. Check registry access and credentials.

**`git was not found`** — install git or pass `--no-git`.

**The app cannot resolve `@fumaly/exo`** — the generated `package.json` pins `^<version>`. If that
version is unavailable in your registry, install the package from the registry you trust.

**`Unknown option "--x"`** — run `create-exo-app --help` for the supported options.

## Relation to `exo create`

`npx @fumaly/exo create my-app` remains supported and produces the same project: the CLI imports
`scaffoldProject` from `create-exo-app`. `create-exo-app` is the recommended interface because it
can run (and update) independently of the framework CLI.
