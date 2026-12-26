# Changelog

## 0.1.0

Initial release.

### Core

- Custom VNode-based component system with JSX/TSX via exo's own automatic JSX runtime (`jsx`, `jsxs`, `jsxDEV`, `Fragment`) — no React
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

- `exo create`, `exo dev`, `exo build`, `exo start`, `exo routes`, `--version`, `--help`
- Development server: file watching, in-memory client builds, hot-swapped SSR bundle (no process restarts), WebSocket-driven full page reloads, browser error overlay, automatic port selection
- Production builds: code-split hashed client chunks, CSS bundling, asset processing, public file copying, minification, source maps, self-contained server bundle (`node dist/server/entry.js`), output manifests
- Server-only module guards (Node builtins, `@fumaly/exo/server`, API routes) for the client bundle
- Typed configuration via `exo.config.ts` (`defineConfig`) with validation, environment variables (`EXO_PORT`/`EXO_HOST`) and CLI flag overrides

### Testing & docs

- 239 unit tests + 30 integration tests (including tarball-based consumer tests and full builds of four example apps)
- Documentation for every shipped feature, including the v0.1.0 limitations

### Tooling

- CI and release workflows install the pnpm version pinned in `package.json`, build before typechecking the examples, and pass lint/format checks
- The npm package is published as `@fumaly/exo`; the publish job refuses to run if `package.json` names a different package

### Known limitations

See [docs/getting-started/introduction.md](./docs/getting-started/introduction.md#limitations): no streaming SSR, server components, edge runtimes, in-place HMR (full page reloads only), client-side navigation, state transfer, catch-all routes, or CSS preprocessing in this release.
