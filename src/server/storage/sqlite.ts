/* eslint-disable @typescript-eslint/require-await --
   node:sqlite is synchronous; async keeps the ScoreStorage contract and turns SQLite errors into rejections */
import { DatabaseSync, type StatementSync } from 'node:sqlite';
import type { FriendAction, FriendRequestPage, FriendStatus, RequestDirection } from '../../shared/http-api.ts';
import type { CatalogGame, Game, GameDetails, GameId, GameReview } from '../../shared/games.ts';
import type { PaginationQuery } from '../../shared/pagination.ts';
import type {
  LeaderboardEntry, LeaderboardQuery, NewScore, Score, ScoreComparator, ScoreId, ScoreStorage, User, UserScoresQuery,
} from './types.ts';

/** Columns selected by the user queries */
type UserRow = Pick<User, 'id' | 'username' | 'profilePicture'>;

/** Stored attempt fields shared by score lookup and leaderboard queries */
type ScoreRow = Pick<Score, 'sid' | 'userId' | 'type' | 'value' | 'submittedAt' | 'gameId' | 'gameInfo'>;

/** Attempt and profile columns selected for leaderboard ranking */
type ScoreWithProfileRow = ScoreRow & Pick<UserRow, 'username' | 'profilePicture'>;

const scoreColumns = `s.id AS sid, s.user_id AS userId, s.type, s.value,
  s.submitted_at AS submittedAt, s.game_id AS gameId, s.game_info AS gameInfo`;

/**
 * Build a leaderboard entry with the player's profile
 *
 * @param row - Score joined with its player's profile fields
 * @returns The score with its user record
 */
function toEntry({ username, profilePicture, ...score }: ScoreWithProfileRow): LeaderboardEntry {
  return { ...score, user: { id: score.userId, username, profilePicture } };
}

const gameColumns = `g.id, g.uri, d.details,
  (SELECT avg(r.rating) FROM reviews r WHERE r.game_id = g.id) AS rating`;

type GameRow = Pick<Game, 'id' | 'uri'> & { details: string | null; rating: number | null };

/** Combine a stored launch target with its listing and current review average. */
function catalogGame(row: GameRow): CatalogGame {
  if (row.details === null) throw new Error('Missing catalog details');
  const details = JSON.parse(row.details) as GameDetails;
  return { ...details, id: row.id, uri: row.uri, rating: row.rating };
}

const friendIds = `
  SELECT higher_user_id FROM friendships WHERE lower_user_id = ?
  UNION ALL
  SELECT lower_user_id FROM friendships WHERE higher_user_id = ?
`;

const schema = `
  CREATE TABLE IF NOT EXISTS games (
    id TEXT PRIMARY KEY,
    uri TEXT NOT NULL
  ) STRICT;

  CREATE TABLE IF NOT EXISTS game_details (
    game_id TEXT PRIMARY KEY REFERENCES games (id) ON DELETE CASCADE,
    details TEXT NOT NULL CHECK (json_valid(details))
  ) STRICT;

  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL,
    profile_picture TEXT
  ) STRICT;

  CREATE TABLE IF NOT EXISTS at_accounts (
    did TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL UNIQUE REFERENCES users (id)
  ) STRICT;

  CREATE TABLE IF NOT EXISTS friendships (
    lower_user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    higher_user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    PRIMARY KEY (lower_user_id, higher_user_id),
    CHECK (lower_user_id < higher_user_id)
  ) STRICT;

  CREATE INDEX IF NOT EXISTS friendships_by_higher_user ON friendships (higher_user_id, lower_user_id);

  CREATE TABLE IF NOT EXISTS friend_requests (
    sender INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    recipient INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    PRIMARY KEY (sender, recipient),
    CHECK (sender <> recipient)
  ) STRICT;

  CREATE INDEX IF NOT EXISTS requests_by_recipient ON friend_requests (recipient, sender);

  CREATE TABLE IF NOT EXISTS reviews (
    id INTEGER PRIMARY KEY,
    game_id TEXT NOT NULL REFERENCES games (id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
    text TEXT NOT NULL,
    UNIQUE (game_id, user_id)
  ) STRICT;

  CREATE INDEX IF NOT EXISTS reviews_by_game ON reviews (game_id, id);

  CREATE TABLE IF NOT EXISTS scores (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users (id),
    type TEXT NOT NULL,
    value REAL NOT NULL,
    submitted_at TEXT NOT NULL,
    game_id TEXT NOT NULL,
    game_info TEXT NOT NULL
  ) STRICT;

  CREATE INDEX IF NOT EXISTS scores_by_board ON scores (game_id, game_info, type);
  CREATE INDEX IF NOT EXISTS scores_by_player_game ON scores (user_id, game_id);
`;

/** SQLite storage for users, score submissions, and leaderboard queries */
export class SqliteScoreStorage implements ScoreStorage {
  readonly #database: DatabaseSync;
  readonly #comparators: ReadonlyMap<string, ScoreComparator>;
  readonly #selectGame: StatementSync;
  readonly #insertUser: StatementSync;
  readonly #selectUser: StatementSync;
  readonly #selectAtAccount: StatementSync;
  readonly #insertAtAccount: StatementSync;
  readonly #selectUsers: StatementSync;
  readonly #selectFriends: StatementSync;
  readonly #insertScore: StatementSync;
  readonly #selectScore: StatementSync;
  readonly #selectUserScores: StatementSync;
  readonly #selectAttemptsForLeaderboard: StatementSync;
  readonly #selectFriendAttempts: StatementSync;

  /**
   * Open the database and create any missing score storage tables
   *
   * @param path - SQLite database path
   * @param comparators - Score ordering functions keyed by game ID
   * @throws If the database cannot be opened or initialized
   */
  constructor(path: string, comparators: ReadonlyMap<string, ScoreComparator>) {
    this.#comparators = comparators;
    this.#database = new DatabaseSync(path);
    this.#database.exec('PRAGMA foreign_keys = ON');
    this.#database.exec(schema);
    this.#selectGame = this.#database.prepare(`
      SELECT ${gameColumns} FROM games g LEFT JOIN game_details d ON d.game_id = g.id WHERE g.id = ?
    `);
    this.#insertUser = this.#database.prepare(
      'INSERT INTO users (username, profile_picture) VALUES (?, ?) RETURNING id',
    );
    this.#selectUser = this.#database.prepare(
      'SELECT id, username, profile_picture AS profilePicture FROM users WHERE id = ?',
    );
    this.#selectAtAccount = this.#database.prepare('SELECT user_id AS userId FROM at_accounts WHERE did = ?');
    this.#insertAtAccount = this.#database.prepare('INSERT INTO at_accounts (did, user_id) VALUES (?, ?)');
    this.#selectUsers = this.#database.prepare(
      'SELECT id, username, profile_picture AS profilePicture FROM users ORDER BY id LIMIT ? OFFSET ?',
    );
    this.#selectFriends = this.#database.prepare(`
      SELECT id, username, profile_picture AS profilePicture
      FROM users
      WHERE id IN (${friendIds})
      ORDER BY id LIMIT ? OFFSET ?
    `);
    this.#insertScore = this.#database.prepare(`
      INSERT INTO scores (user_id, type, value, submitted_at, game_id, game_info)
      VALUES (?, ?, ?, ?, ?, ?) RETURNING id
    `);
    this.#selectScore = this.#database.prepare(`SELECT ${scoreColumns} FROM scores s WHERE s.id = ?`);
    this.#selectUserScores = this.#database.prepare(`
      SELECT ${scoreColumns} FROM scores s
      WHERE s.user_id = ? AND s.game_id = ? AND s.type = coalesce(?, s.type)
      ORDER BY s.id DESC LIMIT ? OFFSET ?
    `);
    const attempts = `
      SELECT ${scoreColumns}, u.username, u.profile_picture AS profilePicture
      FROM scores s JOIN users u ON u.id = s.user_id
      WHERE s.game_id = ? AND s.game_info = ? AND s.type = ?
    `;
    this.#selectAttemptsForLeaderboard = this.#database.prepare(attempts);
    this.#selectFriendAttempts = this.#database.prepare(`
      ${attempts} AND s.user_id IN (SELECT ? UNION ALL ${friendIds})
    `);
  }

  /**
   * Store a built-in game's default URI on first registration
   *
   * @param game - Game ID and default iframe entry point
   * @param details - Supplying listing details publishes or updates the game in the catalog.
   * @throws If no ranking function is registered for the game
   */
  seedGame(game: Game, details?: GameDetails): void {
    if (!this.#comparators.has(game.id)) throw new Error(`No score comparator registered for game "${game.id}"`);
    this.#database.prepare('INSERT INTO games (id, uri) VALUES (?, ?) ON CONFLICT(id) DO NOTHING')
      .run(game.id, game.uri);
    if (details) {
      this.#database.prepare(`
        INSERT INTO game_details (game_id, details) VALUES (?, ?)
        ON CONFLICT(game_id) DO UPDATE SET details = excluded.details
      `).run(game.id, JSON.stringify(details));
    }
  }

  /** {@inheritDoc ScoreStorage.getGame} */
  async getGame(id: GameId): Promise<Game | CatalogGame | null> {
    if (!this.#comparators.has(id)) return null;
    const row = this.#selectGame.get(id) as GameRow | undefined;
    if (!row) return null;
    return row.details === null ? { id, uri: row.uri } : catalogGame(row);
  }

  /** {@inheritDoc ScoreStorage.listGames} */
  async listGames({ start, end }: PaginationQuery): Promise<CatalogGame[]> {
    const rows = this.#database.prepare(`
      SELECT ${gameColumns} FROM games g JOIN game_details d ON d.game_id = g.id
      WHERE g.id IN (SELECT value FROM json_each(?))
      ORDER BY g.id LIMIT ? OFFSET ?
    `).all(JSON.stringify([...this.#comparators.keys()]), Math.max(end - start, 0), start) as GameRow[];
    return rows.map(catalogGame);
  }

  /** {@inheritDoc ScoreStorage.listReviews} */
  async listReviews(gameId: GameId, { start, end }: PaginationQuery): Promise<GameReview[]> {
    const rows = this.#database.prepare(`
      SELECT u.username AS author, r.rating, r.text FROM reviews r JOIN users u ON u.id = r.user_id
      WHERE r.game_id = ? ORDER BY r.id DESC LIMIT ? OFFSET ?
    `).all(gameId, Math.max(end - start, 0), start) as Pick<GameReview, 'author' | 'rating' | 'text'>[];
    return rows.map(row => ({ ...row }));
  }

  /**
   * Create a user if the username is missing, preserving any existing profile
   *
   * @param username - Name to include in the user list
   */
  seedUser(username: string): void {
    this.#database.prepare(`
      INSERT INTO users (username)
      SELECT ? WHERE NOT EXISTS (SELECT 1 FROM users WHERE username = ?)
    `).run(username, username);
  }

  /**
   * Record a mutual friendship between two existing players
   * @param userId - First player ID
   * @param friendId - Second player ID
   */
  #addFriendship(userId: User['id'], friendId: User['id']): void {
    this.#database.prepare(`
      INSERT INTO friendships (lower_user_id, higher_user_id)
      VALUES (?, ?) ON CONFLICT (lower_user_id, higher_user_id) DO NOTHING
    `).run(Math.min(userId, friendId), Math.max(userId, friendId));
  }

  /** Seed a mutual friendship between existing players in either order. */
  seedFriendship(userId: number, friendId: number): void {
    this.#addFriendship(userId, friendId);
  }

  /** {@inheritDoc ScoreStorage.createUser} */
  async createUser({ username, profilePicture }: Omit<User, 'id'>): Promise<User['id']> {
    const row = this.#insertUser.get(username, profilePicture) as { id: number };
    return row.id;
  }

  /** {@inheritDoc ScoreStorage.getUser} */
  async getUser(id: User['id']): Promise<User | null> {
    const row = this.#selectUser.get(id) as UserRow | undefined;
    return row ? { ...row } : null;
  }

  #lookupUserIdByDid(did: string): User['id'] | null {
    const account = this.#selectAtAccount.get(did) as { userId: User['id'] } | undefined;
    return account?.userId ?? null;
  }

  /** {@inheritDoc ScoreStorage.getUserIdByDid} */
  async getUserIdByDid(did: string): Promise<User['id'] | null> {
    return this.#lookupUserIdByDid(did);
  }

  /** {@inheritDoc ScoreStorage.findOrCreateUserByDid} */
  async findOrCreateUserByDid(did: string, { username, profilePicture }: Omit<User, 'id'>) {
    const existingId = this.#lookupUserIdByDid(did);
    if (existingId !== null) return { id: existingId, created: false };

    this.#database.exec('BEGIN IMMEDIATE');
    try {
      // Another connection may have registered the account before we acquired the write lock.
      let userId = this.#lookupUserIdByDid(did);
      const created = userId === null;
      if (userId === null) {
        const user = this.#insertUser.get(username, profilePicture) as { id: number };
        userId = user.id;
        this.#insertAtAccount.run(did, userId);
      }
      this.#database.exec('COMMIT');
      return { id: userId, created };
    } catch (error) {
      if (this.#database.isTransaction) this.#database.exec('ROLLBACK');
      throw error;
    }
  }

  /** {@inheritDoc ScoreStorage.listUsers} */
  async listUsers({ start, end }: PaginationQuery): Promise<User[]> {
    const rows = this.#selectUsers.all(Math.max(end - start, 0), start) as UserRow[];
    return rows.map(row => ({ ...row }));
  }

  /** {@inheritDoc ScoreStorage.listFriends} */
  async listFriends(userId: User['id'], { start, end }: PaginationQuery): Promise<User[]> {
    const rows = this.#selectFriends.all(userId, userId, Math.max(end - start, 0), start) as UserRow[];
    return rows.map(row => ({ ...row }));
  }

  /** {@inheritDoc ScoreStorage.listRequests} */
  async listRequests(userId: number, direction: RequestDirection, { start, end }: PaginationQuery): Promise<FriendRequestPage> {
    const incoming = direction === 'incoming';
    const owner = incoming ? 'recipient' : 'sender';
    const other = incoming ? 'sender' : 'recipient';
    const rows = this.#database.prepare(`
      SELECT u.id, u.username, u.profile_picture AS profilePicture
      FROM friend_requests r JOIN users u ON u.id = r.${other}
      WHERE r.${owner} = ? ORDER BY r.${other} LIMIT ? OFFSET ?
    `).all(userId, Math.max(end - start, 0), start) as UserRow[];
    const count = this.#database.prepare(`
      SELECT count(*) AS total FROM friend_requests WHERE ${owner} = ?
    `).get(userId) as { total: number };
    return { users: rows.map(row => ({ ...row })), total: count.total };
  }

  #friendStatus(userId: number, otherId: number): FriendStatus {
    const accepted = this.#database.prepare(`
      SELECT 1 FROM friendships WHERE lower_user_id = ? AND higher_user_id = ?
    `).get(Math.min(userId, otherId), Math.max(userId, otherId));
    if (accepted) return 'accepted';
    const pending = this.#database.prepare(`
      SELECT sender FROM friend_requests WHERE (sender, recipient) IN ((?, ?), (?, ?))
    `).get(userId, otherId, otherId, userId);
    if (!pending) return 'none';
    return pending.sender === userId ? 'outgoing' : 'incoming';
  }

  /** {@inheritDoc ScoreStorage.getFriendStatus} */
  async getFriendStatus(userId: number, otherId: number): Promise<FriendStatus> {
    return this.#friendStatus(userId, otherId);
  }

  /** {@inheritDoc ScoreStorage.updateFriendship} */
  async updateFriendship(userId: number, otherId: number, action: FriendAction): Promise<FriendStatus | null> {
    if (userId === otherId) return null;
    // Serialize the status check with the write so simultaneous requests cannot cross.
    this.#database.exec('BEGIN IMMEDIATE');
    try {
      const current = this.#friendStatus(userId, otherId);
      let result: FriendStatus | null = null;
      if (action === 'request' && current === 'none') {
        this.#database.prepare('INSERT INTO friend_requests (sender, recipient) VALUES (?, ?)').run(userId, otherId);
        result = 'outgoing';
      } else if (current === 'incoming' && (action === 'accept' || action === 'decline')) {
        this.#database.prepare('DELETE FROM friend_requests WHERE sender = ? AND recipient = ?').run(otherId, userId);
        if (action === 'accept') this.#addFriendship(userId, otherId);
        result = action === 'accept' ? 'accepted' : 'none';
      }
      this.#database.exec('COMMIT');
      return result;
    } catch (error) {
      if (this.#database.isTransaction) this.#database.exec('ROLLBACK');
      throw error;
    }
  }

  /**
   * {@inheritDoc ScoreStorage.saveScore}
   *
   * @throws If the attempt belongs to an unknown user
   */
  async saveScore({ userId, type, value, submittedAt, gameId, gameInfo }: NewScore): Promise<ScoreId> {
    const row = this.#insertScore.get(userId, type, value, submittedAt, gameId, gameInfo) as { id: number };
    return row.id;
  }

  /** {@inheritDoc ScoreStorage.getScore} */
  async getScore(sid: ScoreId): Promise<Score | null> {
    const row = this.#selectScore.get(sid) as ScoreRow | undefined;
    return row ? { ...row } : null;
  }

  /** {@inheritDoc ScoreStorage.getUserScores} */
  async getUserScores({ userId, gameId, type, start, end }: UserScoresQuery): Promise<Score[]> {
    const rows = this.#selectUserScores.all(userId, gameId, type ?? null, Math.max(end - start, 0), start) as ScoreRow[];
    return rows.map(row => ({ ...row }));
  }

  /**
   * {@inheritDoc ScoreStorage.getLeaderboard}
   *
   * @throws If the game has no registered score comparator
   */
  async getLeaderboard({ gameId, gameInfo, type, start, end }: LeaderboardQuery, friendsOf?: number): Promise<LeaderboardEntry[]> {
    const compare = this.#comparators.get(gameId);
    if (!compare) throw new Error(`No score comparator registered for game "${gameId}"`);

    const bestByUser = new Map<User['id'], ScoreWithProfileRow>();
    const attempts = (friendsOf === undefined
      ? this.#selectAttemptsForLeaderboard.all(gameId, gameInfo, type)
      : this.#selectFriendAttempts.all(gameId, gameInfo, type, friendsOf, friendsOf, friendsOf)) as ScoreWithProfileRow[];
    for (const row of attempts) {
      const best = bestByUser.get(row.userId);
      if (!best || compare(row, best) < 0) bestByUser.set(row.userId, row);
    }
    return [...bestByUser.values()].sort(compare).slice(start, end).map(toEntry);
  }

  /** Close the database connection */
  close(): void {
    this.#database.close();
  }
}
