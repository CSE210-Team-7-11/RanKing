import { defineConfig, loadEnv } from 'vite';
import { resolve } from 'node:path';

/** Build the frontend and forward API requests to the app server during local preview */
export default defineConfig(({ mode }) => {
  const env = { ...loadEnv(mode, process.cwd(), ''), ...process.env };
  const host = env.HOST || '127.0.0.1';
  const targetHost = host === '0.0.0.0' ? '127.0.0.1' : host === '::' ? '[::1]' : host.includes(':') ? `[${host}]` : host;
  return {
    root: 'web',
    server: {
      host: '127.0.0.1',
      port: 5173,
      strictPort: true,
      proxy: { '/api': `http://${targetHost}:${env.PORT || 3000}` },
    },
    build: {
      outDir: '../dist/web',
      emptyOutDir: true,
      rollupOptions: {
        input: {
          index: resolve(process.cwd(), 'web/index.html'),
          library: resolve(process.cwd(), 'web/library.html'),
          store: resolve(process.cwd(), 'web/store.html'),
          leaderboard: resolve(process.cwd(), 'web/leaderboard.html'),
          profile: resolve(process.cwd(), 'web/profile.html'),
        },
      },
    },
  };
});
