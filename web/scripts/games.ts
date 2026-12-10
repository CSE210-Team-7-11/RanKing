import { demoOrder } from '../../src/shared/demo-games.ts';
import type { Game } from '../../src/shared/games.ts';

export interface CatalogGame extends Game {
  title: string;
  author: string;
  coverUri: string;
  description: string;
  tags: string[];
  rating: number | null;
  scoreType: string;
  howToPlay?: string;
}

export interface Review {
  author: string;
  rating: number;
  text: string;
}

export async function getGame(id: string): Promise<CatalogGame> {
  const response = await fetch('/api/v1/games/' + encodeURIComponent(id));
  if (!response.ok) throw new Error('Could not load the game.');
  const game: CatalogGame = await response.json();
  if (game.id !== id || !game.uri || !game.title || !game.scoreType) {
    throw new Error('Game information is incomplete.');
  }
  return game;
}

/** Load the catalog in pages so the game filters can search across the full list. */
export async function getCatalog(): Promise<CatalogGame[]> {
  const games: CatalogGame[] = [];
  const size = 25;
  for (;;) {
    const start = games.length;
    const response = await fetch('/api/v1/games?start=' + start + '&end=' + (start + size));
    if (!response.ok) throw new Error('Could not load the catalog.');
    const page: CatalogGame[] = await response.json();
    if (!Array.isArray(page) || page.some(game => !game.id || !game.title || !game.scoreType)) {
      throw new Error('Invalid game list.');
    }
    if (page.length && games.some(game => game.id === page[0]?.id)) {
      throw new Error('Repeated catalog page.');
    }
    games.push(...page);
    if (page.length < size) {
      const order = (id: string) => { const i = demoOrder.indexOf(id); return i < 0 ? demoOrder.length : i; };
      return games.sort((a, b) => order(a.id) - order(b.id));
    }
  }
}

export function gameLink(game: CatalogGame): string {
  return 'game.html?gid=' + encodeURIComponent(game.id);
}

export function scoreRoute(game: CatalogGame): string {
  return encodeURIComponent(game.id) + '/' + encodeURIComponent(game.scoreType);
}

export async function populateGames(select: HTMLSelectElement) {
  const games = await getCatalog();
  const id = new URLSearchParams(location.search).get('gid');
  select.replaceChildren(...games.map(game => new Option(game.title, game.id)));
  if (games.some(game => game.id === id)) select.value = id!;
  select.disabled = !games.length;
  return games;
}
