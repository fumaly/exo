# Architecture

@fumaly/exo is a pnpm monorepo. The published `@fumaly/exo` package is built from these workspace packages; internal names never leak into published metadata because the release build bundles everything.

```
packages/
├── shared       VNode data structures, HTML/SVG tables, config schema + validation
├── core         createElement/h, child normalization, component(), the reactive system
├── jsx-runtime  jsx/jsxs/jsxDEV/Fragment + the JSX type namespace
├── client       DOM renderer: instances, keyed diffing, patching, hydration, unmounting
├── server       renderToString (HTML serialization), HTTP pipeline, Node<->web bridges
├── router       file-based route discovery, matching, precedence, conflict detection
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
  → static file? (traversal-safe resolution, hashed files immutable)
  → route match (router)
      api  → module handler for the method (405 + Allow otherwise)
      page → renderToString(App(Page)) → document shell (css links + entry script)
  → 404 / 405 / 413 / 500 handling
Response (standard web) → Node
```

`createServer` wraps this for Node's HTTP module; the generated production entry pre-binds the routes and assets into `createRequestHandler` and listens.

## Build system (`compiler` + `bundler`)

All compilation goes through esbuild with exo's JSX configuration (`jsx: automatic`, `jsxImportSource: "@fumaly/exo"`, `jsxDev` in development). The bundler generates a virtual client entry per page (imports app + page, rebuilds route props from `location`, calls `hydrate`) and a virtual server entry (imports `createRequestHandler`, all route modules and the asset map).

- **Production**: one split client build (shared runtime chunks, hashed names) plus a self-contained server bundle; public files are copied; manifests are written.
- **Development**: the client build stays in memory and is served by the dev server; the SSR bundle is rebuilt into `.exo/dev/server-<n>.js` and hot-imported — the process never restarts on change. A dependency-free WebSocket pushes reload/error messages to a small injected dev client. Rebuilds are full page reloads (no in-place HMR) — stated plainly wherever the dev server is documented.

Guards ensure server-only modules (Node builtins, `@fumaly/exo/server`, API routes) can never enter the browser bundle.

## Release build (`scripts/build.mjs`)

- bundles the public runtime entries (`index`, `server`, `jsx-runtime`, `jsx-dev-runtime`) in **one** esbuild invocation with code splitting, so all subpaths share one runtime instance (single VNode class identity);
- bundles the CLI separately, with `esbuild` kept external as a runtime dependency, and ships the project template inside `dist/templates`;
- emits the declaration tree with `tsc`, then rewrites internal `@exo-js/*` specifiers to relative paths so the published types are self-contained;
- the result is a single publishable package with exactly one runtime dependency (`esbuild`).

## Tests

Unit tests live in each package (`packages/*/test`), integration tests in `tests/integration`: the integration suite packs the real tarball, runs `exo create` in a temp directory, `npm install`s the tarball, type-checks the generated project against the published types, exercises `exo dev` (SSR, hydration entry, CSS, API, public files, 404, live rebuild), `exo build` and `exo start`, then builds and serves all four examples. The bundler test additionally spawns the built production server of a fixture app and verifies it over HTTP.
