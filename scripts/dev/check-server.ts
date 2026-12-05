import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import type { AtService } from '../../src/shared/account-auth.ts';
import { DidPlcResolver } from '@atproto/identity';
import { createAtAuthenticator } from '../../src/server/auth/at-service-token.ts';
import { adaptEndpoint } from '../../src/server/api.ts';
import { testAudience, testMethod, type NetworkConfig } from './network.ts';

/**
 * Authenticate fixture requests against the local PLC directory.
 *
 * @param config - Local network serving the test accounts.
 * @param service - Token audience and method used by the API under test.
 * @returns The server authenticator configured for the fixture's audience and method.
 */
export function createTestAuthenticator(config: NetworkConfig, service: AtService = { audience: testAudience, method: testMethod }) {
  const resolver = new DidPlcResolver(config.plc, 5000, undefined, fetch);
  return createAtAuthenticator(service, resolver);
}

/**
 * Start the OAuth test page and token verifier on the given loopback port
 *
 * @param config Local directory URL and test accounts used by the test page and verifier
 * @param port Loopback port to listen on
 * @returns The Vite server, ready to accept requests. Call close() when finished
 * @throws If the server cannot start, including when the port is unavailable
 */
export async function startCheckServer(config: NetworkConfig, port: number) {
  const authenticate = createTestAuthenticator(config);
  const check = adaptEndpoint(async request => ({
    status: 200, value: { did: await authenticate(request) },
  }));
  const server = await createServer({
    configFile: false,
    root: fileURLToPath(new URL('../../tests/fixtures/at-client/', import.meta.url)),
    server: { host: '127.0.0.1', port, strictPort: true },
    plugins: [{
      name: 'local-at-check',
      configureServer(vite) {
        vite.middlewares.use((request, response, next) => {
          if (request.url === '/network.json') {
            response.setHeader('content-type', 'application/json');
            response.setHeader('cache-control', 'no-store');
            response.end(JSON.stringify({ ...config, audience: testAudience, method: testMethod }));
          } else if (request.url === '/check' && request.method === 'POST') {
            check(request, response);
          } else next();
        });
      },
    }],
  });
  try { await server.listen(); } catch (error) { await server.close(); throw error; }
  return server;
}
