import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { startNetwork, rpc, testPassword, testAudience, testMethod } from '../../scripts/dev/network.ts';
import { InvalidCredentialsError } from '../../src/server/auth/request.ts';
import type { FriendRequestPage } from '../../src/shared/http-api.ts';
import { rankingRegistration } from '../../src/shared/account-auth.ts';
import { createApiHandler } from '../../src/server/routes.ts';
import { startServer } from '../../src/server/server.ts';
import { SqliteScoreStorage } from '../../src/server/storage/sqlite.ts';
import { createTestAuthenticator } from '../../scripts/dev/check-server.ts';

let network: Awaited<ReturnType<typeof startNetwork>>;
before(async () => { network = await startNetwork([0, 0, 0]); });
after(async () => { await network?.close(); });

test('both PDS accounts resolve through the local identity directory', async () => {
  const { accounts, plc } = network.config;
  assert.equal(accounts.length, 2);
  assert.notEqual(accounts[0]!.pds, accounts[1]!.pds);
  for (const account of accounts) {
    const response = await fetch(`${plc}/${account.did}`);
    assert.equal(response.status, 200);
    const doc = await response.json() as { id: string; service: { serviceEndpoint: string }[] };
    assert.equal(doc.id, account.did);
    assert.ok(doc.service.some(service => service.serviceEndpoint === account.pds));
  }
});

test('PDS-issued service tokens verify for the intended account and operation', async t => {
  const authenticate = createTestAuthenticator(network.config);
  const request = (token: string) => ({ headers: { authorization: `Bearer ${token}` } });
  const verify = (token: string) => authenticate(request(token));
  for (const account of network.config.accounts) {
    const session = await rpc<{ accessJwt: string }>(account.pds, 'com.atproto.server.createSession', {
      identifier: account.handle, password: testPassword,
    });
    const expiresAt = Math.floor(Date.now() / 1000) + 60;
    const getToken = async (aud = testAudience, lxm = testMethod) => {
      const params = new URLSearchParams({ aud, lxm, exp: String(expiresAt) });
      const response = await fetch(`${account.pds}/xrpc/com.atproto.server.getServiceAuth?${params}`, {
        headers: { authorization: `Bearer ${session.accessJwt}` },
      });
      assert.equal(response.status, 200);
      return (await response.json() as { token: string }).token;
    };
    const token = await getToken();
    assert.equal(await verify(token), account.did);
    await assert.rejects(verify(await getToken('did:web:another.test')), InvalidCredentialsError);
    await assert.rejects(verify(await getToken(testAudience, 'app.ranking.test.other')), InvalidCredentialsError);
    const [header, body, signature] = token.split('.');
    const changedSignature = `${signature![0] === 'A' ? 'B' : 'A'}${signature!.slice(1)}`;
    await assert.rejects(verify(`${header}.${body}.${changedSignature}`), InvalidCredentialsError);

    const clock = t.mock.method(Date, 'now', () => (expiresAt + 1) * 1000);
    try {
      await assert.rejects(verify(token), InvalidCredentialsError);
    } finally {
      clock.mock.restore();
    }
  }
});

test('the API registers verified accounts, records scores, and keeps history private', async t => {
  const registration = rankingRegistration('https://ranking.example');
  const storage = new SqliteScoreStorage(':memory:', new Map([['sudoku', (a, b) => a.value - b.value]]));
  storage.seedGame({ id: 'sudoku', uri: '/sudoku.html' });
  const authenticate = createTestAuthenticator(network.config, registration.service);
  const app = await startServer({ host: '127.0.0.1', port: 0 }, createApiHandler(storage, registration, authenticate));
  t.after(async () => { await app.close(); storage.close(); });

  async function client(account: typeof network.config.accounts[number]) {
    const session = await rpc<{ accessJwt: string }>(account.pds, 'com.atproto.server.createSession', {
      identifier: account.handle, password: testPassword,
    });
    const { audience, method } = registration.service;
    const params = new URLSearchParams({ aud: audience, lxm: method });
    const response = await fetch(`${account.pds}/xrpc/com.atproto.server.getServiceAuth?${params}`, {
      headers: { authorization: `Bearer ${session.accessJwt}` },
    });
    assert.equal(response.status, 200);
    const { token } = await response.json() as { token: string };
    return async (path: string, body?: object) => {
      return fetch(app.url + path, {
        method: body ? 'POST' : 'GET',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
    };
  }

  const alice = await client(network.config.accounts[0]!);
  const bob = await client(network.config.accounts[1]!);
  const users = '/api/v1/users';
  const scores = '/api/v1/scores/sudoku/solve-time';
  const profile = { username: 'Player', profilePicture: null };
  const attempt = { gameInfo: '2026-12-05', value: 120 };
  assert.equal((await alice(users + '/me')).status, 404);
  assert.equal((await fetch(app.url + users, { method: 'POST' })).status, 401);
  assert.equal((await fetch(app.url + scores, { method: 'POST' })).status, 401);
  assert.equal((await alice(scores, attempt)).status, 403);
  assert.equal((await alice(users, {})).status, 400);
  const created = await alice(users, profile);
  assert.equal(created.status, 201);
  const player = await created.json() as { id: number };
  const historyPath = `${users}/${player.id}/sudoku`;
  const historyUrls = [historyPath, historyPath + '/solve-time'].map(path => path + '?start=0&end=10');
  assert.deepEqual(await (await fetch(app.url + created.headers.get('location')!)).json(), player);
  assert.deepEqual(await (await alice(users + '/me')).json(), player);
  assert.equal((await alice(users, profile)).status, 200);
  for (const history of historyUrls) {
    const unregistered = await bob(history);
    assert.equal(unregistered.status, 403);
    await unregistered.json();
  }
  const registeredBob = await bob(users, profile);
  assert.equal(registeredBob.status, 201);
  const other = await registeredBob.json() as { id: number };
  assert.equal((await bob(scores, { ...attempt, userId: player.id })).status, 403);
  const saved = await alice(scores, attempt);
  assert.equal(saved.status, 201);
  const savedScore = await saved.json() as { userId: number };
  assert.equal(savedScore.userId, player.id);
  const entries = await (await fetch(app.url + scores + '?gameInfo=2026-12-05&start=0&end=10')).json() as { userId: number }[];
  assert.deepEqual(entries.map(entry => entry.userId), [player.id]);

  const standings = scores + '/friends?gameInfo=2026-12-05&start=0&end=10';
  const inbox = users + '/me/friends?status=incoming&start=0&end=12';
  assert.deepEqual(await (await bob(standings)).json(), []);
  assert.equal((await alice('/api/v1/friends/' + other.id, { action: 'request' })).status, 200);
  const pending = await (await bob(inbox)).json() as FriendRequestPage;
  const requestId = pending.users[0]?.requestId;
  assert.ok(requestId);
  assert.deepEqual(pending, { users: [{ ...player, requestId }], total: 1 });
  assert.equal((await bob('/api/v1/friends/' + player.id, { action: 'accept', requestId })).status, 200);
  assert.deepEqual(await (await bob(standings)).json(), entries);

  for (const history of historyUrls) {
    const owner = await alice(history);
    assert.equal(owner.status, 200);
    assert.deepEqual(await owner.json(), [savedScore]);

    const otherPlayer = await bob(history);
    assert.equal(otherPlayer.status, 403);
    await otherPlayer.json();

    const anonymous = await fetch(app.url + history);
    assert.equal(anonymous.status, 401);
    assert.equal(anonymous.headers.get('www-authenticate'), 'Bearer');
    await anonymous.json();
  }
});

test('incorrect credentials fail without changing the seeded account', async () => {
  const account = network.config.accounts[0]!;
  await assert.rejects(rpc(account.pds, 'com.atproto.server.createSession', {
    identifier: account.handle, password: 'wrong-password',
  }));
  const session = await rpc<{ did: string }>(account.pds, 'com.atproto.server.createSession', {
    identifier: account.handle, password: testPassword,
  });
  assert.equal(session.did, account.did);
});

test('a partial startup failure releases ports and a restart creates fresh accounts', async () => {
  const reservations = [createServer(), createServer(), createServer()];
  const ports: number[] = [];
  const release = async (server: typeof reservations[number]) => {
    if (server.listening) await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  };
  let restarted: Awaited<ReturnType<typeof startNetwork>> | undefined;
  try {
    for (const server of reservations) {
      server.listen(0, '127.0.0.1');
      await once(server, 'listening');
      const address = server.address();
      assert.ok(address && typeof address !== 'string');
      ports.push(address.port);
    }
    await release(reservations[0]!);
    await release(reservations[1]!);
    // The second PDS collides after PLC and the first PDS have already started
    await assert.rejects(startNetwork(ports), { code: 'EADDRINUSE' });
    await release(reservations[2]!);
    restarted = await startNetwork(ports);
    const previousDid = restarted.config.accounts[0]!.did;
    await restarted.close();
    await restarted.close();
    restarted = await startNetwork(ports);
    assert.notEqual(restarted.config.accounts[0]!.did, previousDid);
  } finally {
    await restarted?.close();
    for (const server of reservations) await release(server);
  }
});
