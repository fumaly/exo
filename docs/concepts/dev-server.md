# The development server

```bash
exo dev                # http://localhost:3000
exo dev --port 4000    # custom port
exo dev --host 0.0.0.0 # bind all interfaces
exo dev --open         # open a browser
```

## What it does

- **Starts fast** — one initial compile, then serving (typical apps are ready in well under a second).
- **Watches** `src/` for changes (recursive filesystem watching with an automatic polling fallback).
- **Recompiles** affected bundles on change — the client bundle is rebuilt in memory, and the SSR bundle is rebuilt and hot-swapped **without restarting the process**.
- **Reloads the browser** when a rebuild finishes: the dev client (injected into every page) listens on a WebSocket and triggers a full page reload on `reload` messages.
- **Shows errors** in two places: the terminal (with file/line code frames) and a dismissible overlay in the browser.
- **Picks ports**: if the configured port is busy, it tries the next one (up to 100) and logs which one it used.
- **Serves everything**: pages and API routes (from the current bundle), client chunks and CSS (from memory), and `public/` files (from disk).

## Honest HMR statement

**@fumaly/exo v0.1.0 performs full page reloads, not in-place HMR.** Application state is not preserved across edits. The infrastructure (WebSocket, reload and error messages, module swapping on the server) is in place for finer-grained HMR later.

## Changing routes

Adding, renaming or deleting files under `src/pages/` re-runs route discovery and regenerates the client entries automatically — no restart needed.

## Limitations

- Editing `exo.config.ts` requires restarting `exo dev` (the change is not applied live).
- Files outside `src/` and `public/` are not watched (public changes are picked up immediately anyway since they are served from disk).
