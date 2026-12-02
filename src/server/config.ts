/**
 * Read the app server's bind settings
 *
 * @param env - Environment containing HOST and PORT. Defaults to the current process environment
 * @returns The bind address and port, defaulting to 127.0.0.1 and 3000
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
