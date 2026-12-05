import { readConfig } from '../../src/server/config.ts';
import { comparators } from '../../src/server/games.ts';
import { SqliteScoreStorage } from '../../src/server/storage/sqlite.ts';

const storage = new SqliteScoreStorage(readConfig().databasePath, comparators);
try {
  storage.seedGame({ id: 'sudoku', uri: '/sudoku.html' });
  storage.seedUser('Alice');
  storage.seedUser('Bob');
  console.log('test db init done');
} finally {
  storage.close();
}
