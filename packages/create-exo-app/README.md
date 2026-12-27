# create-exo-app

The official project scaffolding tool for [exo](https://github.com/fumaly/exo) — a full-stack
TypeScript framework with JSX components, fine-grained reactivity, file-based routing, SSR and
hydration.

```bash
npx create-exo-app my-app
```

or with any package manager runner:

```bash
pnpm create exo-app my-app
yarn create exo-app my-app
bun create exo-app my-app
```

`create-exo-app` is independent of the exo CLI. It runs with Node.js 22+, asks a few questions, and
writes a complete project that installs `@fumaly/exo` from npm.

## Usage

```
create-exo-app [project-name] [options]
```

| Option                       | Description                                                 |
| ---------------------------- | ----------------------------------------------------------- |
| `--template <name>`          | `minimal` (default), `dashboard`, `blog` or `forms`         |
| `--dir <path>`               | Target directory (defaults to `./<project-name>`)           |
| `--package-manager <name>`   | `npm`, `pnpm`, `yarn` or `bun`                              |
| `--install` / `--no-install` | Install dependencies (default: install)                     |
| `--git` / `--no-git`         | Initialize a git repository (default: ask, then `git init`) |
| `-y`, `--yes`                | Accept defaults, never prompt (non-interactive)             |
| `-t <name>`                  | Shorthand for `--template`                                  |
| `-h`, `--help`               | Print usage                                                 |
| `-v`, `--version`            | Print the version                                           |
| `--`                         | Treat the remaining arguments as the project name           |

Examples:

```bash
npx create-exo-app my-app
npx create-exo-app my-app --template dashboard
npx create-exo-app my-app --template blog --package-manager pnpm
npx create-exo-app my-app --template forms --yes
npx create-exo-app my-app --yes --no-install --no-git
npx create-exo-app "My Marketing Site" --dir apps/marketing
```

The wizard asks for:

1. **Project name** — validated before anything is written.
2. **Directory** — defaults to `./<project-name>`.
3. **Template** — minimal, dashboard, blog or forms.
4. **Package manager** — only when it cannot be detected.
5. **Git repository** — only when `git` is available.

With `--yes`, every question is skipped: the name comes from the argument, the template defaults to
`minimal`, the package manager is detected, and dependencies are installed unless `--no-install`
was passed.

## Templates

| Template    | What it demonstrates                                                                   |
| ----------- | -------------------------------------------------------------------------------------- |
| `minimal`   | The smallest useful app: one layout, two pages, a reactive counter, global styles.     |
| `dashboard` | Nested layouts, a persistent sidebar, loaders, a loading boundary and example data.    |
| `blog`      | A listing, a dynamic `[slug]` route, loaders, `notFound()` and per-page metadata.      |
| `forms`     | A route action with server validation, a `use server` action and pending/error states. |

Every template is a real, runnable exo application. Templates live in `templates/` in this package
and are copied verbatim, with `__EXO_APP_NAME__`, `__EXO_APP_TITLE__` and `__EXO_VERSION__`
placeholders filled in.

## Generated project

```
my-app/
├── src/
│   ├── app.tsx            # document shell rendered on every route
│   ├── app.css            # global styles
│   ├── components/
│   └── pages/             # file-based routes
├── public/                # static assets served from /
├── package.json
├── exo.config.ts
├── tsconfig.json
├── .gitignore
└── README.md
```

Scripts in the generated `package.json`:

```json
{
  "dev": "exo dev",
  "build": "exo build",
  "start": "exo start",
  "routes": "exo routes",
  "check": "exo check",
  "typecheck": "tsc --noEmit"
}
```

## Package manager selection

The scaffolder chooses a package manager in this order:

1. `--package-manager`.
2. `npm_config_user_agent` (set by `npm exec`, `pnpm create`, `yarn create`, `bunx`).
3. A lockfile in the target directory (`pnpm-lock.yaml`, `yarn.lock`, `bun.lockb`, `package-lock.json`).
4. The first available executable (`pnpm`, `yarn`, `bun`, `npm`).
5. `npm`.

If the selected executable is missing, generation stops with an actionable message and the project
is left in place; the scaffolder never silently switches managers after a partial install.

## Safety

- Project names are validated and never interpolated into a shell command.
- Subprocesses are spawned with argument arrays (no shell).
- A non-empty target directory is never overwritten.
- Symbolic links in the templates are refused.
- A failed copy removes the partially written project.
- A failed dependency install keeps the project and prints the exact retry command.
- `git init` failures are reported but never delete the project.

## Programmatic API

```ts
import { scaffoldProject } from 'create-exo-app/scaffold';
import { TEMPLATES } from 'create-exo-app/templates';

await scaffoldProject({
  projectName: 'my-app',
  template: 'blog',
  packageManager: 'pnpm',
  install: true,
  git: true,
});
```

`@fumaly/exo`'s `exo create` command calls the same `scaffoldProject` function, so both creation
paths stay in sync. `create-exo-app` is the recommended entry point.

## Troubleshooting

**"The directory ... already exists and is not empty"** — choose another name or `--dir`, or remove
the directory yourself. The scaffolder never deletes user files.

**"Could not install dependencies"** — the project was created; run the printed install command
inside it. Common causes are offline networks and missing registry credentials.

**"git was not found"** — install git or pass `--no-git`. The project is still complete.

**The generated project cannot find `@fumaly/exo`** — the template pins `^<version>`. If that
version is not on the registry you are using, install the package explicitly from the source you
trust.

## Development

```bash
pnpm --filter create-exo-app run build
pnpm --filter create-exo-app run typecheck
pnpm vitest run --project unit packages/create-exo-app
```

## License

MIT
