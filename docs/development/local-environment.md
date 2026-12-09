# Local development

After [installing dependencies](../../README.md#local-development), start the app from the repository root:

```sh
npm run dev:local
```

This starts the frontend preview, application server, and local account services. Open <http://127.0.0.1:5173/> and leave the terminal running while you work. The preview updates when frontend files change, and server changes restart the server automatically. Press Ctrl+C to stop everything.

When working on a signed-in screen, use your AT account in the preview. Keep using the same browser so the frontend can restore your session when the page reloads.

To check OAuth on its own, run `node scripts/dev/run.ts --test` and open the OAuth check URL printed in the terminal. Choose a local account, enter the printed password, and approve access. Reload the page in the same browser. The response to `POST /check` in the Network tab should contain the same account DID.

## Running services separately

To work on one part of the app, you can run the services in separate terminals. Stop `dev:local` first to free the ports.

`npm run dev` starts the frontend preview at <http://127.0.0.1:5173/>. It forwards `/api` requests to the application server, allowing frontend code to use relative URLs.

`npm run dev:server` creates the local database if needed and starts the application server at <http://127.0.0.1:3000/>. Source changes restart the server.

`npm run dev:services` starts the local account services. Wait for `Local AT services ready` before using them.

Leave each terminal running while you work and press Ctrl+C to stop its service. If startup reports that a port is in use, check for another terminal already running that service and stop it before retrying.

## Local database

Run `npm run db:seed` to populate the local database with games and players for testing. Rerunning it adds missing records and preserves existing data.

The app database is stored in `.local/ranking.sqlite` and keeps its data across restarts. To clear it, stop the server, run `npm run db:reset`, then start the server again. You can create the database separately with `npm run db:setup`.

## Server configuration

Put local settings in `.env` at the repository root. Set `PORT` to change the server port or `DATABASE_PATH` to change the database location. File paths are relative to the repository root.

The frontend preview reads the server port when it starts. Restart the preview after changing `PORT` so API requests reach the new address.

For `dev:local`, set `SERVER_ENTRY` to use a server entry file other than `src/server/index.ts`.
