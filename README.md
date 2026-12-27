# @fumaly/exo

Exo is a full-stack JavaScript web framework, published as the `@fumaly/exo` package. It has JSX components, fine-grained reactivity, file-based routing, server-side rendering (SSR) and API routes, with its own runtime, renderer, router, dev server and build system. It does not depend on React, Vue, Svelte, Next.js, Nuxt, Remix or Vite.

```tsx
// src/pages/index.tsx
import { state } from '@fumaly/exo';

export default function Home() {
  const count = state(0);

  return <button onClick={() => count.value++}>Count: {count.value}</button>;
}
```

This page is rendered on the server and hydrated in the browser, with no configuration.

## Requirements

- Node.js 22 or newer
- npm, pnpm, yarn or bun

## Quick start

```bash
npx create-exo-app my-app
cd my-app
npm run dev
```

`create-exo-app` is the official scaffolder. It installs dependencies for you and asks which
template you want: `minimal`, `dashboard`, `blog` or `forms`.

The equivalent package-manager runners work too:

```bash
pnpm create exo-app my-app
yarn create exo-app my-app
bun create exo-app my-app
```

Prefer a non-interactive run? `npx create-exo-app my-app --template dashboard --yes`.

Open the printed URL (`http://localhost:3000` by default). The generated app includes pages, a
reactive component, CSS, and a working layout.

The framework CLI can still scaffold a project, using the same templates:

```bash
npx @fumaly/exo create my-app --template minimal
```

The package is named `@fumaly/exo` and its command is `exo`:

```bash
npm exec -- exo --version   # inside a project
npx @fumaly/exo --version
```

## Features

- **Components:** TSX/JSX with exo's own automatic JSX runtime, context, keyed children, error boundaries and lifecycle hooks
- **Reactivity:** `state()`, `signal()`, `effect()`, `memo()`, `computed()`, `batch()`, `untrack()` and `cleanup()`, with dependency tracking and batched updates
- **Rendering:** deterministic SSR (`renderToString`), streaming shells (`renderToStream`), hydration with server data transfer, and a DOM renderer (`mount`, `render`, `hydrate`, `unmount`)
- **Routing:** static, dynamic, catch-all and optional catch-all routes; nested layouts, route groups, loading/error/not-found boundaries; client navigation
- **Data loading:** route loaders for pages and layouts, stale-while-revalidate caching, request deduplication, revalidation
- **Server actions:** `"use server"` modules with generated client stubs, CSRF protection, validation hooks and server-only execution
- **Forms:** `<Form>`/`<SubmitButton>`, pending and error states, redirect-after-submit, progressive enhancement
- **Server:** standard `Request`/`Response`, middleware, cookies, signed sessions, JSON/redirect helpers, body limits, graceful shutdown
- **API routes:** modules under `src/pages/api/` export a `Request`/`Response` handler for each HTTP method
- **Dev server:** file watching, incremental rebuilds, server-side module swapping, error overlay and full-page reload fallback
- **Production build:** code splitting, content hashing, CSS bundling, minification, source maps and server/client separation
- **Plugins:** a small lifecycle API for configuration, source transforms, builds, dev startup and server startup

## Commands

| Command                       | Description                                                           |
| ----------------------------- | --------------------------------------------------------------------- |
| `npx create-exo-app <name>`   | Recommended: create a project with the official scaffolder            |
| `exo create <name>`           | Create a project (`--template`, `--dir`, `--install`; same templates) |
| `exo dev`                     | Start the dev server (`--port`, `--host`, `--open`)                   |
| `exo build`                   | Build for production into `dist/`                                     |
| `exo start`                   | Start the production server (`--port`, `--host`)                      |
| `exo routes`                  | List routes                                                           |
| `exo inspect`                 | Show resolved config, routes and actions (`--json`)                   |
| `exo check`                   | Validate config, routes and TypeScript (`--no-types`)                 |
| `exo upgrade`                 | Update `@fumaly/exo` (`--dry-run`, `--no-install`)                    |
| `exo --version`, `exo --help` | Show version or help                                                  |

## Project structure

A generated `minimal` project looks like this:

```bash
src/
  app.tsx              # document shell for every page
  app.css              # global styles, imported by the app
  components/
    Counter.tsx
  pages/
    index.tsx          # /
    about.tsx          # /about
public/                # static assets served from /
exo.config.ts
tsconfig.json
```

Larger applications add more route shapes:

```bash
src/
  app.tsx              # layout for every page
  app.css              # global styles, imported by the app
  pages/
    index.tsx          # /
    blog/
      index.tsx        # /blog
      [slug].tsx       # /blog/:slug
      [...path].tsx    # /blog/*path
    dashboard/
      layout.tsx       # nested layout with its own loader
      index.tsx        # /dashboard
      error.tsx        # error boundary for the segment
    api/
      posts.ts         # /api/posts
  actions/
    user.ts            # "use server" actions
  components/
    LikeButton.tsx
```

An API route:

```ts
// src/pages/api/posts.ts
export function GET() {
  return Response.json({ posts: ['hello-exo', 'reactivity'] });
}
```

## Configuration

```ts
// exo.config.ts
import { defineConfig } from '@fumaly/exo';

export default defineConfig({
  app: { name: 'My exo Application' },
  server: { port: 3000, host: 'localhost' },
  build: { outDir: 'dist', minify: true },
});
```

## Loaders and actions

```tsx
// src/pages/blog/[slug].tsx
import { useLoaderData, type LoaderContext } from '@fumaly/exo/router';

export async function loader({ params }: LoaderContext) {
  return await getPost(params.slug);
}

export default function Post() {
  const post = useLoaderData<{ title: string }>();
  return (
    <article>
      <h1>{post.title}</h1>
    </article>
  );
}
```

```ts
// src/actions/user.ts
'use server';

export async function createUser(formData: FormData) {
  const name = String(formData.get('name') ?? '');
  if (name.length < 2) {
    return { error: 'Name is too short.' };
  }
  await db.users.insert({ name });
  return { success: true, name };
}
```

## Known limitations

- Streaming sends a shell and async-component boundaries; there is no progressive hydration of streamed subtrees
- HMR performs a full page reload, so component state is not preserved across edits
- No server components in the React sense, no edge runtime target, no CSS preprocessor
- `dangerouslySetInnerHTML` is intentionally unsupported

The [documentation](./docs/getting-started/introduction.md#limitations) describes the behavior in detail.

## Examples

- [`basic`](./examples/basic): pages, shared components, CSS
- [`interactive`](./examples/interactive): reactive state, events, keyed lists
- [`fullstack`](./examples/fullstack): dynamic routes, API endpoints, SSR and client interactivity
- [`api`](./examples/api): a REST-style API
- [`dashboard`](./examples/dashboard): nested layouts and layout/page loaders
- [`forms`](./examples/forms): route actions and server action forms

The scaffolding templates in `packages/create-exo-app/templates` are the canonical starting points;
the examples show individual features in isolation.

## Documentation

- [Getting started](./docs/getting-started/introduction.md)
- [Concepts](./docs/concepts/jsx.md)
- [API reference](./docs/api/components.md)
- [Deployment](./docs/deployment/production-builds.md)
- [Architecture](./docs/architecture.md)
- [Testing](./docs/development/testing.md)
- [Benchmarks](./docs/development/benchmarks.md)
- [Project creation with create-exo-app](./docs/getting-started/create-exo-app.md)
- [Migration from v0.1.0 and v0.2.0](./docs/getting-started/migration.md)

## Contributing

See [CONTRIBUTING.md](./CONTRIBUTING.md). The repository is a pnpm workspace:

```bash
pnpm install
pnpm typecheck
pnpm lint
pnpm test
pnpm build
```

## License

[MIT](./LICENSE) © fumaly
