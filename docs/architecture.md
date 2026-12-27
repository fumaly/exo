# Architecture

@fumaly/exo is a pnpm monorepo. The published `@fumaly/exo` package is built from these workspace packages; internal names never leak into published metadata because the release build bundles everything.

```
packages/
├── shared       VNode data structures, HTML/SVG tables, config schema, plugin types + validation
├── core         createElement/h, child normalization, component(), the reactive system
├── jsx-runtime  jsx/jsxs/jsxDEV/Fragment + the JSX type namespace
├── client       DOM renderer: instances, keyed diffing, patching, hydration, unmounting
├── server       SSR/streaming, HTTP pipeline, middleware, cookies, sessions, actions, Node<->web bridges
├── router       route discovery/matching, nested layouts, loaders, data client, forms, actions client
├── compiler     esbuild integration: transforms, virtual modules, server-only guards, watching
├── bundler      build orchestration, generated entries, dev engine, dev WebSocket
└── cli          argument parsing and the exo commands
```

Dependency direction (no cycles): `shared` ← `core` ← `jsx-runtime`/`client` ← `server` ← `bundler` ← `cli`; `router` and `compiler` depend only on `shared`/esbuild.

## Runtime model

**VNodes** (`shared`) are the single source of truth. `createElement`/JSX produce them; the server serializes them to HTML; the browser renderer instantiates them into DOM instances. Both renderers agree on attribute mapping, boolean attributes, style objects and escaping rules (shared tables in `shared`), which is what makes server output hydratable.

**Reactivity** (`core`) is a dependency-tracking system: `state` signals subscribe effects; `effect` runs track reads; writes schedule microtask-batched re-runs. Component bodies are wrapped in **render effects** on the client: a component re-renders when the reactive values it reads change, and the resulting VNode tree is diffed against the previous one. Reactive cells created in a component body are cached per instance in call order (hooks rules). Render effects own the resources created during their render, so unmounting disposes everything.

**Renderer** (`client`): instances mirror the VNode tree. Patching matches children by key (falling back to positionally), reuses instances, and a final reorder pass normalizes DOM order — moving nodes rather than recreating them. Hydration walks the server DOM with a cursor; matched nodes are adopted (listeners attached), mismatches are replaced by client-rendered fallbacks.

## Request pipeline (`server`)

```
Request (standard web)
  → middleware (same-origin checks, cookies, locals)
  → static file? (traversal-safe resolution, hashed files immutable)
  → special endpoints: /_exo/data (client loaders), /_exo/actions/:id
  → route match (router)
      api  → module handler for the method (405 + Allow otherwise)
      page → run layout/page loaders
             → renderPageToString(layouts(App(Page))) → document shell
             → CSRF cookie, head metadata, serialized route state, entry script
  → 404 / 405 / 413 / 422 / 500 handling
Response (standard web) → Node
```

`createServer` wraps this for Node's HTTP module; the generated production entry pre-binds the routes, loaders, action registry and assets into `createRequestHandler` and listens.

## Build system (`compiler` + `bundler`)

All compilation goes through esbuild with exo's JSX configuration (`jsx: automatic`, `jsxImportSource: "@fumaly/exo"`, `jsxDev` in development). The bundler generates a virtual client entry per page (imports app + page, rebuilds route props from `location`, calls `hydrate`) and a virtual server entry (imports `createRequestHandler`, all route modules and the asset map).

- **Production**: one split client build (shared runtime chunks, hashed names) plus a self-contained server bundle; public files are copied; manifests are written.
- **Development**: the client build stays in memory and is served by the dev server; the SSR bundle is rebuilt into `.exo/dev/server-<n>.js` and hot-imported — the process never restarts on change. A dependency-free WebSocket pushes reload/error messages to a small injected dev client. Rebuilds are full page reloads (no in-place HMR) — stated plainly wherever the dev server is documented.

Guards ensure server-only modules (Node builtins, `@fumaly/exo/server`, API routes) can never enter the browser bundle.

## Release build (`scripts/build.mjs`)

- bundles the public runtime entries (`index`, `server`, `jsx-runtime`, `jsx-dev-runtime`) in **one** esbuild invocation with code splitting, so all subpaths share one runtime instance (single VNode class identity);
- bundles the CLI separately, with `esbuild` kept external as a runtime dependency, and bundles the `create-exo-app` scaffolder into it so `exo create` needs no extra dependency;
- copies the official templates from `packages/create-exo-app/templates` to `dist/scaffold-templates`, which is where the bundled scaffolder looks at runtime;
- emits the declaration tree with `tsc`, then rewrites internal `@fumaly/exo-*` and `@fumaly/exo/<subpath>` specifiers (including `import("...")` type references) to paths inside `dist/types`, so the published types are self-contained and do not reference workspace files;
- the result is a single publishable package with exactly one runtime dependency (`esbuild`).

`packages/create-exo-app` is built and published separately (`tsc` → `dist/`, `templates/` shipped
as-is). It has no dependency on the framework package at build time or runtime; generated projects
depend on `@fumaly/exo` from the registry.

## Tests

Unit tests live in each package (`packages/*/test`). Integration tests in `tests/integration` pack the real tarballs on every run, run `exo create` in a temp directory, `npm install` the tarball, type-check the generated project against the published types, and exercise `exo inspect`, `exo check`, `exo upgrade --dry-run`, `exo dev` (SSR, hydration entry, CSS, API, public files, 404, live rebuild), `exo build` and `exo start`. The showcase fixture covers nested layouts, loaders, route groups, actions, forms, middleware, sessions and security headers; the bundler test spawns the built production server of a fixture app and verifies it over HTTP. A second consumer test installs the packed `create-exo-app`, generates all four templates, installs the packed framework in each, and type-checks, builds, serves and hydrates them.
