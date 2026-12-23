# Assist

Boards for everyday tasks, a day timeline and Markdown notes. The web app and background jobs run on a single server.

![Boards, timeline and notes in Assist](assets/demo.gif)

## Running locally

Requires Node.js 22 or newer.

```sh
npm ci
npm run build
npm run server
```

Open `http://localhost:3000` and create an account with an email and password. The email is used as the login. The browser keeps the session for 30 days and can save the password in its password manager. Accounts, boards and sessions of the local server are stored in `.data/`. Set `ASSIST_DATA_DIR` to use a different folder.

For Google sign-in, register the redirect URI `http://localhost:3000/auth/google/callback`, put the OAuth client ID and secret in `.env`, set `APP_URL=http://localhost:3000` in the same file and start the server with `node --env-file=.env --import tsx server/index.ts`.

For frontend development, run the API with `PORT=3001` and `APP_URL=http://localhost:3000`, and start Vite with `npm run dev` in a separate terminal.

## Self-hosting

1. Copy `.env.example` to `.env` and set the HTTPS URL, a random `APP_SECRET` and the PostgreSQL password. Keep server data on an encrypted disk and back it up.
2. For Google sign-in, create a web application OAuth client in Google Cloud and register a redirect to `/auth/google/callback` on your domain.
3. For browser reminders, generate Web Push keys with `npx web-push generate-vapid-keys` and fill in the `VAPID_*` variables.
4. Run `docker compose up -d --build` and put an HTTPS reverse proxy in front of port 3000. Run a single instance of the app: background jobs start together with it.

## Obsidian

Run `npm run build:obsidian`, copy the files from `dist/obsidian` into `.obsidian/plugins/assist-sync` in your vault and enable the plugin. In Assist settings, create a link code for the board you want to sync. In the plugin, enter the Assist HTTPS URL, the code and the path to the notes folder in the vault. Back up that folder before the first sync.

## Demo GIF

`npm run demo` records `assets/demo.gif` again. It needs Chrome or Edge, runs on a temporary database and leaves `.data/` alone. The sample data and typed text are in `demo/content.ts`, the recorded steps and their pauses in `demo/scenario.ts`, the playback speed, frame size and rate in `demo/record.ts`.

## Checks

```sh
npm run typecheck
npm run build
npm run build:obsidian
node --check obsidian/main.js
```
