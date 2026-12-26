# Routing

Routes are discovered from the filesystem — there is no route configuration file.

## File conventions

| File                          | Route            | Type                     |
| ----------------------------- | ---------------- | ------------------------ |
| `src/pages/index.tsx`         | `/`              | page                     |
| `src/pages/about.tsx`         | `/about`         | page                     |
| `src/pages/blog/index.tsx`    | `/blog`          | page                     |
| `src/pages/blog/[slug].tsx`   | `/blog/:slug`    | page                     |
| `src/pages/blog/new.tsx`      | `/blog/new`      | page (wins over `:slug`) |
| `src/pages/api/users.ts`      | `/api/users`     | api                      |
| `src/pages/api/users/[id].ts` | `/api/users/:id` | api                      |
| `src/pages/404.tsx`           | (not-found page) | page                     |

- `index.tsx` maps to the directory's path.
- `[name].tsx` creates a dynamic segment; the page receives it in `props.params`.
- Any directory named `api` makes its subtree API routes.
- Files starting with `_` and non-`.ts`/`.tsx` files are ignored — co-locate components freely.

## Precedence

Static segments beat dynamic ones. Matching walks the records ordered by specificity (more static segments first, then by path), so `/blog/new` matches `blog/new.tsx` rather than `blog/[slug].tsx`. Identical patterns are rejected at discovery time with a route conflict error naming both files.

## Page props

Pages receive the route context as props:

```tsx
export default function BlogPost({
  params,
  query,
  url,
  route,
}: {
  params: Record<string, string>;
  query: URLSearchParams;
  url: string;
  route: { path: string };
}) {
  const from = query.get('from') ?? 'nowhere';
  return (
    <h1>
      {params.slug} — {from}
    </h1>
  );
}
```

- `params` — decoded dynamic segments
- `query` — parsed query string (`URLSearchParams`)
- `url` — the full request URL
- `route.path` — the matched pattern (e.g. `/blog/:slug`)

Trailing slashes are normalized (`/about/` matches `/about`). Invalid percent-encodings produce a 400 response.

## 404s

Create `src/pages/404.tsx` to render a custom not-found page; otherwise exo serves a built-in styled 404 page. Unknown `/api/*` paths return a JSON 404 instead of HTML.

## The route manifest

During `exo dev` and `exo build`, exo generates a route manifest. After a build, `dist/server/manifest.json` lists every route (kind, path, segments, source file); `dist/client/manifest.json` maps each route to its client entry and CSS. `exo routes` prints the table for the current project.

## Not supported in v0.1.0

- Catch-all segments (`[...slug]`) — rejected with a clear error
- Nested layouts per route segment, middleware, or route groups
- Client-side navigation (links are full page loads)
