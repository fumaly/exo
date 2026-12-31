# **JANGO_APP_TITLE**

A minimal [Jango](https://github.com/fumaly/jango) application: one layout, two pages and a reactive
component.

## Getting started

```bash
__JANGO_INSTALL_COMMAND__
__JANGO_DEV_COMMAND__
```

The dev server prints the URL to open (http://localhost:3000 by default).

## Scripts

| Script          | Description                                       |
| --------------- | ------------------------------------------------- |
| `jango dev`     | Start the development server with HMR             |
| `jango build`   | Build the production server and client            |
| `jango preview` | Build and serve the production build on port 4173 |
| `jango deploy`  | Build and emit deployment artifacts               |
| `jango start`   | Serve the production build                        |
| `jango routes`  | Print the discovered route table                  |
| `jango check`   | Diagnose configuration and route problems         |
| `tsc --noEmit`  | Typecheck the project                             |

## Project structure

```
src/
  app.tsx        # document shell (header, main, footer)
  app.css        # global styles
  components/    # reusable components
  pages/
    index.tsx    # /
    about.tsx    # /about
jango.config.ts    # framework configuration
tsconfig.json    # TypeScript configuration
```

## Next steps

- Add a page: create `src/pages/notes.tsx`.
- Add data: export `loader` from a page and read it with `useLoaderData()`.
- Add a form: export `action` and use `<Form>` from `jango-web/router`.

## Documentation

- Deployment: https://github.com/fumaly/jango/blob/main/docs/deployment/adapters.md
- Routing: https://github.com/fumaly/jango/blob/main/docs/concepts/routing.md
- Data loading: https://github.com/fumaly/jango/blob/main/docs/concepts/data-loading.md
- Rendering: https://github.com/fumaly/jango/blob/main/docs/concepts/rendering.md
