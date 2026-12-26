# Self-hosting checklist

@fumaly/exo apps are ordinary Node.js processes. This page collects what you need beyond the build itself.

## 1. Build once, run anywhere

```bash
npm ci
npm run build      # dist/server/entry.js + dist/client
npm start          # or: node dist/server/entry.js
```

The production bundle does not need the `exo` CLI, TypeScript or esbuild at runtime — only the app's own runtime dependencies (if any).

## 2. Environment variables

| Variable            | Effect                                                      |
| ------------------- | ----------------------------------------------------------- |
| `EXO_PORT` / `PORT` | Listen port (default 3000)                                  |
| `EXO_HOST` / `HOST` | Bind host (default localhost; use `0.0.0.0` behind a proxy) |
| `NODE_ENV`          | Optional; production is implied by the built bundle         |

## 3. Reverse proxy

Point your proxy at the exo port:

```nginx
server {
  listen 80;
  location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
  }
}
```

Hashed assets (`/chunks/*`, `/assets/*`) already send immutable cache headers — you don't need extra caching rules for them.

## 4. Process management

Use systemd, PM2, Docker or any supervisor:

```bash
pm2 start dist/server/entry.js --name my-app
```

The server shuts down gracefully on SIGTERM/SIGINT (stops accepting, closes sockets).

## 5. Security checklist

- Keep request bodies within the 1 MiB default unless you need more (pass `maxBodyBytes` to `createServer` if you build a custom server).
- Serve only the built `dist/client` directory; production never serves source files.
- Production error responses never leak stack traces — check the server logs for the details.
- Upgrade @fumaly/exo like any dependency; v0.1.0 has no database or secret management built in.

## 6. Not supported in v0.1.0

- Edge runtimes (Cloudflare Workers, Vercel Edge, Deno Deploy) — the server uses Node.js APIs.
- Streaming SSR / partial responses.
