# **JANGO_APP_TITLE**

A dashboard built with [Jango](https://github.com/fumaly/jango): a nested layout, a sidebar, server
loaders and route-level loading states.

## Getting started

```bash
__JANGO_INSTALL_COMMAND__
__JANGO_DEV_COMMAND__
```

Open http://localhost:3000 and follow “Open the dashboard”.

## What this template demonstrates

- **Nested layouts**: `src/pages/dashboard/layout.tsx` wraps every route under `/dashboard`
  while `src/app.tsx` wraps the whole site.
- **Loaders**: `/dashboard` and `/dashboard/activity` export `loader()` functions; pages read
  the result with `useLoaderData()`.
- **Loading boundary**: `src/pages/dashboard/loading.tsx` renders while a navigation is loading.
- **Client navigation**: `<Link>` keeps the shell and sidebar mounted.

## Structure

```
src/
  app.tsx                     # top bar and page frame
  app.css                     # shared styles
  components/
    StatCard.tsx
    StatusPill.tsx
  lib/
    dashboard-data.ts         # example data
  pages/
    index.tsx                 # /
    dashboard/
      layout.tsx              # /dashboard layout
      index.tsx               # /dashboard
      activity.tsx            # /dashboard/activity
      loading.tsx             # loading boundary
jango.config.ts
```

## Next steps

- Replace `src/lib/dashboard-data.ts` with a real data source called from `loader()`.
- Add `error.tsx` to the dashboard segment to handle loader failures.
- Add a form with an `action` export to create projects.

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
