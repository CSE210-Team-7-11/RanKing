import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { InvalidCredentialsError, type AccountDid, type AuthenticateRequest } from '../../src/server/auth/request.ts';
import { createApiHandler } from '../../src/server/routes.ts';
import { startServer } from '../../src/server/server.ts';
import { SqliteScoreStorage } from '../../src/server/storage/sqlite.ts';
import { rankingRegistration } from '../../src/shared/account-auth.ts';

test('the friends endpoint returns the signed-in player\'s accepted friends', async t => {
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

test('only the recipient can resolve a request and only accepted friends share standings', async t => {
  const storage = new SqliteScoreStorage(':memory:', new Map([['sudoku', (a, b) => a.value - b.value]]));
  storage.seedGame({ id: 'sudoku', uri: '/sudoku.html' });
  const profiles: { id: number; username: string; profilePicture: null }[] = [];
  for (const username of ['alice', 'bob', 'charlie', 'diana']) {
    const profile = { username, profilePicture: null };
    const { id } = await storage.findOrCreateUserByDid(`did:web:${username}.example`, profile);
    profiles.push({ id, ...profile });
  }
  const app = await startServer({ host: '127.0.0.1', port: 0 }, createApiHandler(
    storage, rankingRegistration('https://ranking.example'), async request => {
      const player = profiles.find(p => request.headers.authorization === 'Bearer ' + p.username);
      if (!player) throw new InvalidCredentialsError();
      return `did:web:${player.username}.example`;
    },
  ));
  t.after(async () => { await app.close(); storage.close(); });

  async function call(name: string, path: string, action?: string, expected = 200, requestId?: string) {
    const response = await fetch(app.url + '/api/v1/' + path, {
      method: action ? 'POST' : 'GET',
      headers: { authorization: 'Bearer ' + name, 'content-type': 'application/json' },
      body: action ? JSON.stringify({ action, requestId }) : undefined,
    });
    assert.equal(response.status, expected, name + ' ' + path);
    return await response.json() as unknown;
  }

  const incoming = 'users/me/friends?status=incoming&start=0&end=1';
  const accepted = 'users/me/friends?start=0&end=13';
  const scores = 'scores/sudoku/solve-time/friends?gameInfo=today&start=0&end=1';
  for (const path of [incoming, 'friends/1', scores]) await call('unknown', path, undefined, 401);
  await call('unknown', 'friends/1', 'request', 401);
  await call('alice', 'friends/1', 'request', 400);
  await call('alice', 'friends/99', 'request', 404);
  await call('alice', 'friends/2', 'other', 400);
  await call('alice', accepted + '&status=invalid', undefined, 400);
  assert.deepEqual(await call('alice', 'friends/2'), { status: 'none' });
  const { requestId } = await call('alice', 'friends/2', 'request') as { requestId: string };
  assert.ok(requestId);
  assert.deepEqual(await call('bob', 'friends/1'), { status: 'incoming', requestId });
  await call('bob', 'friends/1', 'accept', 400);
  await call('bob', 'friends/1', 'decline', 409, 'stale');
  await call('alice', 'friends/2', 'request', 409);
  await call('bob', 'friends/1', 'request', 409);
  await call('alice', 'friends/2', 'accept', 409, requestId);
  await call('alice', 'friends/2', 'decline', 409, requestId);
  const charlie = await call('charlie', 'friends/2', 'request') as { requestId: string };
  assert.deepEqual(await call('bob', incoming), { users: [{ ...profiles[0], requestId }], total: 2 });
  assert.deepEqual(await call('bob', incoming.replace('start=0&end=1', 'start=2&end=3')), { users: [], total: 2 });
  assert.deepEqual(await call('charlie', incoming.replace('incoming', 'outgoing')), { users: [{ ...profiles[1], requestId: charlie.requestId }], total: 1 });
  assert.deepEqual(await call('diana', incoming), { users: [], total: 0 });
  assert.deepEqual(await call('bob', accepted), []);

  for (const [userId, value] of [[1, 60], [1, 50], [2, 70], [3, 40], [4, 30]] as const) {
    await storage.saveScore({ userId, value, gameId: 'sudoku', type: 'solve-time', gameInfo: 'today',
      submittedAt: new Date().toISOString() });
  }
  const best = async (path: string) => {
    const rows = await call('bob', path) as { userId: number; value: number }[];
    return rows.map(row => [row.userId, row.value]);
  };
  assert.deepEqual(await best(scores), [[2, 70]]);
  assert.deepEqual(await call('bob', 'friends/1', 'accept', 200, requestId), { status: 'accepted' });
  assert.deepEqual(await call('alice', 'friends/2'), { status: 'accepted' });
  assert.deepEqual(await call('alice', accepted), [profiles[1]]);
  assert.deepEqual(await call('bob', accepted), [profiles[0]]);
  await call('alice', 'friends/2', 'request', 409);
  assert.deepEqual(await best(scores), [[1, 50]]);
  assert.deepEqual(await best(scores.replace('start=0&end=1', 'start=1&end=2')), [[2, 70]]);
  assert.deepEqual(await best(scores.replace('/friends', '')), [[4, 30]]);
  assert.deepEqual(await call('bob', 'friends/3', 'decline', 200, charlie.requestId), { status: 'none' });
  await call('charlie', 'friends/2', 'request', 409);
  assert.deepEqual(await call('charlie', 'friends/2'), { status: 'none' });
  assert.deepEqual(await call('bob', incoming), { users: [], total: 0 });
});

test('an old decision cannot resolve a replacement invitation after the cooldown', async t => {
  const directory = mkdtempSync(join(tmpdir(), 'ranking-requests-'));
  const path = join(directory, 'db.sqlite');
  const storage = new SqliteScoreStorage(path, new Map());
  const database = new DatabaseSync(path);
  t.after(() => {
    database.close();
    storage.close();
    rmSync(directory, { recursive: true, force: true });
  });
  storage.seedUser('Alice');
  storage.seedUser('Bob');
  const first = await storage.updateFriendship(1, 2, { action: 'request' });
  assert.ok(first && first !== 'limit' && first.status === 'outgoing');
  const requestId = first.requestId;
  await storage.updateFriendship(2, 1, { action: 'decline', requestId });
  assert.equal(await storage.updateFriendship(1, 2, { action: 'request' }), null);
  database.exec('UPDATE friend_requests SET expires_at = 0');
  const next = await storage.updateFriendship(1, 2, { action: 'request' });
  assert.ok(next && next !== 'limit' && next.status === 'outgoing');
  assert.notEqual(next.requestId, requestId);
  for (const action of ['accept', 'decline'] as const) {
    assert.equal(await storage.updateFriendship(2, 1, { action, requestId }), null);
  }
  assert.deepEqual(await storage.getFriendStatus(2, 1), { status: 'incoming', requestId: next.requestId });
  database.exec('UPDATE friend_requests SET expires_at = 0');
  assert.deepEqual(await storage.listRequests(2, 'incoming', { start: 0, end: 10 }), { users: [], total: 0 });
  assert.equal(await storage.updateFriendship(2, 1, { action: 'accept', requestId: next.requestId }), null);
});

test('the outgoing limit applies per sender and a resolved request frees a slot', async t => {
  const storage = new SqliteScoreStorage(':memory:', new Map());
  t.after(() => storage.close());
  for (let id = 1; id <= 27; id++) storage.seedUser('player' + id);
  for (let id = 2; id <= 26; id++) {
    const sent = await storage.updateFriendship(1, id, { action: 'request' });
    assert.ok(sent && sent !== 'limit' && sent.status === 'outgoing');
  }
  assert.equal(await storage.updateFriendship(1, 27, { action: 'request' }), 'limit');
  const pending = await storage.getFriendStatus(2, 1);
  assert.ok(pending.status === 'incoming');
  await storage.updateFriendship(2, 1, { action: 'decline', requestId: pending.requestId });
  for (const sender of [1, 2]) {
    const sent = await storage.updateFriendship(sender, 27, { action: 'request' });
    assert.ok(sent && sent !== 'limit' && sent.status === 'outgoing');
  }
});
