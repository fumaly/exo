# Changelog

Releases up to 0.3.0 were published as `@fumaly/exo`, with `exo` as the CLI command. The entries
below use the current names.

## 0.4.2

The Vercel deployment fix. A project connected to Vercel now deploys without extra configuration.

### Deployment

- `jango build` now emits the Vercel Build Output API directory (`.vercel/output`) whenever
  `VERCEL=1` is set, so a Git-connected Vercel project deploys without a framework preset, a
  `vercel.json` or a custom build command. Previously only `--target vercel` or `deploy.target` ran
  the adapter; a plain `npm run build` wrote `dist/` only and Vercel served the `public/` directory
  (no `index.html`), which returned `404: NOT_FOUND` for every route.
- `jango build` warns when it runs on Vercel with another deploy target, because Vercel only serves
  `.vercel/output`.
- The Vercel adapter fails with a clear error when the emitted function or static manifest is
  missing, reports `vercel.json` keys that bypass the Build Output API (`builds`, `framework`,
  `outputDirectory`), and rejects an unparsable `vercel.json`.
- Vercel deployment guide and the full-stack example cover the zero-config Git flow and the
  `404: NOT_FOUND` troubleshooting path.

## 0.4.1

The deployment and reliability release. One production build now targets Vercel, Netlify,
Cloudflare Workers, Cloudflare Pages, Node.js servers and static hosting, and the build fails
instead of reporting success when a required artifact is missing.

### Deployment adapters

- `jango build --target <platform>` and `jango deploy [--target <platform>]` emit platform
  artifacts without re-running the compiler or bundler: Vercel Build Output API v3
  (`.vercel/output`), Netlify Functions 2.0 (`netlify/functions/ssr.mjs` plus `netlify.toml`),
  Cloudflare Workers (`dist/deploy/cloudflare/worker.js` plus `wrangler.toml`), Cloudflare Pages
  (`dist/deploy/cloudflare-pages` with `_worker.js` and `_routes.json`), a prerendered static
  directory (`dist/deploy/static`) and the existing Node.js server.
- Targets resolve from `--target`, then `deploy.target`, then CI environment variables
  (`VERCEL`, `NETLIFY`, `CF_PAGES`, `CLOUDFLARE_WORKERS`/`WORKERS_CI`).
- Adapters reuse `dist/client` and a new platform-neutral `dist/server/handler.js` bundle.
- Existing `netlify.toml` and `wrangler.toml` files are preserved; the adapter prints the settings
  to add instead of overwriting them.
- `.vercel/project.json` survives rebuilds, so `vercel deploy --prebuilt` keeps its project link.
- `jango preview` builds and serves the production output on port 4173.

### Build

- The build writes `dist/server/handler.js` (serverless handler) next to `dist/server/entry.js`.
- Required artifacts are verified after every build: server entry, handler bundle, client manifest,
  every page chunk and every page stylesheet. Missing or empty files fail the build.
- Server and handler build warnings are reported with the client warnings.
- Source maps are reported as `sourcemap` outputs instead of `asset` outputs.

### Runtime

- `server.streaming` streams page HTML through the request pipeline; the streaming path shares the
  document shell, CSP nonce, inline state and asset tags with the buffered path.
- `server.trustProxy` honours `X-Forwarded-Host`/`X-Forwarded-Proto` for absolute URLs and cookies.
- The generated production entry handles SIGINT/SIGTERM, and `close({ timeout })` lets in-flight
  requests finish before sockets are destroyed.
- 4xx responses (bad payloads, oversized bodies, traversal attempts, not-found) no longer go through
  `onError` or the console; only 5xx failures do.
- CSP nonces use Web Crypto instead of `node:crypto`, so the handler runs on edge runtimes.
- Malformed request URLs return `400` instead of throwing.

### Documentation

- New deployment guides for Vercel, Netlify, Cloudflare Workers, Cloudflare Pages, Node.js hosting
  and static hosting, plus an adapter overview with platform differences and troubleshooting.
- CLI, configuration, server API and production-build references cover the new commands and options.

## 0.4.0

The Jango release. The previous names (`@fumaly/exo`, `exo`, `create-exo-app`) are gone; releases
before this one were published under them.

### Renamed

- npm package and JSX import source: `jango-web`. CLI command: `jango`.
- Configuration file: `jango.config.ts` (was `exo.config.ts`).
- Environment variables: `JANGO_PORT`, `JANGO_HOST`, `JANGO_DEBUG`, `JANGO_TEMPLATES_DIR`.
- Cookies, headers and endpoints: `jango_csrf`, `x-jango-csrf`, `/_jango/data`, `/_jango/actions`.
- Public types: `Exo*` became `Jango*` (`JangoComponent`, `JangoHTMLAttributes`, `JangoPlugin`, and
  so on).

### New package: `create-jango-app`

- `npx create-jango-app my-app` is the standalone scaffolder again.
- `jango create` and `create-jango-app` share one implementation and the same four templates:
  `minimal`, `dashboard`, `blog` and `forms`.
- The package is self-contained: it bundles the scaffolder and its templates, so it installs and
  runs without the framework.
- Both packages are built, verified and published together by the release workflow.

### Documentation

- Removed the internal v0.3.0 audit and progress reports.
- Rewrote the README and the documentation prose.
- Added a rename guide to the migration documentation.

## 0.3.0

The stability and developer-experience release. The runtime API is unchanged; the milestone fixes
confirmed defects, tightens lifecycle/reactivity semantics, and adds the official, independently
published project scaffolder.

### New package: the project scaffolder

- `npx create-jango-app my-app` (published in 0.3.0 as `create-exo-app`) with interactive prompts (name, directory, template, package manager, git)
- Non-interactive `--yes`, plus `--template`, `--dir`, `--package-manager`, `--install/--no-install`,
  `--git/--no-git`, `--help`, `--version`
- Four complete templates: `minimal`, `dashboard`, `blog`, `forms`
- Package-manager detection (flag → user agent → lockfile → available binary → npm) with actionable
  errors and no silent switching
- Safe generation: name validation, package-name normalization, empty-directory reuse,
  non-empty-directory refusal, symlink refusal, cleanup on copy failure, install/git failures that
  keep the project
- Programmatic API (`create-jango-app/scaffold`) shared with `jango create`

### Framework fixes

- `notFound()` / `NotFoundError` in shared, router and server: loaders and actions can render the
  not-found boundary with a 404 status (page HTML and data payload)
- `onUpdate()` runs after the next re-render of its component and is disabled during SSR
- `computed()` detaches dependencies before recomputing, so conditional derivations stop
  recomputing on values they no longer read
- SSR mode is reference counted (`beginSSR`/`endSSR`), fixing overlapping async renders
- `jango create` delegates to the shared scaffolder and gains `--template` / `--dir`
- Release build bundles the scaffolder into the CLI and ships `dist/scaffold-templates`; template
  `.gitignore` is shipped as `_gitignore` so it survives `npm pack`

### Tests and docs

- New unit suites: reconciliation, navigation, cookies, security, streaming cancellation,
  reactivity edge cases, and the scaffolder (47 tests)
- New consumer integration test: installs both tarballs, generates all four templates, type-checks,
  builds, serves and hydrates them
- A dedicated project creation guide, and updated getting-started, CLI, architecture, testing and
  migration documentation

## 0.2.0

The second release turns Jango into a full-stack framework: nested routing, server-side data loading, server actions, forms, middleware, streaming SSR and a plugin API.

### Core runtime

- Context API (`createContext`, `useContext`, `<Context.Provider>`) for server, hydration and client rendering
- `ErrorBoundary` component plus `createRouteErrorTree` for route-level error boundaries
- Lifecycle hooks: `onMount`, `onUpdate`, `onUnmount`, `onCleanup`
- Head management: `useHead`, `HeadCollector`, `mergeHead`, `serializeHead`, `applyHeadConfig`
- Async components: server-rendered inside `<!--jango-async-->` markers and completed on the client
- `signal()` / `Signal` alias, `batch()`, `untrack()`, `computed()` invalidation fixes, owned effect cleanup and render-effect isolation
- Fixed a client renderer bug where child component render effects were disposed on parent re-render
- Context providers now replace their subtree when the provided value changes, so consumers always observe the new value

### Rendering

- `renderToString` now supports the document/head pipeline, async components and server actions
- `renderToStream` emits a shell plus async-component boundaries; the compatibility contract is documented (no progressive hydration)
- Head and route metadata rendered from loaders; client navigation keeps `<head>` in sync
- Improved hydration: route data and action data are transferred in the initial payload, mismatch diagnostics remain, fragments/form elements hydrate correctly

### Router

- Static, dynamic, catch-all (`[...path]`) and optional catch-all (`[[...path]]`) routes
- Nested layouts, route groups `(marketing)`, `layout.tsx`, `loading.tsx`, `error.tsx`, `not-found.tsx`
- Route loader data (layout + page), route params/query, redirects
- Client navigation with `navigate`, `<Link>`, `useRouter`, history integration, stale-while-revalidate cache
- `useLoaderData`, `useActionData`, `useNavigation`, `useParams`, `useQuery`, `useRoute`, `useMetadata`
- Data endpoint (`/_jango/data`) and action endpoint (`/_jango/actions/:id`)
- API routes are excluded from the browser route table

### Server

- Request context (`getRequestContext`, `tryGetRequestContext`), middleware (`defineMiddleware`, `composeMiddleware`)
- Cookie parsing/serialization with secure defaults and signed session helpers
- JSON helpers, redirects, HTTP errors, request body limits (`413`), graceful shutdown
- CSRF protection for actions and same-origin checks for state-changing requests
- Server actions: `"use server"` discovery, generated client stubs, server-only execution, argument serialization and validation hooks
- `"use client"` / `"use server"` boundary enforcement; server-only modules never enter the browser bundle

### Forms and data

- `<Form>` and `<SubmitButton>` with progressive enhancement
- Pending state, field/form errors, action data, redirect-after-submit
- Form serialization, CSRF token integration, validation hooks independent of a validation library
- Route loaders integrate with SSR, client navigation, layouts, actions and error boundaries

### Compiler, bundler and dev server

- Server-only export stripping now preserves template literals and default exports
- Client/server compilation with automatic JSX runtime, source maps and deterministic output
- Code splitting, content hashing, CSS extraction, asset copying, manifests and minification
- Framework plugin API (`definePlugin`) with configuration, resolution, transform, build, dev, server and close hooks
- Dev server: incremental rebuilds, full-page reload fallback, error overlay, port fallback, source maps

### CLI

- `jango inspect` (human/JSON project inspection)
- `jango check` (configuration, route and TypeScript validation)
- `jango upgrade` (update `jango-web` and install)
- Existing `create`, `dev`, `build`, `start`, `routes` commands retained

### Fixes and quality

- Fixed compiler template-literal masking that could remove `export default` after a template literal
- Fixed layout loader data on the client (page/components no longer inherit the last layout's index)
- Fixed form submissions targeting a different route (the router now navigates before applying action data)
- `<Form action={serverAction}>` now applies the returned value to `useActionData()`; pending state resets when serialization or the request fails
- Added tests for provider chains, provider value updates, plugin lifecycle, compiler analysis and a full showcase application (SSR, hydration, navigation, actions, forms, loaders)
- Added `examples/dashboard` (nested layouts/loaders) and `examples/forms` (route action plus server action forms)
- Updated `jango-web` package metadata to 0.2.0

### Known limitations

- Streaming is shell + async boundaries; there is no progressive hydration of streamed subtrees
- HMR performs a full page reload; state is not preserved across edits
- No server components in the React sense, no edge runtime target, no CSS preprocessor
- `dangerouslySetInnerHTML` remains intentionally unsupported; use elements or explicit server-rendered strings

## 0.1.0

Initial release.

### Core

- Custom VNode-based component system with JSX/TSX via Jango's own automatic JSX runtime (`jsx`, `jsxs`, `jsxDEV`, `Fragment`): no React
- `component()` wrapper; plain function components work identically
- Children: text, numbers, nested arrays, fragments, keyed children; `null`/booleans render nothing
- HTML + SVG intrinsic elements with shared attribute mapping and case-sensitive SVG attributes
- Reactive primitives: `state()`, `effect()`, `memo()`, `computed()`, `cleanup()`, `flushEffects()` with dependency tracking, microtask batching, cycle guards and per-component cell caching
- Development warnings for invalid children/props, `ref` and `dangerouslySetInnerHTML` usage, duplicate keys and hydration mismatches

### Server

- `renderToString` HTML serialization: escaping for all text and attributes, void elements, boolean attributes, style objects, textarea values, deterministic output
- Security: no event handler serialization, `javascript:`/`vbscript:` URL blocking, `data:` URL allowlist (images/fonts), no raw HTML injection channel
- `createServer` Node HTTP server with standard `Request`/`Response` handling, graceful shutdown and request body limits (1 MiB default)
- `createRequestHandler` pipeline: static assets with path traversal protection, routing, API routes, SSR pages, 404/405/413/500 handling, safe production error responses

### Router

- File-based routing under `src/pages/`: static, nested and dynamic routes (`[param]`), query parameters, custom 404 page, route conflict detection, precedence rules
- Route manifest generation for development and production builds

### Client

- DOM renderer with `mount`, `render`, `hydrate`, `unmount`
- Keyed/positional child reconciliation, attribute and event patching, component render effects, lifecycle cleanup on unmount
- Hydration that preserves server DOM nodes and falls back to client rendering on mismatch

### Build & CLI

- `jango create`, `jango dev`, `jango build`, `jango start`, `jango routes`, `--version`, `--help`
- Development server: file watching, in-memory client builds, hot-swapped SSR bundle (no process restarts), WebSocket-driven full page reloads, browser error overlay, automatic port selection
- Production builds: code-split hashed client chunks, CSS bundling, asset processing, public file copying, minification, source maps, self-contained server bundle (`node dist/server/entry.js`), output manifests
- Server-only module guards (Node builtins, `jango-web/server`, API routes) for the client bundle
- Typed configuration via `jango.config.ts` (`defineConfig`) with validation, environment variables (`JANGO_PORT`/`JANGO_HOST`) and CLI flag overrides

### Testing & docs

- 239 unit tests + 30 integration tests (including tarball-based consumer tests and full builds of four example apps)
- Documentation for every shipped feature, including the v0.1.0 limitations

### Tooling

- CI and release workflows install the pnpm version pinned in `package.json`, build before typechecking the examples, and pass lint/format checks
- The npm package is published as `jango-web`; the publish job refuses to run if `package.json` names a different package

### Known limitations

See [docs/getting-started/introduction.md](./docs/getting-started/introduction.md#limitations): no streaming SSR, server components, edge runtimes, in-place HMR (full page reloads only), client-side navigation, state transfer, catch-all routes, or CSS preprocessing in this release.
