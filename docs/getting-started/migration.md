# Migration from v0.1.0

v0.2.0 is additive for applications that used the v0.1.0 API. The package stays
`@fumaly/exo`, the CLI stays `exo`, and the directory conventions under
`src/pages/` are unchanged.

## Upgrade

```bash
pnpm add @fumaly/exo@0.2.0
# or
npm install @fumaly/exo@0.2.0
```

`exo upgrade --dry-run` shows the package.json change before writing it; run
`exo upgrade` to apply and install it.

## What keeps working

- Root imports such as `import { component, state } from '@fumaly/exo'`
- Plain function components and `component()` wrappers
- Static, nested and dynamic routes (`[slug].tsx`)
- `renderToString`, `mount`, `hydrate`, the CLI commands and `exo.config.ts`
- API routes under `src/pages/api/` using standard `Request`/`Response`

## New public entry points

The v0.2.0 package adds subpath exports. Importing from the root still works,
but the narrower entry points make browser/server boundaries explicit:

| Import                | Contents                                                |
| --------------------- | ------------------------------------------------------- |
| `@fumaly/exo`         | components, reactivity, lifecycle, context, head, forms |
| `@fumaly/exo/router`  | `Form`, `Link`, `navigate`, `useLoaderData`, actions    |
| `@fumaly/exo/client`  | `mount`, `render`, `hydrate`, `unmount`                 |
| `@fumaly/exo/server`  | request context, cookies, sessions, middleware, SSR     |
| `@fumaly/exo/actions` | `invokeServerAction` for generated stubs                |

## New conventions

- `layout.tsx`, `loading.tsx`, `error.tsx` and `not-found.tsx` are recognized
  inside `src/pages/`.
- Catch-all routes use `[...path].tsx`; optional catch-all uses `[[...path]].tsx`.
- Route groups use `(name)/` directories and do not appear in URLs.
- Page and layout modules may export `loader`; pages may export `action`.
- Modules with `"use server"` under `src/actions/` become server actions.
- `exo.config.ts` accepts `data.staleTime`, `security.csp`,
  `security.allowNoOrigin` and a `plugins` array.

## Behavior changes

- Client navigation now transfers route and loader data; layouts are preserved
  across navigation.
- Provider values that change now replace their subtree so consumers read the
  new value.
- `renderToString` runs the document/head pipeline when rendering a full page.
- Streaming (`renderToStream`) emits the shell and async boundaries, not
  progressively hydrating streamed subtrees. See
  [SSR and hydration](../concepts/ssr-and-hydration.md#streaming-contract).

## Known limitations carried forward

HMR still performs a full page reload, `dangerouslySetInnerHTML` is still not
supported, and there is no React-style server component or edge runtime target.
