import type { PaginationQuery } from '../../shared/pagination.ts';
import type { LeaderboardEntry, LeaderboardQuery, NewScore, Score, ScoreId, User } from '../../shared/scores.ts';

export type {
  LeaderboardEntry,
  LeaderboardQuery,
  LeaderboardResponse,
  NewScore,
  Score,
  ScoreId,
  User,
} from '../../shared/scores.ts';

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

  /** List the requested page of users in ID order */
  listUsers(page: PaginationQuery): Promise<User[]>;

  /**
   * Save an attempt alongside any earlier attempts
   *
   * @param score - Attempt with its submission timestamp and game information
   * @returns The assigned score ID
   */
  saveScore(score: NewScore): Promise<ScoreId>;

  /**
   * Read standings for one game instance
   *
   * @param query - Board selection and bounds for the page of ranked results
   * @returns The requested page of each player's best score and user details, ordered by the
   * game's comparator. Empty pages return an empty array. Ties may appear in any order
   */
  getLeaderboard(query: LeaderboardQuery): Promise<LeaderboardEntry[]>;
}
