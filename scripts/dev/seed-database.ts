import { demoListings } from '../../src/shared/demo-games.ts';
import { readConfig } from '../../src/server/config.ts';
import { comparators } from '../../src/server/games.ts';
import { SqliteScoreStorage } from '../../src/server/storage/sqlite.ts';

const storage = new SqliteScoreStorage(readConfig().databasePath, comparators);
try {
  storage.seedGame({ id: 'sudoku', uri: '/sudoku.html' }, {
    title: 'Sudoku',
    author: 'RanKing',
    coverUri: '/assets/games/sudoku.svg',
    description: 'Solve the daily Sudoku puzzle and compare your best time.',
    tags: ['Puzzle', 'Logic', 'Daily'],
    scoreType: 'solve-time',
    howToPlay: 'Use each digit from 1 to 9 once in every row, column and 3x3 box. Choose a square, then type or tap a number. Use the arrow keys to move and Notes to pencil in possibilities.\n\nThe puzzle changes at midnight UTC. The fastest solve wins. Revealing the solution invalidates your attempt for the day.',
  });
  for (const { id, uri, ...listing } of demoListings) storage.seedGame({ id, uri }, listing);
  storage.seedUser('Alice');
  storage.seedUser('Bob');
  console.log('test db init done');
} finally {
  storage.close();
}
