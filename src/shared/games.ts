/** Identifier used to associate a game with its scores and leaderboard */
export type GameId = string;

/** Game record used by the frontend to launch the game */
export interface Game {
  id: GameId;

  /** Game entry-point URI used as the iframe src */
  uri: string;
}
