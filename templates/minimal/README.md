# **EXO_APP_TITLE**

A minimal [exo](https://github.com/fumaly/exo) application: one layout, two pages and a reactive
component.

## Getting started

```bash
__EXO_INSTALL_COMMAND__
__EXO_DEV_COMMAND__
```

The dev server prints the URL to open (http://localhost:3000 by default).

## Scripts

| Script         | Description                               |
| -------------- | ----------------------------------------- |
| `exo dev`      | Start the development server with HMR     |
| `exo build`    | Build the production server and client    |
| `exo start`    | Serve the production build                |
| `exo routes`   | Print the discovered route table          |
| `exo check`    | Diagnose configuration and route problems |
| `tsc --noEmit` | Typecheck the project                     |

## Project structure

```
src/
  app.tsx        # document shell (header, main, footer)
  app.css        # global styles
  components/    # reusable components
  pages/
    index.tsx    # /
    about.tsx    # /about
exo.config.ts    # framework configuration
tsconfig.json    # TypeScript configuration
```

## Next steps

- Add a page: create `src/pages/notes.tsx`.
- Add data: export `loader` from a page and read it with `useLoaderData()`.
- Add a form: export `action` and use `<Form>` from `@fumaly/exo/router`.

## Documentation

- Routing: https://github.com/fumaly/exo/blob/main/docs/concepts/routing.md
- Data loading: https://github.com/fumaly/exo/blob/main/docs/concepts/data-loading.md
- Rendering: https://github.com/fumaly/exo/blob/main/docs/concepts/rendering.md
