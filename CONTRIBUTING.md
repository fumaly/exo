# Contributing to jango.js

Thanks for helping with jango.js.

## Getting started

```bash
git clone https://github.com/fumaly/jango.git
cd jango
pnpm install
pnpm build      # builds dist/, required for the examples and integration tests
```

## Common tasks

| Command                 | What it does                                                          |
| ----------------------- | --------------------------------------------------------------------- |
| `pnpm build`            | Build both published packages from the workspace sources              |
| `pnpm typecheck`        | TypeScript check for the workspace and the examples                   |
| `pnpm lint`             | Biome lint and format check                                           |
| `pnpm lint:fix`         | Apply lint and format fixes                                           |
| `pnpm test:unit`        | Unit tests per package                                                |
| `pnpm test:integration` | End-to-end tests: pack tarballs, create projects, run dev/build/start |
| `pnpm test`             | Everything                                                            |
| `pnpm verify:packages`  | Check the contents of both release tarballs                           |

`pnpm test` builds the release bundles first when `dist/` is missing.

## Repository layout

- `packages/*`: workspace packages (`shared`, `core`, `jsx-runtime`, `client`, `server`, `router`, `compiler`, `bundler`, `cli`). `packages/create-jango-app` is the standalone scaffolder.
- `src/`: public entry points bundled into the published `jango.js` package
- `templates/`: the four project templates (`minimal`, `dashboard`, `blog`, `forms`) used by `jango create` and `create-jango-app`
- `examples/`: runnable example apps, built as workspace packages
- `tests/`: integration tests and fixtures
- `docs/`: documentation
- `scripts/build.mjs`, `scripts/build-create-app.mjs`: release builds for the two published packages

See [docs/architecture.md](./docs/architecture.md) for how the pieces fit together.

## Making changes

1. Write code and tests. New behavior needs unit tests in the relevant `packages/*/test`, plus end-to-end coverage in `tests/integration` when it touches the dev server, build or CLI.
2. Document every public export in `docs/`, and only document behavior that exists.
3. Run the full pipeline before opening a pull request:

   ```bash
   pnpm typecheck && pnpm lint && pnpm test
   ```

4. Keep commits small and descriptive.

## Ground rules

- Strict TypeScript. Avoid unexplained `any` and silent error swallowing.
- No new runtime dependencies without discussion.
- No framework wrappers. React, Vue, Svelte and Vite must not enter the runtime.
- Keep documentation and messages accurate. If something is not implemented, say so.
- For security-relevant changes, read [SECURITY.md](./SECURITY.md) and keep the escaping, path traversal and body-limit guarantees intact.

## Reporting bugs

Open an issue with your Node version, the jango.js version, a minimal reproduction, and what you expected instead.
