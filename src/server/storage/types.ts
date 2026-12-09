import type { FriendAction, FriendRequestPage, Relationship, RequestDirection } from '../../shared/http-api.ts';
import type { CatalogGame, Game, GameId, GameReview } from '../../shared/games.ts';
import type { PaginationQuery } from '../../shared/pagination.ts';
import type {
  LeaderboardEntry, LeaderboardQuery, NewScore, Score, ScoreId, ScoreType, User,
} from '../../shared/scores.ts';

export type {
  LeaderboardEntry,
  LeaderboardQuery,
  LeaderboardResponse,
  NewScore,
  Score,
  ScoreId,
  User,
} from '../../shared/scores.ts';

/** A player's attempts at a game, optionally of one score type, and the page to return */
export interface UserScoresQuery extends PaginationQuery {
  userId: User['id'];
  gameId: GameId;
  type?: ScoreType;
}

/**
 * Compare scores in leaderboard order
 *
 * @param a - First score
 * @param b - Second score from the same board
 * @returns A negative value when a ranks ahead of b, a positive value when b ranks ahead,
 * or zero for a tie
 */
export type ScoreComparator = (a: Score, b: Score) => number;

/** Server operations for recording attempts and reading standings */
export interface ScoreStorage {
  /**
   * Look up the iframe entry point and any published catalog details for a registered game
   *
   * @param id - Game ID
   * @returns The game record, or null if the game is unavailable
   */
  getGame(id: GameId): Promise<Game | CatalogGame | null>;

  /** Check whether the game is registered and has a ranking function. */
  hasGame(id: GameId): Promise<boolean>;

  /** Return listed games in game ID order, starting at start and stopping before end. */
  listGames(page: PaginationQuery): Promise<CatalogGame[]>;

  /** Return public reviews for a registered game, newest first. */
  listReviews(gameId: GameId, page: PaginationQuery): Promise<GameReview[]>;

  /**
   * Create a user
   *
   * @param user - Profile fields for the new user
   * @returns The assigned user ID
   */
  createUser(user: Omit<User, 'id'>): Promise<User['id']>;

  /**
   * Look up a user by ID
   *
   * @param id - Server-assigned user ID
   * @returns The stored user, or null if the ID is unknown
   */
  getUser(id: User['id']): Promise<User | null>;

  /**
   * Resolve an AT account to its RanKing user without creating one
   * @param did - Verified AT account DID
   * @returns The player ID, or null if the account has no linked user
   */
  getUserIdByDid(did: string): Promise<User['id'] | null>;

  /**
   * Resolve an AT account to its RanKing user, creating the user on first use
   * @param did - Verified AT account DID
   * @param profile - Initial profile fields used when creating a user
   * @returns The linked player ID and whether this call created the player
   */
  findOrCreateUserByDid(did: string, profile: Omit<User, 'id'>): Promise<{ id: User['id']; created: boolean }>;

  /**
   * List users in ascending ID order
   *
   * @param page - Zero-based start (inclusive) and end (exclusive)
   * @returns Users in that range, or an empty array past the last user
   */
  listUsers(page: PaginationQuery): Promise<User[]>;

  /**
   * List a player's accepted friends in ascending player ID order
   * @param userId - ID of the signed-in player
   * @param page - Zero-based start (inclusive) and end (exclusive)
   * @returns Friend profiles in that range, or an empty array if there are none
   */
  listFriends(userId: User['id'], page: PaginationQuery): Promise<User[]>;

  /** Return pending requests relative to the player, including the total before pagination. */
  listRequests(userId: number, direction: RequestDirection, page: PaginationQuery): Promise<FriendRequestPage>;

  /** Return the relationship as seen by the signed-in player. */
  getFriendStatus(userId: number, otherId: number): Promise<Relationship>;

  /** Apply a request or the recipient's response. Return null on conflict or 'limit' at the sender cap. */
  updateFriendship(userId: number, otherId: number, action: FriendAction): Promise<Relationship | 'limit' | null>;

  /**
   * Save an attempt alongside any earlier attempts
   *
   * @param score - Attempt with its submission timestamp and game information
   * @returns The assigned score ID
   */
  saveScore(score: NewScore): Promise<ScoreId>;

  /**
   * Look up a submitted attempt
   *
   * @param sid - Server-assigned score ID
   * @returns The stored score, or null for an unknown ID
   */
  getScore(sid: ScoreId): Promise<Score | null>;

  /**
   * List a player's attempts at a game, newest first
   *
   * @param query - Player, game, optional score type, and bounds for the page of attempts
   * @returns Attempts in that range, or an empty array past the last attempt
   */
  getUserScores(query: UserScoresQuery): Promise<Score[]>;

  /**
   * Read standings for one game instance
   *
   * @param query - Board selection and bounds for the page of ranked results
   * @param friendsOf - Restrict standings to this player and their accepted friends when supplied.
   * @returns The requested page of each player's best score and user details, ordered by the
   * game's comparator. Empty pages return an empty array. Ties may appear in any order
   */
  getLeaderboard(query: LeaderboardQuery, friendsOf?: number): Promise<LeaderboardEntry[]>;
}
