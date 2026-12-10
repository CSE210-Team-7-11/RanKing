import { build, defineConfig, loadEnv } from 'vite';
import { resolve } from 'node:path';

/** Build the frontend and forward API requests to the app server during local preview */
export default defineConfig(({ mode }) => {
  const env = { ...loadEnv(mode, process.cwd(), ''), ...process.env };
  const host = env.HOST || '127.0.0.1';
  const targetHost = host === '0.0.0.0' ? '127.0.0.1' : host === '::' ? '[::1]' : host.includes(':') ? `[${host}]` : host;
  return {
    root: 'web',
    plugins: [{
      name: 'sandboxed-games',
      // The sandbox has an opaque origin. Bundle the puzzle in its document
      // so the dev server can keep its cross-origin restrictions.
      async transformIndexHtml(html, context) {
        const game = context.path === '/sudoku.html' ? 'sudoku' : context.path === '/puzzles.html' ? 'puzzles' : undefined;
        if (!game) return html;
        const result = await build({
          configFile: false,
          logLevel: 'silent',
          build: {
            write: false,
            lib: { entry: resolve('web', game + '.ts'), formats: ['iife'], name: 'Game' },
          },
        });
        const bundle = Array.isArray(result) ? result[0] : result;
        if (!bundle || !('output' in bundle)) throw new Error('Missing sandboxed game bundle');
        const code = bundle.output[0].code;
        return html.replace(/<script[^>]+src="\/@vite\/client"><\/script>/, '')
          .replaceAll('rel="stylesheet" crossorigin', 'rel="stylesheet"')
          .replace('<!-- ' + game + '-entry -->', () => `<script>${code}</script>`);
      },
    }],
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
          signup: resolve(process.cwd(), 'web/signup.html'),
          game: resolve(process.cwd(), 'web/game.html'),
          sudoku: resolve(process.cwd(), 'web/sudoku.html'),
          puzzles: resolve(process.cwd(), 'web/puzzles.html'),
          library: resolve(process.cwd(), 'web/library.html'),
          store: resolve(process.cwd(), 'web/store.html'),
          leaderboard: resolve(process.cwd(), 'web/leaderboard.html'),
          profile: resolve(process.cwd(), 'web/profile.html'),
        },
      },
    },
  };
});
