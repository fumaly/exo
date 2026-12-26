# SSR and hydration

@fumaly/exo renders pages on the server and hydrates them in the browser.

## The pipeline

1. A request for a page route arrives (dev server or production server).
2. The page component and the app layout (`src/app.tsx`) render to an HTML string with `renderToString` — deterministic, escaped, no event handlers in the markup.
3. The document wraps the output in `<div id="exo-app">`, injects the page's CSS links and a module script pointing at the per-page client entry.
4. In the browser, the client entry imports the same app and page components, rebuilds the route props from `location`, and calls `hydrate()` against the existing DOM.

```
server HTML:  <div id="exo-app"><button>clicks: 0</button></div>
                      + <script type="module" src="/chunks/page-index-HASH.js">
browser:      hydrate(...) attaches listeners + reactive effects to the same nodes
```

## Hydration behavior (v0.1.0)

@fumaly/exo v0.1.0 implements a clearly scoped hydration:

- Event listeners are attached to the server-rendered nodes.
- Reactive cells are re-created on the client from the same **initial values** and components re-render to register effects — state is **not** transferred from the server. If your initial state is deterministic (the normal case), the client render matches the server output exactly.
- DOM nodes are preserved: hydration keeps the server's nodes instead of re-creating them.
- Attribute values are not re-verified, and per-node diffs are not logged.
- When a node does not match the client VNode (for example because state differs), that subtree is replaced by a client-rendered fallback and a development warning is printed. Unconsumed server nodes are removed with a warning.

## What this gives you

```tsx
// The counter pattern: SSR renders "clicks: 0" into the HTML source
// (view-source shows it), and after hydration the button works without
// a page reload.
export default function Ticker() {
  const count = state(0);
  return <button onClick={() => count.value++}>clicks: {count.value}</button>;
}
```

## What is not supported (v0.1.0)

- **Streaming SSR** — the full document is sent once.
- **Server components / islands** — all components run on both sides.
- **State serialization** — data fetched during SSR should be re-created in the browser (e.g. from an API route) or derived from the URL.
- **Hydration of mismatched state** — mismatched subtrees fall back to client rendering.

## Client-side rendering without SSR

If a page needs no server rendering, you can use the client API directly (for example inside custom tooling):

```ts
import { mount, unmount } from '@fumaly/exo';

const handle = mount(App, document.getElementById('app')!);
// later
unmount(container);
```
