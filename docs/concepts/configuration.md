# Configuration

Configuration lives in `exo.config.ts` at the project root.

```ts
import { defineConfig } from '@fumaly/exo';

export default defineConfig({
  app: {
    name: 'My exo Application',
    description: 'What this app does.',
  },
  server: {
    port: 3000,
    host: 'localhost',
  },
  build: {
    outDir: 'dist',
    minify: true,
    sourcemap: true,
    target: 'es2022',
  },
  dev: {
    port: 3000,
    host: 'localhost',
    open: false,
  },
  routes: {
    pagesDir: 'pages',
    appFile: 'app.tsx',
    notFoundFile: '404.tsx',
  },
});
```

## Options

| Option                | Default                              | Description                             |
| --------------------- | ------------------------------------ | --------------------------------------- |
| `app.name`            | `"exo Application"`                  | Document title default                  |
| `app.description`     | `""`                                 | Meta description                        |
| `server.port`         | `3000`                               | Production port (`0` = ephemeral)       |
| `server.host`         | `"localhost"`                        | Production host                         |
| `dev.port`            | `server.port`                        | Dev server port                         |
| `dev.host`            | `server.host`                        | Dev server host                         |
| `dev.open`            | `false`                              | Open the browser after dev start        |
| `build.outDir`        | `"dist"`                             | Output directory (relative, no `..`)    |
| `build.minify`        | `true` in production, `false` in dev | Minify client output                    |
| `build.sourcemap`     | `true`                               | Emit source maps                        |
| `build.target`        | `"es2022"`                           | Client JS target (`es2022` or `esnext`) |
| `routes.pagesDir`     | `"pages"`                            | Pages directory under `src/`            |
| `routes.appFile`      | `"app.tsx"`                          | App layout module under `src/`          |
| `routes.notFoundFile` | `"404.tsx"`                          | Custom 404 page file name               |

## Validation

Configs are validated on load. Errors point at the offending field:

```
[exo] server.port must be an integer between 0 and 65535, received "3000".
```

Unknown keys are rejected — a typo fails the command instead of being silently ignored. A config file without a default export produces a clear error too.

## Precedence

For the effective port and host:

```
CLI flags (--port, --host)
  > environment (EXO_PORT, EXO_HOST)
    > exo.config.ts
      > defaults
```

`EXO_PORT`/`EXO_HOST` also affect `exo start` and the generated production server.

## Modes

- **development** (`exo dev`): dev runtime, no minification, dev JSX runtime, live rebuilds.
- **production** (`exo build`, `exo start`): minified hashed client output, self-contained server bundle.

The production server additionally reads `EXO_PORT`, `PORT`, `EXO_HOST` and `HOST` at startup.
