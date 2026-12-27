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

## Migration from v0.2.0 to v0.3.0

v0.3.0 is a compatibility release: the framework API is unchanged. Applications keep importing the
same subpaths, using the same route conventions and the same `exo.config.ts`.

### Upgrade

```bash
pnpm add @fumaly/exo@0.3.0
# or
npm install @fumaly/exo@0.3.0
```

### New: `create-exo-app`

```bash
npx create-exo-app my-app
```

The scaffolder is an independent package with four templates (`minimal`, `dashboard`, `blog`,
`forms`). `npx @fumaly/exo create my-app` still works and now uses the same implementation. See
[create-exo-app](./create-exo-app.md).

### Behaviour changes worth knowing

- **`notFound()`** is available from `@fumaly/exo/router` and from `@fumaly/exo`. Throwing it from
  a loader or action renders the not-found boundary with a 404 status instead of the error
  boundary. Existing error handling is unchanged.
- **`onUpdate()`** now runs exactly once after the next re-render of the component, and never
  during server rendering. If you relied on it running during SSR (unsupported), move that work to
  `onMount()` or an effect.
- **`computed()`** releases dependencies it no longer reads. Values that previously stayed
  subscribed to unrelated signals stop recomputing; observable behavior is the same except for
  fewer recomputations.
- **Concurrent SSR** is reference counted, so overlapping async renders no longer disable each
  other's SSR mode. No API change.
- **`exo create`** gained `--template` and `--dir`, and installs dependencies only with
  `--install` (unchanged). Its output text now reports the template and the package manager.
- **Template layout**: the generated project now contains `src/pages/index.tsx`, `src/pages/about.tsx`,
  `src/components/Counter.tsx`, `src/app.css` and `public/favicon.svg`. The previous template's
  `src/pages/api/hello.ts` example route is not included in `minimal`; add API routes under
  `src/pages/api/` as documented.

### Breaking changes

None to the runtime or public exports. The only user-visible break is the generated project layout
described above, which only affects projects created from the template (existing projects are not
modified).
