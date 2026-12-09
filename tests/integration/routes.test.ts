import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { rankingRegistration } from '../../src/shared/account-auth.ts';
import { createApiHandler } from '../../src/server/routes.ts';
import { startServer } from '../../src/server/server.ts';
import { SqliteScoreStorage } from '../../src/server/storage/sqlite.ts';
import type { NewScore } from '../../src/shared/scores.ts';

const registration = rankingRegistration('https://ranking.example');
const aliceDid = 'did:web:alice.example' as const;
const alice = { id: 3, username: 'Alice', profilePicture: null };
const bob = { id: 5, username: 'Bob', profilePicture: '#339955' };
const scorePath = '/api/v1/scores/sudoku/solve-time';
const submission = { userId: alice.id, value: 120, gameInfo: '2026-11-24' };

type RouteStorage = Parameters<typeof createApiHandler>[0];

/**
 * Start the API with storage overrides for a route test
 *
 * @param t - Test context that closes the server after the test
 * @param overrides - Storage methods to replace for this request scenario
 * @returns The base URL of the listening server
 */
async function startFixture(t: TestContext, overrides: Partial<RouteStorage> = {}) {
  const storage: RouteStorage = {
    findOrCreateUserByDid: async () => assert.fail('Unexpected signup'),
    getUserIdByDid: async did => did === aliceDid ? alice.id : null,
    hasGame: async id => id === 'sudoku',
    getGame: async id => id === 'sudoku' ? { id, uri: '/sudoku.html' } : null,
    getUser: async id => [alice, bob].find(user => user.id === id) ?? null,
    getScore: async () => assert.fail('Unexpected getScore call'),
    getUserScores: async () => assert.fail('Unexpected getUserScores call'),
    saveScore: async () => assert.fail('Unexpected saveScore call'),
    getLeaderboard: async () => assert.fail('Unexpected getLeaderboard call'),
    listUsers: async () => assert.fail('Unexpected listUsers call'),
    listFriends: async () => assert.fail('Unexpected listFriends call'),
    listGames: async () => assert.fail('Unexpected listGames call'),
    listReviews: async () => assert.fail('Unexpected listReviews call'),
    listRequests: async () => assert.fail('Unexpected listRequests call'),
    getFriendStatus: async () => assert.fail('Unexpected getFriendStatus call'),
    updateFriendship: async () => assert.fail('Unexpected updateFriendship call'),
    ...overrides,
  };
  const app = await startServer({ host: '127.0.0.1', port: 0 }, createApiHandler(storage, registration, async () => aliceDid));
  t.after(() => app.close());
  return app.url;
}

/**
 * Post a JSON score submission to the test server
 *
 * @param url - Test server base URL
 * @param body - Request payload, including invalid submissions under test
 * @param path - Score route to exercise. Defaults to the Sudoku solve-time route
 * @returns The HTTP response
 */
function submit(url: string, body: unknown, path = scorePath) {
  return fetch(url + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

test('score submission uses path fields and returns its assigned ID', async t => {
  const attempts: NewScore[] = [];
  const url = await startFixture(t, {
    saveScore: async score => {
      attempts.push(score);
      return 42;
    },
  });
  // Treat the score and gameInfo as game-defined values.
  const body = { ...submission, value: -4.5, gameInfo: 'round-a' };
  const response = await submit(url, {
    ...body,
    gameId: 'ignored',
    type: 'ignored',
    sid: 9,
    submittedAt: '2000-01-01T00:00:00.000Z',
  });
  assert.equal(response.status, 201);
  assert.equal(response.headers.get('location'), '/api/v1/scores?sid=42');
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const [saved] = attempts;
  assert.ok(saved);
  assert.equal(new Date(saved.submittedAt).toISOString(), saved.submittedAt);
  assert.notEqual(saved.submittedAt, '2000-01-01T00:00:00.000Z');
  assert.deepEqual(saved, { ...body, gameId: 'sudoku', type: 'solve-time', submittedAt: saved.submittedAt });
  assert.deepEqual(await response.json(), { ...saved, sid: 42 });
});

test('score submission rejects invalid fields, unknown games, and another player ID', async t => {
  const url = await startFixture(t);
  for (const body of [
    null,
    { ...submission, userId: 1.5 },
    { ...submission, value: '120' },
    { ...submission, gameInfo: 4 },
  ]) {
    const response = await submit(url, body);
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { error: 'Invalid score submission' });
  }

  const game = await submit(url, submission, '/api/v1/scores/unknown/solve-time');
  assert.equal(game.status, 400);
  await game.json();
  const user = await submit(url, { ...submission, userId: 123 });
  assert.equal(user.status, 403);
  assert.deepEqual(await user.json(), { error: 'Cannot submit a score for another player' });
});

test('leaderboard forwards the game, score type, puzzle, and page and returns rows with score IDs', async t => {
  const entry = {
    ...submission,
    gameInfo: 'round-a',
    sid: 42,
    gameId: 'sudoku',
    type: 'solve-time',
    submittedAt: '2026-11-24T20:00:00.000Z',
    user: alice,
  };
  const url = await startFixture(t, {
    getLeaderboard: async query => {
      assert.deepEqual(query, { gameId: 'sudoku', type: 'solve-time', gameInfo: 'round-a', start: 1, end: 3 });
      return [entry];
    },
  });
  const response = await fetch(`${url}${scorePath}?gameInfo=round-a&start=1&end=3`);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), [entry]);
});

test('the leaderboard, user list, and score history reject missing or invalid page bounds', async t => {
  const url = await startFixture(t);
  for (const query of [
    'end=2',
    'start=&end=2',
    'start=-1&end=2',
    'start=0&end=2.5',
    'start=3&end=2',
    'start=0&end=9007199254740992',
  ]) {
    const leaderboard = await fetch(`${url}${scorePath}?gameInfo=round-a&${query}`);
    assert.equal(leaderboard.status, 400, query);
    await leaderboard.json();
    const users = await fetch(`${url}/api/v1/users?${query}`);
    assert.equal(users.status, 400, query);
    await users.json();
    const history = await fetch(`${url}/api/v1/users/3/sudoku?${query}`);
    assert.equal(history.status, 400, query);
    await history.json();
  }
  const missingGameInfo = await fetch(`${url}${scorePath}?start=0&end=2`);
  assert.equal(missingGameInfo.status, 400);
  await missingGameInfo.json();
});

test('score history forwards the player, game, optional score type, and page', async t => {
  const history = [{ ...submission, sid: 42, gameId: 'sudoku', type: 'solve-time', submittedAt: '2026-11-24T20:00:00.000Z' }];
  const queries: unknown[] = [];
  const url = await startFixture(t, {
    getUserScores: async query => {
      queries.push(query);
      return history;
    },
  });
  for (const path of ['/api/v1/users/3/sudoku', '/api/v1/users/3/sudoku/solve-time']) {
    const response = await fetch(`${url}${path}?start=1&end=3`);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), history);
  }
  assert.deepEqual(queries, [
    { userId: 3, gameId: 'sudoku', type: undefined, start: 1, end: 3 },
    { userId: 3, gameId: 'sudoku', type: 'solve-time', start: 1, end: 3 },
  ]);
});

test('score history rejects malformed paths, unknown games, and other player IDs', async t => {
  const url = await startFixture(t);
  for (const [path, status] of [
    ['/api/v1/users/abc/sudoku', 400],
    ['/api/v1/users/3/%E0', 400],
    ['/api/v1/users/3/unknown', 404],
    ['/api/v1/users/5/sudoku', 403],
    ['/api/v1/users/123/sudoku', 403],
  ] as const) {
    const response = await fetch(`${url}${path}?start=0&end=1`);
    assert.equal(response.status, status, path);
    await response.json();
  }
});

test('score lookup follows the submission link even after a better attempt', async t => {
  const storage = new SqliteScoreStorage(':memory:', new Map([['sudoku', (a, b) => a.value - b.value]]));
  storage.seedGame({ id: 'sudoku', uri: '/sudoku.html' });
  const { id: userId } = await storage.findOrCreateUserByDid(aliceDid, { username: 'Alice', profilePicture: null });
  const app = await startServer({ host: '127.0.0.1', port: 0 }, createApiHandler(storage, registration, async () => aliceDid));
  t.after(async () => {
    await app.close();
    storage.close();
  });

  const first = await submit(app.url, { ...submission, userId });
  assert.equal(first.status, 201);
  const location = first.headers.get('location');
  assert.ok(location);
  const better = await submit(app.url, { ...submission, userId, value: submission.value - 1 });
  assert.equal(better.status, 201);
  const lookup = await fetch(new URL(location, app.url));
  assert.equal(lookup.status, 200);
  assert.deepEqual(await lookup.json(), await first.json());
  assert.equal((await fetch(`${app.url}/api/v1/scores?sid=999`)).status, 404);
});

test('score lookup requires a positive integer ID', async t => {
  const url = await startFixture(t);
  for (const query of ['', '?sid=', '?sid=0', '?sid=-1', '?sid=1.5', '?sid=abc', '?sid=9007199254740992']) {
    assert.equal((await fetch(`${url}/api/v1/scores${query}`)).status, 400, query);
  }
});

test('game lookup returns the registered iframe URI from SQLite', async t => {
  const storage = new SqliteScoreStorage(':memory:', new Map([['points', (a, b) => b.value - a.value]]));
  const game = { id: 'points', uri: '/games/points/play.html' };
  storage.seedGame(game);
  const app = await startServer({ host: '127.0.0.1', port: 0 }, createApiHandler(storage, registration, async () => aliceDid));
  t.after(async () => {
    await app.close();
    storage.close();
  });

  const response = await fetch(`${app.url}/api/v1/games/points`);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), game);
});

test('the demo can fetch a page of users and the Sudoku game record', async t => {
  const url = await startFixture(t, {
    listUsers: async ({ start, end }) => [alice, bob].slice(start, end),
  });
  const users = await fetch(`${url}/api/v1/users?start=1&end=2`);
  assert.equal(users.status, 200);
  assert.deepEqual(await users.json(), [bob]);
  const emptyPage = await fetch(`${url}/api/v1/users?start=1&end=1`);
  assert.equal(emptyPage.status, 200);
  assert.deepEqual(await emptyPage.json(), []);

  const game = await fetch(`${url}/api/v1/games/sudoku`);
  assert.equal(game.status, 200);
  assert.deepEqual(await game.json(), { id: 'sudoku', uri: '/sudoku.html' });
  const missing = await fetch(`${url}/api/v1/games/unknown`);
  assert.equal(missing.status, 404);
  await missing.json();

  const health = await fetch(`${url}/api/health`);
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), { status: 'ok' });
});

test('the store reads paged listings, instructions and reviews without signing in', async t => {
  const storage = new SqliteScoreStorage(':memory:', new Map([['points', (a, b) => b.value - a.value]]));
  const game = { id: 'points', uri: '/points.html' };
  const details = {
    title: 'Points', author: 'Test', coverUri: '/cover.svg', tags: ['Daily'],
    howToPlay: 'Score points.', description: 'A points game.', scoreType: 'points',
  };
  storage.seedGame(game, details);
  const app = await startServer({ host: '127.0.0.1', port: 0 }, createApiHandler(storage, registration));
  t.after(async () => { await app.close(); storage.close(); });
  const games = app.url + '/api/v1/games';
  const listing = { ...game, ...details, rating: null };
  assert.deepEqual(await (await fetch(games + '?start=0&end=25')).json(), [listing]);
  assert.deepEqual(await (await fetch(games + '?start=1&end=2')).json(), []);
  assert.deepEqual(await (await fetch(games + '/points')).json(), listing);
  assert.deepEqual(await (await fetch(games + '/points/reviews?start=0&end=6')).json(), []);
  assert.equal((await fetch(games + '/unknown/reviews?start=0&end=6')).status, 404);
  assert.equal((await fetch(games + '/points/reviews?start=2&end=1')).status, 400);
  for (const path of [games, games + '/points/reviews']) {
    assert.equal((await fetch(path + '?start=0')).status, 400);
    assert.equal((await fetch(path + '?end=5')).status, 400);
    assert.equal((await fetch(path + '?start=50&end=150')).status, 200);
    assert.equal((await fetch(path + '?start=50&end=151')).status, 400);
  }
});
