# Introduction

@fumaly/exo is a full-stack JavaScript framework for building web applications. It is **standalone**: its JSX runtime, component system, renderer, reactivity, router, HTTP server, compiler pipeline, bundler and CLI are all implemented by the framework itself.

## What @fumaly/exo is

- **A component model.** You write TSX; @fumaly/exo compiles it with its own automatic JSX runtime (no React) and renders it on the server and in the browser.
- **A reactive runtime.** `state()`, `effect()`, `memo()`, `computed()`, `batch()`, `untrack()` and `cleanup()` form a small dependency-tracking system. Components re-render when the reactive values they read change.
- **A full-stack router.** Files under `src/pages/` become routes, with dynamic segments, catch-all routes, nested layouts, route groups, loaders, loading/error boundaries and client navigation. Modules under `src/pages/api/` become HTTP endpoints using standard `Request`/`Response` objects.
- **Server actions and forms.** Modules marked `"use server"` run only on the server; the browser receives generated stubs. `<Form>` adds pending states, validation errors and redirect-after-submit.
- **A server runtime.** Middleware, cookies, signed sessions, JSON helpers, request body limits and CSRF protection are built in.
- **A build system.** `exo dev` serves and rebuilds your app as you edit; `exo build` produces a self-contained production server bundle plus hashed client assets.

## What @fumaly/exo is not

@fumaly/exo is not a wrapper around another framework. React, Vue, Svelte, Next.js, Nuxt, Remix and Vite are neither imported nor embedded. The only third-party runtime dependency is [esbuild](https://esbuild.github.io), used as a low-level TypeScript/TSX-to-JavaScript transpiler and bundling engine. @fumaly/exo owns all framework behavior, public APIs and orchestration on top of it.

## Should you use it?

v0.2.0 is a **full-stack release**. Every subsystem listed above is implemented in this repository and covered by unit, integration, DOM-environment and end-to-end tests, including a complete example application that exercises SSR, hydration, nested routing, loaders, actions and forms.

## Limitations

Version 0.2.0 does not include:

- Progressive hydration of streamed output — `renderToStream` emits a shell plus async-component boundaries, and hydration runs on the final DOM
- In-place HMR with state preservation — the dev server rebuilds and reloads the page
- Server components in the React sense, React Server Components, or an edge runtime target
- Concurrent rendering, Suspense in the React sense, portals, or refs
- A CSS language, preprocessor, or CSS-in-JS — plain CSS files and inline style objects only
- `dangerouslySetInnerHTML` — deliberately not supported; there is no raw HTML injection channel

These are documented boundaries, not hidden failures. Everything documented in these pages exists and is covered by the test suite.

## Next steps

- [Installation](./installation.md)
- [Quick start](./quick-start.md)
- [Project structure](./project-structure.md)
- [Migration from v0.1.0](./migration.md)
- [Testing](../development/testing.md)
