import { access } from 'node:fs/promises';
import { spawn, type ChildProcess } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { createServer } from 'vite';

const root = fileURLToPath(new URL('../../', import.meta.url));

/**
 * Resolve the server entry file from the repo root
 * SERVER_ENTRY defaults to src/server/index.ts
 *
 * @returns The absolute path to the entry file
 * @throws If the entry file is missing or inaccessible
 */
export async function serverEntry(): Promise<string> {
  const entry = resolve(root, process.env.SERVER_ENTRY || 'src/server/index.ts');
  try { await access(entry); } catch (cause) {
    throw new Error(`Server entry not found: ${entry}. Add the application server or set SERVER_ENTRY to its source path.`, { cause });
  }
  return entry;
}

/**
 * Stop a child process and wait for it to close
 * Force termination after five seconds if the child is still running
 *
 * @param child The process to stop
 * @returns A promise that resolves when the child closes, or immediately if it has already exited
 */
export async function stopChild(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) return;
  await new Promise<void>(resolve => {
    const timeout = setTimeout(() => child.kill('SIGKILL'), 5_000);
    child.once('close', () => { clearTimeout(timeout); resolve(); });
    child.kill('SIGTERM');
  });
}

/**
 * Start the frontend preview and server with automatic reload
 *
 * @param entry Path to the server entry file
 * @param onExit Called if the server watcher fails to start or exits before shutdown
 * @returns The preview URL and a close() function that stops the preview and server watcher
 * @throws If the frontend preview cannot start
 */
export async function startApplication(entry: string, onExit: (error: Error) => void) {
  const frontend = await createServer({ configFile: resolve(root, 'vite.config.ts'), root: resolve(root, 'web') });
  try { await frontend.listen(); } catch (error) { await frontend.close(); throw error; }
  const child = spawn(process.execPath, ['--watch', '--env-file-if-exists=.env', entry], {
    cwd: root,
    stdio: 'inherit',
    env: { ...process.env, AT_DEV_CONFIG: resolve(root, '.local/at.json') },
  });
  let stopping = false;
  child.once('error', onExit);
  child.once('exit', (code, signal) => {
    if (!stopping) onExit(new Error(`Server watcher exited (${signal || code})`));
  });
  return {
    url: frontend.resolvedUrls?.local[0],
    async close() {
      stopping = true;
      try { await stopChild(child); } finally { await frontend.close(); }
    },
  };
}

/**
 * Check that the frontend entry file, web/index.html, exists and is accessible
 *
 * @throws If web/index.html is missing or inaccessible
 */
export async function checkFrontend(): Promise<void> {
  try { await access(resolve(root, 'web/index.html')); } catch (cause) {
    throw new Error('Frontend entry web/index.html does not exist yet. Use dev:services to start the local AT network independently.', { cause });
  }
}
