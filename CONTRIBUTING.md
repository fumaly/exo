# Contributing to @fumaly/exo

Thanks for your interest in making @fumaly/exo better.

## Getting started

```bash
git clone https://github.com/fumaly/exo.git
cd exo
pnpm install
pnpm build      # builds dist/ — required for examples and the integration tests
```

## Common tasks

| Command                                                  | What it does                                                              |
| -------------------------------------------------------- | ------------------------------------------------------------------------- |
| `pnpm build`                                             | Build the release bundle (`dist/`) from the workspace sources             |
| `pnpm typecheck`                                         | TypeScript check for the workspace + examples                             |
| `pnpm lint`                                              | Biome lint + format check                                                 |
| `pnpm lint:fix`                                          | Apply lint/format fixes                                                   |
| `pnpm test:unit`                                         | Unit tests (per package)                                                  |
| `pnpm test:integration`                                  | End-to-end tests: pack tarball, create project, dev/build/start, examples |
| `pnpm test`                                              | Everything                                                                |
| `pnpm pack:check`                                        | `npm pack --dry-run` — verify the published package contents              |
| `pnpm --filter create-exo-app run build`                 | Build the scaffolder package (`dist/`, executable bin)                    |
| `pnpm vitest run --project unit packages/create-exo-app` | Scaffolder unit tests                                                     |

`pnpm build` runs before `pnpm test` automatically when `dist/` is missing (the integration global setup builds it).

## Repository layout

- `packages/*` — workspace packages (`shared`, `core`, `jsx-runtime`, `client`, `server`, `router`, `compiler`, `bundler`, `cli`, `create-exo-app`)
- `src/` — the public entry points bundled into the published `@fumaly/exo` package
- `packages/create-exo-app/` — the independently published scaffolder. Its `templates/` directory holds the four official templates (`minimal`, `dashboard`, `blog`, `forms`) and is the single source of truth for `create-exo-app` and `exo create`. The release build copies them to `dist/scaffold-templates`.
- `examples/` — runnable example apps (workspace packages)
- `tests/` — integration tests and fixtures
- `docs/` — the documentation site content
- `scripts/build.mjs` — the release build

See [docs/architecture.md](./docs/architecture.md) for how the pieces fit together.

## Making changes

1. Write code and tests. New behavior needs coverage — unit tests in the relevant `packages/*/test`, and end-to-end coverage in `tests/integration` when it touches the dev server, build or CLI.
2. Keep the public API documented. Every exported symbol used by app developers should appear in `docs/` and behave exactly as documented — do not document features that do not exist.
3. Run the full pipeline before opening a PR:

   ```bash
   pnpm typecheck && pnpm lint && pnpm test
   ```

4. Keep commits small and descriptive.

## Ground rules

- **Strict TypeScript.** No unexplained `any`, no silent error swallowing, no TODO-only subsystems.
- **No new runtime dependencies** without discussion. The framework intentionally depends only on esbuild at runtime.
- **No framework wrappers.** React/Vue/Svelte/Vite must not enter the runtime.
- **Honest docs and messages.** If something is not implemented, say so (like HMR being full page reloads in v0.1.0).
- Security-relevant changes: follow [SECURITY.md](./SECURITY.md) for reporting; keep the built-in escaping/traversal/body-limit guarantees intact.

## Reporting bugs

Open an issue with your Node version, @fumaly/exo version, a minimal reproduction, and what you expected instead.
