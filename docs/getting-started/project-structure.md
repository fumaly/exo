# Project structure

A standard @fumaly/exo project looks like this:

```
my-app/
├── exo.config.ts        # framework configuration
├── package.json
├── tsconfig.json
├── public/              # static files served as-is at /
│   └── favicon.svg
└── src/
    ├── app.tsx          # layout component wrapping every page
    ├── app.css          # global styles (imported by app.tsx)
    ├── components/      # shared components (any location outside pages/)
    │   └── Counter.tsx
    └── pages/           # file-based routes
        ├── index.tsx    # GET /
        ├── about.tsx    # GET /about
        ├── 404.tsx      # custom not-found page
        ├── blog/
        │   ├── index.tsx   # GET /blog
        │   └── [slug].tsx  # GET /blog/:slug
        └── api/            # API routes (server-only)
            ├── hello.ts    # /api/hello
            └── users/
                └── [id].ts # /api/users/:id
```

## Conventions

| Path                  | Purpose                                                                                              |
| --------------------- | ---------------------------------------------------------------------------------------------------- |
| `src/app.tsx`         | Optional layout. Receives `{ children, params, query, url, route }` and wraps every page.            |
| `src/pages/**`        | Pages (default-exported components) and API routes (method exports).                                 |
| `src/pages/api/**`    | API routes. Any module under an `api` directory is server-only and excluded from the browser bundle. |
| `src/pages/404.tsx`   | Optional custom 404 page.                                                                            |
| `src/pages/**/_*.tsx` | Files starting with `_` are ignored by routing (co-locate components freely).                        |
| `public/**`           | Copied into the build and served at `/`.                                                             |
| `dist/`               | Build output (gitignored).                                                                           |

## Build output

```
dist/
├── client/
│   ├── chunks/          # per-page JS entries + shared chunks (content-hashed)
│   │   └── *.css       # page CSS
│   ├── assets/          # imported assets (images, fonts)
│   └── manifest.json    # route -> asset mapping
└── server/
    ├── entry.js         # self-contained production server (node dist/server/entry.js)
    ├── entry.js.map
    └── manifest.json    # route table
```

Public files are copied into `dist/client/` at build time.

## Configuration files

- `exo.config.ts` — typed configuration ([see configuration](../concepts/configuration.md)).
- `tsconfig.json` — uses `jsx: "react-jsx"` and `jsxImportSource: "@fumaly/exo"` so TSX compiles against the exo runtime.
