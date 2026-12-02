/**
 * Read the app server's bind settings and database path
 *
 * @param env - Environment containing HOST, PORT, and DATABASE_PATH. Defaults to the current process environment
 * @returns Server settings with defaults of 127.0.0.1:3000 and .local/ranking.sqlite
 * @throws If PORT does not resolve to an integer from 1 to 65535
 */
export function readConfig(env: NodeJS.ProcessEnv = process.env) {
  const port = Number(env.PORT ?? 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT must be an integer between 1 and 65535');
  }
  return {
    host: env.HOST || '127.0.0.1',
    port,
    databasePath: env.DATABASE_PATH || '.local/ranking.sqlite',
  };
}
