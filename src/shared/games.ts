/** Identifier used to associate a game with its scores and leaderboard */
export type GameId = string;

/** Game record used by the frontend to launch the game */
export interface Game {
  id: GameId;

  /** Game entry-point URI used as the iframe src */
  uri: string;
}

/** Store listing and instructions supplied by the game author. */
export interface GameDetails {
  title: string;
  author: string;
  coverUri: string;
  description: string;
  tags: string[];
  scoreType: string;
  howToPlay: string;
}

/** A listed game with its average player rating, or null before its first review. */
export interface CatalogGame extends Game, GameDetails {
  rating: number | null;
}

/** Public review attributed to the reviewer's current username. */
export interface GameReview {
  author: string;
  rating: number;
  text: string;
}
