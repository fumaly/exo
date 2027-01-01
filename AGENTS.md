# AGENTS.md

Repository notes for coding agents working on jango-web.

## Commands

```bash
pnpm install
pnpm build            # writes dist/ (framework) and packages/create-jango-app/dist
pnpm typecheck        # root sources plus every example
pnpm lint             # biome check
pnpm lint:fix
pnpm test:unit
pnpm test:integration # packs both tarballs into .jango-test/, then runs consumers
pnpm verify:packages  # checks the contents of both release tarballs
```

`pnpm build` must run before `pnpm typecheck` and before the integration suite: examples and generated projects resolve `jango-web` through `dist/types`.

## Layout

- `src/`: public entry points of the published `jango-web` package, re-exporting from `packages/*`
- `packages/*`: workspace packages; `packages/create-jango-app` is the standalone scaffolder published as `create-jango-app`
- `templates/`: project templates used by both `jango create` and `create-jango-app`; the builds copy them into each package
- `examples/`: workspace apps used by the integration suite
- `tests/integration`: external-consumer tests that install the packed tarballs
- `packages/bundler/src/deploy/`: deployment adapters (vercel, netlify, cloudflare workers/pages, static, node); they consume the build report and `dist/server/handler.js` instead of rebuilding

## Conventions

- Public names use the `jango` prefix: `JangoComponent`, `jango.config.ts`, `JANGO_*` environment variables, `jango_csrf`, `/_jango/*` endpoints.
- Prose uses the package name `jango-web` and the framework name `Jango`. The CLI command stays lowercase: `jango dev`.
- Documentation must match implemented behavior. Undocumented features and placeholder subsystems are not accepted.
- Deployment artifacts are only "supported" when a real app builds and runs: `packages/bundler/test/deploy.test.ts` and `tests/integration/deploy.test.ts` execute the emitted function/worker bundles, and Cloudflare output is validated with `wrangler deploy --dry-run` / `wrangler dev`.
- Vercel is the only platform whose adapter also runs during a plain `jango build` (`VERCEL=1`), because Vercel runs the build command itself and then reads `.vercel/output`. Never gate that emission behind a flag Vercel cannot pass.
- `tests/integration/vercel.test.ts` serves `.vercel/output` with a Build Output API router and hydrates the emitted client bundle, so a change to the Vercel `config.json` routes or the function entry fails there instead of on a deployment.
