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
- npm, pnpm or yarn

## Quick start

```bash
npx @fumaly/exo create my-app
cd my-app
npm install
npm run dev
```

Open the printed URL (`http://localhost:3000` by default). The generated app includes pages, a reactive component, CSS and an API route.

The package is named `@fumaly/exo` and its command is `exo`:

```bash
npm exec -- exo --version   # inside a project
npx @fumaly/exo --version
```

## Features

- **Components:** TSX/JSX with exo's own automatic JSX runtime, as plain functions or wrapped in `component()`
- **Reactivity:** `state()`, `effect()`, `memo()`, `computed()` and `cleanup()`, with dependency tracking and batched updates
- **Rendering:** deterministic SSR (`renderToString`) and a DOM renderer (`mount`, `render`, `hydrate`, `unmount`)
- **Routing:** files under `src/pages/` define static, nested and dynamic routes, with query parameters, 404s and conflict detection
- **API routes:** modules under `src/pages/api/` export a `Request`/`Response` handler for each HTTP method
- **Dev server:** file watching, incremental rebuilds, server-side module swapping and browser reload
- **Production build:** code splitting, content hashing, CSS bundling, minification and source maps

## Commands

| Command                       | Description                                          |
| ----------------------------- | ---------------------------------------------------- |
| `exo create <name>`           | Create a project (`--install` installs dependencies) |
| `exo dev`                     | Start the dev server (`--port`, `--host`, `--open`)  |
| `exo build`                   | Build for production into `dist/`                    |
| `exo start`                   | Start the production server (`--port`, `--host`)     |
| `exo routes`                  | List routes                                          |
| `exo --version`, `exo --help` | Show version or help                                 |

## Project structure

```bash
src/
  app.tsx              # layout for every page
  app.css              # global styles, imported by the app
  pages/
    index.tsx          # /
    blog/
      index.tsx        # /blog
      [slug].tsx       # /blog/:slug
    api/
      posts.ts         # /api/posts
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

## Limitations in v0.1.0

- No client-side router, so links load full pages
- No hot module replacement; the dev server reloads the page on changes
- No server-to-client state transfer; hydration starts from initial values
- No catch-all routes (`[...slug]`), per-route layouts, middleware or data loaders
- No streaming SSR, server components or edge runtimes
- No Suspense, concurrent rendering, refs or keyed reconciliation of portals
- No CSS preprocessor or CSS-in-JS; only plain CSS imports

The [documentation](./docs/getting-started/introduction.md#limitations) has the complete list.

## Examples

- [`basic`](./examples/basic): pages, shared components, CSS
- [`interactive`](./examples/interactive): reactive state, events, keyed lists
- [`fullstack`](./examples/fullstack): dynamic routes, API endpoints, SSR and client interactivity
- [`api`](./examples/api): a REST-style API

## Documentation

- [Getting started](./docs/getting-started/introduction.md)
- [Concepts](./docs/concepts/jsx.md)
- [API reference](./docs/api/components.md)
- [Deployment](./docs/deployment/production-builds.md)
- [Architecture](./docs/architecture.md)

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
