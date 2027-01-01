# Jango

Jango is a full-stack JavaScript web framework, published as the `jango-web` package. It has JSX components, fine-grained reactivity, file-based routing, server-side rendering and API routes, plus its own runtime, renderer, router, dev server and build system. It does not depend on React, Vue, Svelte, Next.js, Nuxt, Remix or Vite.

```tsx
// src/pages/index.tsx
import { state } from 'jango-web';

export default function Home() {
  const count = state(0);

  return <button onClick={() => count.value++}>Count: {count.value}</button>;
}
```

The server renders this page and the browser hydrates it.

## Requirements

- Node.js 22 or newer
- npm, pnpm, yarn or bun

## Quick start

```bash
npx create-jango-app my-app
cd my-app
npm run dev
```

`create-jango-app` is the standalone project generator. It installs dependencies and asks which template to use: `minimal`, `dashboard`, `blog` or `forms`. To skip the prompts:

```bash
npx create-jango-app my-app --template dashboard --yes
```

`jango create` runs the same generator and ships with the framework:

```bash
npx jango-web create my-app
npm exec -- jango --version
```

See [Create a project](./docs/getting-started/create.md) for every option.

## Features

- JSX components with Jango's automatic JSX runtime, context, keyed children, error boundaries and lifecycle hooks
- Reactivity with `state()`, `signal()`, `effect()`, `memo()`, `computed()`, `batch()`, `untrack()` and `cleanup()`, including dependency tracking and batched updates
- Deterministic SSR (`renderToString`), streaming shells (`renderToStream`), hydration with server data transfer, and a DOM renderer (`mount`, `render`, `hydrate`, `unmount`)
- File-based routes: static, dynamic, catch-all and optional catch-all; nested layouts, route groups, loading/error/not-found boundaries; client navigation
- Route loaders for pages and layouts, stale-while-revalidate caching, request deduplication and revalidation
- Server actions in `"use server"` modules with generated client stubs, CSRF protection, validation hooks and server-only execution
- Forms with `<Form>` and `<SubmitButton>`, pending and error states, redirect after submit, and progressive enhancement
- A server built on standard `Request` and `Response`, with middleware, cookies, signed sessions, JSON and redirect helpers, body limits and graceful shutdown
- API routes: modules under `src/pages/api/` export a handler for each HTTP method
- A dev server with file watching, incremental rebuilds, server-side module swapping, an error overlay and full-page reload
- A production build with code splitting, content hashing, CSS bundling, minification, source maps and server/client separation
- Deployment adapters for Vercel (Build Output API), Netlify Functions, Cloudflare Workers, Cloudflare Pages, Node.js servers and static hosting, all reusing the same build and request handler
- A small plugin API for configuration, source transforms, builds, dev startup and server startup

## Commands

| Command                           | Description                                                           |
| --------------------------------- | --------------------------------------------------------------------- |
| `jango create <name>`             | Create a project from a template (`--template`, `--dir`, `--install`) |
| `jango dev`                       | Start the dev server (`--port`, `--host`, `--open`)                   |
| `jango build`                     | Build for production into `dist/` (`--target <platform>`)             |
| `jango preview`                   | Build and serve the production output locally (`--port`, `--host`)    |
| `jango deploy`                    | Build and emit deployment artifacts (`--target <platform>`)           |
| `jango start`                     | Start the production server (`--port`, `--host`)                      |
| `jango routes`                    | List routes                                                           |
| `jango inspect`                   | Show resolved config, routes and actions (`--json`)                   |
| `jango check`                     | Validate config, routes and TypeScript (`--no-types`)                 |
| `jango upgrade`                   | Update `jango-web` (`--dry-run`, `--no-install`)                      |
| `jango --version`, `jango --help` | Show version or help                                                  |

## Project structure

A generated `minimal` project:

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
jango.config.ts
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
  return Response.json({ posts: ['hello-jango', 'reactivity'] });
}
```

## Configuration

```ts
// jango.config.ts
import { defineConfig } from 'jango-web';

export default defineConfig({
  app: { name: 'My Jango Application' },
  server: { port: 3000, host: 'localhost' },
  build: { outDir: 'dist', minify: true },
});
```

## Loaders and actions

```tsx
// src/pages/blog/[slug].tsx
import { useLoaderData, type LoaderContext } from 'jango-web/router';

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

## Deploy

```bash
npm run build                 # dist/ (Node server + client assets)
npx jango build --target vercel
vercel deploy --prebuilt
```

| Platform           | Command                                                                                                               |
| ------------------ | --------------------------------------------------------------------------------------------------------------------- |
| Vercel             | connect the repo (builds and emits `.vercel/output`) or `jango build --target vercel` then `vercel deploy --prebuilt` |
| Netlify            | `jango build --target netlify` then `netlify deploy --prod`                                                           |
| Cloudflare Workers | `jango build --target cloudflare-workers` then `wrangler deploy`                                                      |
| Cloudflare Pages   | `jango build --target cloudflare-pages` then `wrangler pages deploy dist/deploy/cloudflare-pages`                     |
| Node.js            | `jango build` then `node dist/server/entry.js`                                                                        |
| Static hosting     | `jango build --target static`, upload `dist/deploy/static`                                                            |

Vercel sets `VERCEL=1` during its build, so `jango build` emits `.vercel/output` without a flag; no
framework preset or output directory is needed. `jango deploy --target <platform>` builds and emits
in one step, and detects Vercel, Netlify and Cloudflare from their CI environment variables. See the
[deployment guides](./docs/deployment/adapters.md) and the
[Vercel-ready full-stack example](./examples/fullstack).

## Known limitations

- Streaming sends a shell and async-component boundaries, without progressive hydration of streamed subtrees.
- HMR performs a full page reload, so component state is not preserved across edits.
- No server components in the React sense and no CSS preprocessor. Edge deployments run the Node
  handler through `nodejs_compat`; there is no separate edge-only runtime.
- `dangerouslySetInnerHTML` is intentionally unsupported.

The [documentation](./docs/getting-started/introduction.md#limitations) describes each one in detail.

## Examples

- [`basic`](./examples/basic): pages, shared components, CSS
- [`interactive`](./examples/interactive): reactive state, events, keyed lists
- [`fullstack`](./examples/fullstack): dynamic routes, API endpoints, SSR and client interactivity
- [`api`](./examples/api): a REST-style API
- [`dashboard`](./examples/dashboard): nested layouts and layout/page loaders
- [`forms`](./examples/forms): route actions and server action forms

The templates in `templates/` are the canonical starting points. The examples show individual features in isolation.

## Documentation

- [Getting started](./docs/getting-started/introduction.md)
- [Concepts](./docs/concepts/jsx.md)
- [API reference](./docs/api/components.md)
- [Production builds](./docs/deployment/production-builds.md)
- [Deployment adapters](./docs/deployment/adapters.md)
- [Architecture](./docs/architecture.md)
- [Testing](./docs/development/testing.md)
- [Benchmarks](./docs/development/benchmarks.md)
- [Create a project](./docs/getting-started/create.md)
- [Migration guides](./docs/getting-started/migration.md)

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
