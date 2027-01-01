# Full-stack example

Nested routes, dynamic routes, API endpoints, SSR and client-side navigation. It is the reference
app for deploying Jango to Vercel: every route shape a Build Output API deployment has to serve is
present here.

```bash
pnpm install
pnpm --filter @fumaly/example-fullstack build
pnpm --filter @fumaly/example-fullstack start
```

## Deploy to Vercel

```bash
pnpm --filter @fumaly/example-fullstack exec jango build --target vercel
cd examples/fullstack && vercel deploy --prebuilt
```

A Git-connected Vercel project needs no configuration: the build runs `jango build`, which writes
`.vercel/output` because Vercel sets `VERCEL=1`. See
[Deploying to Vercel](../../docs/deployment/vercel.md).
