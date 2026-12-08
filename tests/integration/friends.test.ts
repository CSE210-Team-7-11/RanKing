import assert from 'node:assert/strict';
import { test } from 'node:test';
import { InvalidCredentialsError, type AccountDid, type AuthenticateRequest } from '../../src/server/auth/request.ts';
import { createApiHandler } from '../../src/server/routes.ts';
import { startServer } from '../../src/server/server.ts';
import { SqliteScoreStorage } from '../../src/server/storage/sqlite.ts';
import { rankingRegistration } from '../../src/shared/account-auth.ts';

test('the friends endpoint returns the signed-in player’s accepted friends', async t => {
  const storage = new SqliteScoreStorage(':memory:', new Map());
  const accounts = new Map<string, AccountDid>([
    ['Bearer alice', 'did:web:alice.example'],
    ['Bearer bob', 'did:web:bob.example'],
    ['Bearer charlie', 'did:web:charlie.example'],
    ['Bearer diana', 'did:web:diana.example'],
    ['Bearer unregistered', 'did:web:unregistered.example'],
  ]);
  const authenticate: AuthenticateRequest = async request => {
    const did = accounts.get(request.headers.authorization ?? '');
    if (!did) throw new InvalidCredentialsError();
    return did;
  };
  const app = await startServer(
    { host: '127.0.0.1', port: 0 },
    createApiHandler(storage, rankingRegistration('https://ranking.example'), authenticate),
  );
  t.after(async () => {
    try {
      await app.close();
    } finally {
      storage.close();
    }
  });

  async function register(token: string, username: string, profilePicture: string | null = null) {
    const profile = { username, profilePicture };
    const did = accounts.get(`Bearer ${token}`);
    assert.ok(did);
    const { id } = await storage.findOrCreateUserByDid(did, profile);
    return { id, ...profile };
  }

  const bob = await register('bob', 'Bob', '#339955');
  const alice = await register('alice', 'Alice');
  const charlie = await register('charlie', 'Charlie');
  await register('diana', 'Diana');
  storage.seedFriendship(charlie.id, alice.id);
  storage.seedFriendship(alice.id, bob.id);
  storage.seedFriendship(bob.id, alice.id);

  function getFriends(token?: string, query = 'start=0&end=10') {
    const headers = token ? { authorization: `Bearer ${token}` } : undefined;
    return fetch(`${app.url}/api/v1/users/me/friends?${query}`, { headers });
  }

  const all = await getFriends('alice');
  assert.equal(all.status, 200);
  assert.deepEqual(await all.json(), [bob, charlie]);

  const mutual = await getFriends('bob');
  assert.equal(mutual.status, 200);
  assert.deepEqual(await mutual.json(), [alice]);

  const second = await getFriends('alice', 'start=1&end=2');
  assert.equal(second.status, 200);
  assert.deepEqual(await second.json(), [charlie]);

  const empty = await getFriends('diana');
  assert.equal(empty.status, 200);
  assert.deepEqual(await empty.json(), []);

  const invalidPage = await getFriends('alice', 'start=2&end=1');
  assert.equal(invalidPage.status, 400);
  await invalidPage.json();

  const unregistered = await getFriends('unregistered');
  assert.equal(unregistered.status, 404);
  await unregistered.json();

  const signedOut = await getFriends();
  assert.equal(signedOut.status, 401);
  assert.equal(signedOut.headers.get('www-authenticate'), 'Bearer');
  await signedOut.json();
});
