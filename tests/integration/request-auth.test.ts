import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Secp256k1Keypair } from '@atproto/crypto';
import { createServiceJwt } from '@atproto/xrpc-server';
import { createAtAuthenticator } from '../../src/server/auth/at-service-token.ts';
import { startServer } from '../../src/server/server.ts';
import { testAudience, testMethod } from '../../scripts/dev/network.ts';

test('protected requests distinguish invalid credentials from a key lookup outage', async t => {
  const authenticate = createAtAuthenticator({ audience: testAudience, method: testMethod }, {
    resolve: () => Promise.reject(new Error('Directory unavailable')),
  });
  const app = await startServer({ host: '127.0.0.1', port: 0 }, async request => ({
    status: 200, value: await authenticate(request),
  }));
  t.after(() => app.close());

  const parameters = {
    iss: 'did:plc:ewvi7nxzyoun6zhxrhs64oiz',
    aud: testAudience, lxm: testMethod, keypair: await Secp256k1Keypair.create(),
  };
  const expired = await createServiceJwt({ ...parameters, exp: Math.floor(Date.now() / 1000) - 1 });
  for (const authorization of ['', 'Basic abc', 'Bearer malformed', `Bearer ${expired}`]) {
    const response = await fetch(app.url, { headers: { authorization } });
    assert.equal(response.status, 401);
    assert.equal(response.headers.get('www-authenticate'), 'Bearer');
  }

  const token = await createServiceJwt(parameters);
  const response = await fetch(app.url, { headers: { authorization: `Bearer ${token}` } });
  assert.equal(response.status, 503);
});
