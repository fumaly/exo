# Introduction

@fumaly/exo is a full-stack JavaScript framework for building web applications. It is **standalone**: its JSX runtime, component system, renderer, reactivity, router, HTTP server, compiler pipeline, bundler and CLI are all implemented by the framework itself.

## What @fumaly/exo is

- **A component model.** You write TSX; @fumaly/exo compiles it with its own automatic JSX runtime (no React) and renders it on the server and in the browser.
- **A reactive runtime.** `state()`, `effect()`, `memo()`, `computed()` and `cleanup()` form a small dependency-tracking system. Components re-render when the reactive values they read change.
- **A router.** Files under `src/pages/` become routes. Modules under `src/pages/api/` become HTTP endpoints using standard `Request`/`Response` objects.
- **A build system.** `exo dev` serves and rebuilds your app as you edit; `exo build` produces a self-contained production server bundle plus hashed client assets.

## What @fumaly/exo is not

@fumaly/exo is not a wrapper around another framework. React, Vue, Svelte, Next.js, Nuxt, Remix and Vite are neither imported nor embedded. The only third-party runtime dependency is [esbuild](https://esbuild.github.io), used as a low-level TypeScript/TSX-to-JavaScript transpiler and bundling engine. @fumaly/exo owns all framework behavior, public APIs and orchestration on top of it.

## Should you use it?

v0.1.0 is a **foundation release**. It is complete and tested for its scope (see below), but it is not a mature ecosystem. Use it to explore the architecture, build small full-stack apps, and follow along as the framework grows.

## Limitations

Version 0.1.0 does not include:

- Streaming SSR, server components (in the React sense), or edge runtimes
- In-place HMR — the dev server reloads the full page on change
- Client-side navigation or a client router — links are full page loads
- Server-to-client state transfer — hydration re-creates state from initial values
- Catch-all routes (`[...slug]`), nested layouts, middleware, data loaders
- Suspense, concurrent rendering, portals, refs, context APIs
- A CSS language, preprocessor, or CSS-in-JS — plain CSS files and inline style objects only
- `dangerouslySetInnerHTML` — deliberately not supported; there is no raw HTML injection channel

These are future work, not hidden failures. Everything documented in these pages exists and is covered by the test suite.

## Next steps

- [Installation](./installation.md)
- [Quick start](./quick-start.md)
- [Project structure](./project-structure.md)
