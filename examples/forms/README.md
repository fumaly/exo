# Forms example

Shows a progressive-enhancement route action plus a server action form.

```bash
pnpm install
pnpm --filter @fumaly/example-forms build
pnpm --filter @fumaly/example-forms start
```

The contact form posts to the page action and works without JavaScript. The
newsletter form calls a `"use server"` action from the browser, so it is
JavaScript-only by design.
