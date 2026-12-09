import type { CatalogGame, GameId } from './games.ts';
import type { PaginationQuery } from './pagination.ts';
import type { GameInfo, LeaderboardResponse, Score, ScoreId, ScoreType, User } from './scores.ts';

/** JSON response body for a failed API request */
export interface ApiError {
  error: string;
}

/** Score selection after parsing the integer ID */
export interface ScoreLookupQuery {
  sid: ScoreId;
}

/** User route parameters after parsing the integer ID */
export interface UserPath {
  id: number;
}

/** Route parameters for a game */
export interface GamePath {
  gid: GameId;
}

/** Route parameters for one score type within a game */
export interface GameScoreTypePath extends GamePath {
  type: ScoreType;
}

/** Route parameters for a player's attempts in a game */
export interface UserGamePath extends UserPath, GamePath {}

/** Route parameters for a player's attempts of one score type in a game */
export interface UserGameScoreTypePath extends UserGamePath {
  type: ScoreType;
}

/** Leaderboard query parameters after parsing page bounds */
export interface LeaderboardQueryParameters extends PaginationQuery {
  gameInfo: GameInfo;
}

export interface CreateUserBody {
  username: string;

  /** Profile-picture color */
  profilePicture: string | null;
}

/** Omitted fields keep their stored values; null clears the profile-picture color */
export interface UpdateUserBody {
  username?: string;
  profilePicture?: string | null;
}

export interface CreateGameBody {
  id: GameId;

  /** Game entry-point URI used as the iframe src */
  uri: string;
}

/** Score submission with the game and score type supplied by the path */
export interface SubmitScoreBody {
  /** If supplied, must match the authenticated player's ID. */
  userId?: number;
  value: number;
  gameInfo: GameInfo;
}

/** Score submission with the player and game supplied by the path */
export interface SubmitUserScoreBody {
  type: ScoreType;
  value: number;
  gameInfo: GameInfo;
}

/** Standings keyed by the game's score type, with page bounds applied to each array */
export type GameLeaderboardsResponse = Record<ScoreType, LeaderboardResponse>;

export type UserListResponse = User[];
export type GameListResponse = CatalogGame[];

export type RequestDirection = 'incoming' | 'outgoing';
export type FriendStatus = 'none' | RequestDirection | 'accepted';
export type FriendAction = { action: 'request' } | { action: 'accept' | 'decline'; requestId: string };
export type Relationship = { status: 'none' | 'accepted' } | { status: RequestDirection; requestId: string };

/** Pending requests and the count across all pages in the selected direction. */
export interface FriendRequestPage {
  users: (User & { requestId: string })[];
  total: number;
}
export type UserScoresResponse = Score[];
