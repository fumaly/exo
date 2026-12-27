# Testing exo applications and the framework

## Commands

Run these from the repository root:

```bash
pnpm install
pnpm build          # release bundle and published types, required before typechecking examples
pnpm typecheck      # root sources and every example
pnpm lint           # Biome formatting and lint rules
pnpm test:unit      # package unit tests
pnpm test:integration
pnpm test           # both vitest projects
pnpm bench          # reproducible runtime micro-benchmarks
pnpm pack:check     # npm pack --dry-run with the prepack build
```

## Test layout

- `packages/*/test` contains unit tests next to each package: VNode handling,
  reactivity, context, lifecycle, JSX runtime, the DOM renderer, hydration,
  routing, the HTTP pipeline, actions, cookies, sessions, the compiler and the
  bundler.
- `tests/integration` contains integration and end-to-end tests. The global
  setup packs the real tarball on every run, so a stale build cannot pass.
- `tests/fixtures/showcase` is a full application used for SSR, middleware,
  security headers, loaders, actions, forms, nested layouts and hydration.
- `tests/integration/hydrate-harness.mjs` hydrates the production client bundle
  in happy-dom and reports the resulting DOM behavior as JSON.

## What the integration suite covers

The suite creates a project with `exo create`, installs the tarball with npm,
type-checks the generated project and all public subpath exports, runs
`exo inspect`, `exo check` and `exo upgrade --dry-run`, exercises `exo dev`
(SSR, CSS, API, public files, 404, rebuilds), `exo build`, and `exo start`.
Every example is built and served over HTTP. The showcase fixture also submits
forms without JavaScript, invokes server actions from the browser stub, verifies
CSRF protection and checks session cookies.

## Writing a test

Unit tests use Vitest and import workspace sources through the aliases in
`vitest.config.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { computed, state } from '@fumaly/exo-core';

describe('computed', () => {
  it('invalidates when a dependency changes', () => {
    const count = state(1);
    const doubled = computed(() => count.value * 2);
    count.value = 4;
    expect(doubled.value).toBe(8);
  });
});
```

For DOM behavior, install happy-dom and mount real components rather than
mocking the renderer. For server behavior, use `createRequestHandler` with a
standard `Request` and assert on the standard `Response`.

## Production checks

`pnpm build` must be run before `pnpm typecheck` because examples resolve
`@fumaly/exo` through the generated `dist/types` declarations. A release should
also pass `pnpm test:integration`, which installs the packed tarball into a
temporary consumer app and performs the external-consumer check.
