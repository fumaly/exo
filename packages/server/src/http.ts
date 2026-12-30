/**
 * Programmatic Node.js HTTP server. The production server bundle and custom
 * servers are both built on top of this.
 */

import type { ServerResponse } from 'node:http';
import * as http from 'node:http';
import { RequestBodyTooLargeError } from './errors';
import { DEFAULT_MAX_BODY_BYTES, nodeToWebRequest, sendWebResponse } from './request';

export interface CreateServerOptions {
  port?: number;
  host?: string;
  handler: (request: Request) => Promise<Response>;
  maxBodyBytes?: number;
}

export interface ListenInfo {
  port: number;
  host: string;
  url: string;
}

export interface JangoServer {
  /** Start listening. Resolves once the socket is bound. */
  listen(options?: { port?: number; host?: string }): Promise<ListenInfo>;
  /** Stop accepting connections and close open sockets. */
  close(): Promise<void>;
  readonly listening: boolean;
  readonly port: number;
}

/**
 * Create a Jango application server around a request handler using standard
 * web Request/Response objects.
 *
 * ```ts
 * import { createServer } from 'jango-web/server';
 * const server = createServer({ port: 3000, handler });
 * await server.listen();
 * ```
 */
export function createServer(options: CreateServerOptions): JangoServer {
  const maxBodyBytes = options.maxBodyBytes ?? DEFAULT_MAX_BODY_BYTES;

  const httpServer = http.createServer((req, res): void => {
    void handle(httpServer, req, res, options.handler, maxBodyBytes);
  });
  // Long-running SSR pages should not be killed by the default 5min timeout.
  httpServer.requestTimeout = 0;
  httpServer.headersTimeout = 60_000;

  let listeningInfo: ListenInfo | null = null;

  return {
    async listen(listenOptions) {
      if (httpServer.listening) {
        throw new Error('[jango] Server is already listening.');
      }
      const port = listenOptions?.port ?? options.port ?? 3000;
      const host = listenOptions?.host ?? options.host ?? 'localhost';
      await new Promise<void>((resolve, reject) => {
        const onListening = (): void => {
          cleanup();
          resolve();
        };
        const onError = (error: Error): void => {
          cleanup();
          reject(error);
        };
        const cleanup = (): void => {
          httpServer.off('listening', onListening);
          httpServer.off('error', onError);
        };
        httpServer.once('listening', onListening);
        httpServer.once('error', onError);
        httpServer.listen(port, host);
      });
      const address = httpServer.address();
      const actualPort = typeof address === 'object' && address !== null ? address.port : port;
      const displayHost = host === '0.0.0.0' || host === '::' ? 'localhost' : host;
      listeningInfo = { port: actualPort, host, url: `http://${displayHost}:${actualPort}` };
      return listeningInfo;
    },

    async close() {
      await new Promise<void>((resolve) => {
        httpServer.close(() => resolve());
        // Also terminate keep-alive sockets so shutdown is prompt.
        httpServer.closeAllConnections();
      });
      listeningInfo = null;
    },

    get listening() {
      return httpServer.listening;
    },

    get port() {
      return listeningInfo?.port ?? 0;
    },
  };
}

async function handle(
  _server: http.Server,
  req: http.IncomingMessage,
  res: ServerResponse,
  handler: (request: Request) => Promise<Response>,
  maxBodyBytes: number,
): Promise<void> {
  try {
    const request = await nodeToWebRequest(req, maxBodyBytes);
    const response = await handler(request);
    await sendWebResponse(res, response, req.method === 'HEAD');
  } catch (error) {
    if (!res.headersSent) {
      if (error instanceof RequestBodyTooLargeError) {
        res.statusCode = 413;
        res.setHeader('content-type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ error: error.message, status: 413 }));
        return;
      }
      console.error('[jango] Unhandled server error:', error);
      res.statusCode = 500;
      res.setHeader('content-type', 'text/plain; charset=utf-8');
      res.end('Internal Server Error');
    } else {
      res.destroy();
    }
  }
}
