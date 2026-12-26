# Quick start

This guide builds a small full-stack app from scratch and exercises every part of the framework.

## 1. Create the project

```bash
npx @fumaly/exo create my-app
cd my-app
npm install
npm run dev
```

Open `http://localhost:3000`. You should see the welcome page with a working counter.

## 2. Add a page

Create `src/pages/hello.tsx`:

```tsx
export const metadata = {
  title: 'Hello',
  description: 'A new page.',
};

export default function Hello() {
  return (
    <section>
      <h1>Hello page</h1>
      <p>This route is /hello — no configuration needed.</p>
    </section>
  );
}
```

The browser reloads automatically; open `/hello`. The optional `metadata` export sets the document title and description for the page.

## 3. Use reactive state

Create `src/pages/ticker.tsx`:

```tsx
import { state } from '@fumaly/exo';

export default function Ticker() {
  const count = state(0);

  return <button onClick={() => count.value++}>clicks: {count.value}</button>;
}
```

Open `/ticker` and click. The page is server-rendered (`clicks: 0` in the initial HTML) and then hydrated; clicks update the DOM without a reload.

## 4. Add an API route

Create `src/pages/api/time.ts`:

```ts
export function GET() {
  return Response.json({ now: new Date().toISOString() });
}
```

`/api/time` now returns JSON. API handlers can be async, read the request body, use dynamic params and set any status code — they use the standard web `Request` and `Response` objects.

## 5. Add a dynamic route

Create `src/pages/notes/[id].tsx`:

```tsx
export default function Note({ params }: { params: Record<string, string> }) {
  return <h1>Note {params.id}</h1>;
}
```

`/notes/42` renders "Note 42". Static segments win over dynamic ones (`/notes/new` would prefer `notes/new.tsx` if you create it).

## 6. List the routes

```bash
npm run routes
```

```
  Type  Route         File
  ----  ------------  -----------------------------
  page  /             src/pages/index.tsx
  page  /about        src/pages/about.tsx
  page  /hello        src/pages/hello.tsx
  page  /notes/:id    src/pages/notes/[id].tsx
  page  /ticker       src/pages/ticker.tsx
  api   /api/hello    src/pages/api/hello.ts
  api   /api/time     src/pages/api/time.ts
```

## 7. Build and run in production

```bash
npm run build   # writes dist/
npm start       # runs dist/server/entry.js with plain node
```

The production server needs no development dependencies — `dist/server/entry.js` is a self-contained bundle, and client assets are served from `dist/client/` with immutable caching for hashed files.

## Where to go next

- [Project structure](./project-structure.md)
- [Concepts: JSX and components](../concepts/jsx.md)
- [API routes](../concepts/api-routes.md)
