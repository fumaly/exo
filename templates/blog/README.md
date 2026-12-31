# **JANGO_APP_TITLE**

A blog built with [Jango](https://github.com/fumaly/jango): server loaders, a dynamic article route,
per-page metadata and a not-found boundary.

## Getting started

```bash
__JANGO_INSTALL_COMMAND__
__JANGO_DEV_COMMAND__
```

Open http://localhost:3000, then try `/blog/rendering-model` and `/blog/does-not-exist`.

## What this template demonstrates

- **Loaders**: `/` and `/blog/:slug` export `loader()` and read the result with
  `useLoaderData()`.
- **Dynamic routes**: `src/pages/blog/[slug].tsx` maps to `/blog/:slug`.
- **Not-found handling**: unknown slugs throw `notFound()` from the loader; the server responds
  with a 404 status and renders `src/pages/not-found.tsx`.
- **Dynamic metadata**: the article sets its `<title>` and description with `useHead()`.
- **Client navigation**: `<Link>` navigates without a full page reload.

## Structure

```
src/
  app.tsx                 # masthead, content, colophon
  app.css                 # typography and layout
  components/
    PostCard.tsx
  lib/
    posts.ts              # in-memory article store
  pages/
    index.tsx             # /          article listing
    blog/[slug].tsx       # /blog/:slug article
    not-found.tsx         # 404 boundary
```

## Making it yours

1. Replace `src/lib/posts.ts` with a CMS or database query used inside the loaders.
2. Add `src/pages/blog/index.tsx` if you want a separate `/blog` listing page.
3. Add `metadata` exports to pages for static titles and descriptions.

## Scripts

| Script          | Description                       |
| --------------- | --------------------------------- |
| `jango dev`     | Development server                |
| `jango build`   | Production build                  |
| `jango preview` | Build and serve the build on 4173 |
| `jango deploy`  | Build and emit deploy artifacts   |
| `jango start`   | Serve the production build        |
| `jango routes`  | Show the route table              |
| `jango check`   | Diagnose configuration and routes |
