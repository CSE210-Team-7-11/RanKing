import { rankingRegistration } from '../shared/account-auth.ts';
import { readConfig } from './config.ts';
import { comparators } from './games.ts';
import { createApiHandler } from './routes.ts';
import { startServer } from './server.ts';
import { SqliteScoreStorage } from './storage/sqlite.ts';

try {
  const config = readConfig();
  const origin = process.env.APP_ORIGIN ?? (process.env.NODE_ENV === 'production' ? undefined : 'http://127.0.0.1:5173');
  if (!origin || (process.env.NODE_ENV === 'production' && !origin.startsWith('https://'))) {
    throw new Error('Set APP_ORIGIN to the public HTTPS origin for production');
  }
  const registration = rankingRegistration(origin);
  const storage = new SqliteScoreStorage(config.databasePath, comparators);
  const app = await startServer(config, createApiHandler(storage, registration));
  const stop = () => {
    app.close()
      .then(() => storage.close())
      .catch(error => { console.error(error); process.exitCode = 1; });
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  console.log(`Server ready: ${app.url}`);
} catch (error) {
  console.error(error);
  process.exitCode = 1;
}
