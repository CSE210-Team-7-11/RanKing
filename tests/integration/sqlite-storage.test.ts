import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, test } from 'node:test';
import { promisify } from 'node:util';
import { SqliteScoreStorage } from '../../src/server/storage/sqlite.ts';
import type { LeaderboardEntry, NewScore, Score, ScoreComparator, User } from '../../src/server/storage/types.ts';

const lowerIsBetter: ScoreComparator = (a, b) => a.value - b.value;
const higherIsBetter: ScoreComparator = (a, b) => b.value - a.value;
const comparators = new Map([['sudoku', lowerIsBetter], ['points', higherIsBetter]]);
const board = { gameId: 'sudoku', gameInfo: '2026-11-21', type: 'time' };
const page = { start: 0, end: 10 };

let directory: string;
let path: string;
let storage: SqliteScoreStorage;

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'ranking-storage-'));
  path = join(directory, 'ranking.sqlite');
  storage = new SqliteScoreStorage(path, comparators);
});

afterEach(async () => {
  storage.close();
  await rm(directory, { recursive: true, force: true });
});

function attempt(user: User, value: number, overrides: Partial<NewScore> = {}): NewScore {
  return { userId: user.id, value, submittedAt: '2026-11-21T12:00:00.000Z', ...board, ...overrides };
}

function entry(score: Score, user: User): LeaderboardEntry {
  return { ...score, user };
}

async function createUser(username: string, profilePicture: string | null = null): Promise<User> {
  return { id: await storage.createUser({ username, profilePicture }), username, profilePicture };
}

async function save(score: NewScore): Promise<Score> {
  return { ...score, sid: await storage.saveScore(score) };
}

/** Three players with several attempts each; best scores are b: 100, a: 150, c: 175 */
async function seedBoard() {
  const a = await createUser('a', '#00ff00');
  const b = await createUser('b');
  const c = await createUser('c');
  await save(attempt(a, 300));
  const aBest = await save(attempt(a, 150));
  await save(attempt(a, 200));
  const bBest = await save(attempt(b, 100));
  await save(attempt(c, 250));
  const cBest = await save(attempt(c, 175));
  return { first: entry(bBest, b), second: entry(aBest, a), third: entry(cBest, c) };
}

test('registered games retain their own launch URIs when storage reopens', async () => {
  const game = { id: 'points', uri: '/games/points/play.html' };
  storage.seedGame(game);
  storage.close();
  storage = new SqliteScoreStorage(path, comparators);
  storage.seedGame({ ...game, uri: '/other-default.html' });

  assert.deepEqual(await storage.getGame(game.id), game);
  assert.equal(await storage.getGame('sudoku'), null);
  assert.throws(() => storage.seedGame({ id: 'unknown', uri: '/unknown.html' }), /comparator/);
});

test('createUser assigns incrementing IDs that getUser resolves', async () => {
  const alice = await createUser('alice', '#ff0000');
  const bob = await createUser('bob');

  assert.equal(bob.id, alice.id + 1);
  assert.deepEqual(await storage.getUser(alice.id), alice);
  assert.deepEqual(await storage.getUser(bob.id), bob);
});

test('getUser returns null for an unknown ID', async () => {
  assert.equal(await storage.getUser(1), null);
});

test('AT accounts use distinct player IDs even when their profile names match', async () => {
  const profile = { username: 'Alice', profilePicture: null };
  const demo = await createUser(profile.username);
  const aliceDid = 'did:web:alice.example';
  const bobDid = 'did:web:bob.example';

  assert.equal(await storage.getUserIdByDid(aliceDid), null);
  assert.deepEqual(await storage.listUsers(page), [demo]);

  const { id: aliceId, created } = await storage.findOrCreateUserByDid(aliceDid, profile);
  assert.equal(created, true);
  const { id: bobId } = await storage.findOrCreateUserByDid(bobDid, profile);
  assert.notEqual(aliceId, demo.id);
  assert.notEqual(aliceId, bobId);
  assert.equal(await storage.getUserIdByDid(aliceDid), aliceId);
  assert.equal(await storage.getUserIdByDid(bobDid), bobId);
  const existing = await storage.findOrCreateUserByDid(aliceDid, { ...profile, username: 'Alice2' });
  assert.deepEqual(existing, { id: aliceId, created: false });
  assert.deepEqual(await storage.listUsers(page), [demo, { id: aliceId, ...profile }, { id: bobId, ...profile }]);
});

test('AT account links and existing scores survive reopening the database', async () => {
  const demo = await createUser('Demo');
  const originalScore = await save(attempt(demo, 120));
  const did = 'did:web:alice.example';
  const profile = { username: 'Alice', profilePicture: '#339955' };
  const { id: userId } = await storage.findOrCreateUserByDid(did, profile);

  storage.close();
  storage = new SqliteScoreStorage(path, comparators);

  assert.equal(await storage.getUserIdByDid(did), userId);
  assert.deepEqual(await storage.findOrCreateUserByDid(did, profile), { id: userId, created: false });
  assert.deepEqual(await storage.getUser(userId), { id: userId, ...profile });
  assert.deepEqual(await storage.getScore(originalScore.sid), originalScore);
});

test('seeding adds demo data and preserves it across repeat runs', async t => {
  const player = await createUser('Existing player', '#ff0000');
  const score = await save(attempt(player, 120));
  const seed = () => promisify(execFile)(process.execPath, ['scripts/dev/seed-database.ts'], {
    env: { ...process.env, DATABASE_PATH: path },
  });
  const database = new DatabaseSync(path, { readOnly: true });
  t.after(() => database.close());
  const games = database.prepare('SELECT id, uri FROM games ORDER BY id');
  const allUsers = { start: 0, end: Number.MAX_SAFE_INTEGER };

  await seed();
  const seededGames = games.all();
  const users = await storage.listUsers(allUsers);
  assert.ok(seededGames.length > 0);
  assert.ok(users.some(user => user.id !== player.id));
  assert.deepEqual(await storage.getUser(player.id), player);

  await seed();
  assert.deepEqual(games.all(), seededGames);
  assert.deepEqual(await storage.listUsers(allUsers), users);
  assert.deepEqual(await storage.getScore(score.sid), score);
});

test('listUsers returns the requested page in ID order', async () => {
  const users = [await createUser('a'), await createUser('b'), await createUser('c')];

  assert.deepEqual(await storage.listUsers(page), users);
  assert.deepEqual(await storage.listUsers({ start: 1, end: 2 }), [users[1]]);
  assert.deepEqual(await storage.listUsers({ start: 3, end: 5 }), []);
});

/** Alice's Sudoku attempts in submission order, plus attempts her Sudoku history excludes */
async function seedHistory() {
  const alice = await createUser('alice');
  const bob = await createUser('bob');
  const attempts = [
    await save(attempt(alice, 120)),
    await save(attempt(alice, 90, { gameInfo: '2026-11-22' })),
    await save(attempt(alice, 3, { type: 'mistakes' })),
  ];
  await save(attempt(bob, 100));
  await save(attempt(alice, 50, { gameId: 'points' }));
  return { alice, attempts };
}

test('getUserScores lists a player\'s attempts at a game across puzzles, newest first', async () => {
  const { alice, attempts: [first, second, third] } = await seedHistory();

  assert.deepEqual(await storage.getUserScores({ userId: alice.id, gameId: 'sudoku', ...page }), [third, second, first]);
});

test('getUserScores filters by score type when one is given', async () => {
  const { alice, attempts: [first, second] } = await seedHistory();

  assert.deepEqual(
    await storage.getUserScores({ userId: alice.id, gameId: 'sudoku', type: 'time', ...page }),
    [second, first],
  );
});

test('getUserScores returns the requested page', async () => {
  const { alice, attempts: [, second] } = await seedHistory();
  const query = { userId: alice.id, gameId: 'sudoku' };

  assert.deepEqual(await storage.getUserScores({ ...query, start: 1, end: 2 }), [second]);
  assert.deepEqual(await storage.getUserScores({ ...query, start: 3, end: 5 }), []);
});

test('users and attempts persist after the database is reopened', async () => {
  const alice = await createUser('alice', '#ff0000');
  await save(attempt(alice, 120));
  const best = await save(attempt(alice, 90));
  storage.close();

  storage = new SqliteScoreStorage(path, comparators);
  assert.deepEqual(await storage.getUser(alice.id), alice);
  assert.deepEqual(await storage.getLeaderboard({ ...board, ...page }), [entry(best, alice)]);
});

test('saveScore returns a distinct incrementing score ID for each attempt', async () => {
  const alice = await createUser('alice');
  const first = await storage.saveScore(attempt(alice, 120));
  const second = await storage.saveScore(attempt(alice, 120));

  assert.ok(Number.isSafeInteger(first));
  assert.equal(second, first + 1);
});

test('saveScore rejects an attempt for an unknown user', async () => {
  await assert.rejects(storage.saveScore(attempt({ id: 1, username: 'ghost', profilePicture: null }, 100)), {
    code: 'ERR_SQLITE_ERROR',
  });
});

test('leaderboard has one entry per player, ranked by their best attempt', async () => {
  const { first, second, third } = await seedBoard();

  assert.deepEqual(await storage.getLeaderboard({ ...board, ...page }), [first, second, third]);
});

test('leaderboard returns the entries from start to end', async () => {
  const { second } = await seedBoard();

  assert.deepEqual(await storage.getLeaderboard({ ...board, start: 1, end: 2 }), [second]);
});

test('leaderboard returns an empty page past the last entry', async () => {
  await seedBoard();

  assert.deepEqual(await storage.getLeaderboard({ ...board, start: 3, end: 5 }), []);
});

test('leaderboard excludes attempts from other games, puzzles, and score types', async () => {
  const { first, second, third } = await seedBoard();
  const b = first.user;
  await save(attempt(b, 50, { gameInfo: '2026-11-20' }));
  await save(attempt(b, 40, { type: 'mistakes' }));
  await save(attempt(third.user, 10, { gameId: 'points' }));

  assert.deepEqual(await storage.getLeaderboard({ ...board, ...page }), [first, second, third]);
});

test('leaderboard ranks with the comparator registered for the game', async () => {
  const a = await createUser('a');
  const b = await createUser('b');
  const points = { gameId: 'points', gameInfo: 'classic', type: 'points' };
  await save(attempt(a, 10, points));
  const aBest = await save(attempt(a, 40, points));
  const bBest = await save(attempt(b, 30, points));

  assert.deepEqual(await storage.getLeaderboard({ ...points, ...page }), [entry(aBest, a), entry(bBest, b)]);
});

test('leaderboard rejects a game with no registered comparator', async () => {
  await assert.rejects(
    storage.getLeaderboard({ ...board, gameId: 'unknown', ...page }),
    /No score comparator registered for game "unknown"/,
  );
});

test('catalog pages and ratings use the stored game, its reviews and the registered comparators', async t => {
  const details = {
    title: 'Points', author: 'Example', coverUri: '/cover.svg', tags: ['Arcade'],
    howToPlay: 'Collect points.', description: 'Try for a high score.', scoreType: 'points',
  };
  const points = { id: 'points', uri: '/custom.html' };
  storage.seedGame(points);
  storage.seedGame({ ...points, uri: '/default.html' }, details);
  storage.seedGame({ id: 'sudoku', uri: '/sudoku.html' }, { ...details, title: 'Sudoku' });
  const listing = { ...points, ...details, rating: null };
  assert.deepEqual(await storage.listGames({ start: 0, end: 1 }), [listing]);
  assert.deepEqual(await storage.getGame('points'), listing);
  assert.deepEqual(await storage.listReviews('points', page), []);
  const alice = await createUser('Alice');
  const bob = await createUser('Bob');
  const db = new DatabaseSync(path);
  t.after(() => db.close());
  const review = db.prepare('INSERT INTO reviews (user_id, game_id, rating, text) VALUES (?, ?, ?, ?)');
  review.run(alice.id, 'points', 4, 'Fun');
  review.run(bob.id, 'points', 5, 'Great');
  review.run(alice.id, 'sudoku', 3, 'Challenging');
  assert.deepEqual(await storage.listReviews('points', { start: 1, end: 2 }),
    [{ author: 'Alice', rating: 4, text: 'Fun' }]);
  assert.deepEqual(await storage.getGame('points'), { ...listing, rating: 4.5 });
  assert.deepEqual((await storage.listGames(page)).map(game => game.rating), [4.5, 3]);
  const limited = new SqliteScoreStorage(path, new Map([['sudoku', lowerIsBetter]]));
  t.after(() => limited.close());
  assert.deepEqual((await limited.listGames({ start: 0, end: 1 })).map(game => game.id), ['sudoku']);
});
