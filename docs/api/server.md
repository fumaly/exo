# API reference: server (`@fumaly/exo/server`)

```ts
import { createServer, createRequestHandler, renderToString } from '@fumaly/exo/server';
```

## `createServer(options): ExoServer`

```ts
interface CreateServerOptions {
  port?: number; // default 3000; 0 = ephemeral
  host?: string; // default 'localhost'
  handler: (request: Request) => Promise<Response>;
  maxBodyBytes?: number; // default 1 MiB
}

interface ExoServer {
  listen(options?: { port?: number; host?: string }): Promise<ListenInfo>;
  close(): Promise<void>;
  readonly listening: boolean;
  readonly port: number;
}

interface ListenInfo {
  port: number;
  host: string;
  url: string;
}
```

Runs a Node.js HTTP server that speaks the standard web `Request`/`Response` objects:

```ts
const server = createServer({
  port: 3000,
  handler: async (request) => new Response(`hello ${new URL(request.url).pathname}`),
});
const info = await server.listen();
console.log(info.url);
```

`close()` stops accepting connections, terminates keep-alive sockets and resolves (graceful shutdown).

## `createRequestHandler(options): RequestHandler`

The full exo pipeline as a pure function — static assets, route matching, API routes, page rendering, 404/405/500 handling:

```ts
const handler = createRequestHandler({
  app: App,                    // layout component or null
  routes,                      // RouteRecord[]
  notFoundRoute,               // optional 404 route record
  assets: { pages: { '/': { js: '/chunks/x.js', css: [] } } },
  mode: 'production',
  appName: 'My App',
  appDescription: '',
  staticDir: './dist/client',  // null in dev
  onError?: (error, request) => void,
});
```

This is the same handler the generated production server uses.

## `renderToString(input): string`

Renders a VNode or any render result to HTML. Deterministic; components run synchronously (async components throw); event handlers are never emitted; all text and attribute values are escaped.

## Other exports

| Export                                           | Description                           |
| ------------------------------------------------ | ------------------------------------- |
| `nodeToWebRequest(req, maxBytes)`                | Node request → web `Request`          |
| `sendWebResponse(res, response, isHead?)`        | Web `Response` → Node response        |
| `renderDocument(options)`                        | HTML document shell                   |
| `resolveStaticFile(root, path)`                  | Traversal-safe static file resolution |
| `staticFileResponse(file, path)`                 | Static file as a `Response`           |
| `contentTypeFor(file)` / `cacheControlFor(path)` | Content type / cache header helpers   |
| `HttpError`, `RequestBodyTooLargeError`          | Error types                           |
| `DEFAULT_MAX_BODY_BYTES`                         | 1 MiB body limit                      |
