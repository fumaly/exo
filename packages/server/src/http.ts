/**
 * Programmatic Node.js HTTP server. The production server bundle and custom
 * servers are both built on top of this.
 */

import * as http from 'node:http';
import { DEFAULT_MAX_BODY_BYTES } from './body';
import { toNodeHandler } from './request';

export interface CreateServerOptions {
  port?: number;
  host?: string;
  handler: (request: Request) => Promise<Response>;
  maxBodyBytes?: number;
  /** Honour `X-Forwarded-Host`/`X-Forwarded-Proto` from a reverse proxy. */
  trustProxy?: boolean;
}

export interface ListenInfo {
  port: number;
  host: string;
  url: string;
}

export interface JangoServer {
  /** Start listening. Resolves once the socket is bound. */
  listen(options?: { port?: number; host?: string }): Promise<ListenInfo>;
  /**
   * Stop accepting connections and close open sockets. In-flight requests get
   * `timeout` milliseconds to finish before their sockets are destroyed.
   */
  close(options?: { timeout?: number }): Promise<void>;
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
  const nodeHandler = toNodeHandler(options.handler, {
    maxBodyBytes,
    trustProxy: options.trustProxy === true,
  });

  const httpServer = http.createServer((req, res): void => {
    void nodeHandler(req, res);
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

    async close(closeOptions) {
      const timeout = closeOptions?.timeout ?? 0;
      await new Promise<void>((resolve) => {
        let finished = false;
        let timer: NodeJS.Timeout | undefined;
        const finish = (): void => {
          if (finished) {
            return;
          }
          finished = true;
          if (timer !== undefined) {
            clearTimeout(timer);
          }
          resolve();
        };
        httpServer.close(finish);
        // Idle keep-alive sockets never finish on their own.
        httpServer.closeIdleConnections();
        timer = setTimeout(() => httpServer.closeAllConnections(), timeout);
        timer.unref();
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
