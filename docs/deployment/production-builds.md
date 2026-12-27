# Production builds

## Build

```bash
exo build
```

produces:

```
dist/
├── client/
│   ├── chunks/        # per-page entries + shared chunks, content-hashed
│   │   └── *.css      # page CSS
│   ├── assets/        # imported images/fonts, content-hashed
│   ├── manifest.json  # route -> entry/css/assets mapping
│   └── ...            # public/ files copied in
└── server/
    ├── entry.js       # self-contained server bundle
    ├── entry.js.map
    └── manifest.json  # route table
```

Key properties:

- **No dev dependencies at runtime.** `dist/server/entry.js` bundles the app, its modules and the exo server runtime. Run it with plain `node`.
- **Content-hashed client output** served with `Cache-Control: public, max-age=31536000, immutable`.
- **Server-only code excluded from the browser**: API routes, `@fumaly/exo/server` and Node builtins fail the build when imported from client-reachable code.
- **Source maps** for client and server (toggle with `build.sourcemap`).
- **Minification** on by default (`build.minify`).

## Run

```bash
exo start                    # port from config
exo start --port 8080         # override
EXO_PORT=8080 exo start       # override via environment
```

or directly:

```bash
node dist/server/entry.js
```

The server handles SIGINT/SIGTERM with a graceful shutdown: it stops accepting connections, closes open sockets and exits.

## Self-hosting

The production server is a plain Node process, so it runs anywhere Node 22+ runs:

```bash
# systemd unit example
[Service]
WorkingDirectory=/srv/my-app
ExecStart=/usr/bin/node dist/server/entry.js
Environment=EXO_PORT=3000
Environment=EXO_HOST=0.0.0.0
Restart=on-failure
```

Because `dist/server/entry.js` is self-contained, container images can be minimal:

```dockerfile
FROM node:22-alpine
WORKDIR /app
COPY dist ./dist
EXPOSE 3000
CMD ["node", "dist/server/entry.js"]
```

(Build the image with a multi-stage stage that runs `exo build` first.)

## Platform notes

- @fumaly/exo v0.2.0 targets Node.js (no edge runtimes).
- Bind `EXO_HOST=0.0.0.0` behind a reverse proxy, and proxy `X-Forwarded-*` headers at your proxy if needed.
