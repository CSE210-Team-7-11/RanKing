import type { Game, GameDetails } from './games.ts';

/** Store order used for the demo. */
export const demoOrder = ['sudoku', 'minesweeper', 'nonogram', 'lights-out', 'hex-paths', 'four-in-a-row'];

const listings = [
  ['Minesweeper', 'Logic', 'Clear the field without uncovering a mine.', 'Reveal every safe tile. Numbers count adjacent mines. Right-click a tile or use Place flags to mark it. Your fastest clear wins.'],
  ['Nonogram', 'Daily', 'Read the clues to uncover a hidden picture.', 'Each clue gives the lengths of consecutive ink runs in that row or column, in order. Leave at least one blank between runs. Tap to fill or clear a tile. Use Mark blank to cross off empty squares. Your fastest solve wins.'],
  ['Lights Out', 'Strategy', 'Turn off every light on the board.', 'Press a light to toggle it and its horizontal and vertical neighbors. Turn all the lights off in as few presses as possible.'],
  ['Hex Paths', 'Paths', 'Rotate the pipes to connect the two terminals.', 'Rotate tiles clockwise to carry power from the gold source to the far terminal. Only matching pipe ends connect. Turn direction reverses rotation. The fewest turns wins.'],
  ['Four in a Row', 'Classic', 'Connect four before your opponent does.', 'Choose a column to drop a gold disc. Connect four horizontally, vertically, or diagonally before the purple opponent does. Rank by the fewest discs you used to win.'],
] as const;

/** Catalog metadata and iframe entry points for the five additional games. */
export const demoListings: (Game & GameDetails)[] = listings.map(([title, tag, description, howToPlay]) => {
  const id = title.toLowerCase().replaceAll(' ', '-');
  return {
    id, title, author: 'Team 7-11', tags: [tag], description, howToPlay,
    uri: id === 'minesweeper' ? '/games/minesweeper.html' : '/puzzles.html?game=' + id,
    coverUri: '/assets/games/' + id + '.svg',
    scoreType: id === 'minesweeper' || id === 'nonogram' ? 'solve-time' : 'moves',
  };
});
