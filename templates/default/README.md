# **EXO_APP_NAME**

An application built with [@fumaly/exo](https://github.com/fumaly/exo).

## Getting started

```bash
npm install
npm run dev
```

Open the printed URL (default: http://localhost:3000).

## Scripts

| Script              | What it does                              |
| ------------------- | ----------------------------------------- |
| `npm run dev`       | Start the development server              |
| `npm run build`     | Build for production into `dist/`         |
| `npm start`         | Start the production server               |
| `npm run routes`    | List the routes discovered in `src/pages` |
| `npm run typecheck` | Type-check the project                    |

## Structure

```
src/
  app.tsx               App layout wrapping every page
  app.css               Global styles
  components/           Shared components
  pages/                File-based routes
    index.tsx           /
    about.tsx           /about
    api/hello.ts        /api/hello (GET, JSON)
public/                 Static files served as-is
exo.config.ts           Framework configuration
```
