import { createServer } from 'node:http';
import { once } from 'node:events';
import { adaptEndpoint, type EndpointHandler } from './api.ts';

/** Bind settings for the app server. Port 0 requests an available port */
export interface ServerOptions {
  host: string;
  port: number;
}

/**
 * Start the app server
 *
 * @param options - Bind settings for the server
 * @param endpoint - Handler for requests other than GET /api/health. Those requests
 * receive a 404 when the handler is omitted
 * @returns The listening URL and a close() function that stops the server
 * @throws If the server cannot listen on a TCP address
 */
export async function startServer(options: ServerOptions, endpoint?: EndpointHandler) {
  const listener = adaptEndpoint((request, url) => {
    if (request.method === 'GET' && url.pathname === '/api/health') {
      return { status: 200, value: { status: 'ok' } };
    }
    return endpoint ? endpoint(request, url) : { status: 404, value: { error: 'Not found' } };
  });
  const server = createServer((request, response) => {
    response.setHeader('cache-control', 'no-store');
    listener(request, response);
  });
  server.listen(options.port, options.host);
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Server has no TCP address');
  const host = address.family === 'IPv6' ? `[${address.address}]` : address.address;
  let closing: Promise<void> | undefined;
  return {
    url: `http://${host}:${address.port}`,
    /**
     * Stop listening and allow existing requests to finish for up to three seconds
     *
     * @returns The same shutdown promise on repeated calls
     * @throws If the HTTP server reports a shutdown error
     */
    close(): Promise<void> {
      return closing ??= new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(() => server.closeAllConnections(), 3_000);
        server.close(error => {
          clearTimeout(timeout);
          if (error) reject(error);
          else resolve();
        });
      });
    },
  };
}
