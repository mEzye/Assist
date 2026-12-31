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

On Windows, `npm run autostart` starts the server together with the computer, without a window. `npm run autostart -- off` undoes it.

Once a day the server puts a copy of everything, pictures too, into `.data-backup/<date>` and keeps the last 14. `ASSIST_BACKUP_DIR` names another folder, such as one on another disk; `off` turns the copies off. A copy holds the key to the data, so keep it private. To go back to one, stop the server, rename `.data` and run `npm run restore -- .data-backup/<date>`.

For frontend development, run the API with `PORT=3001` and `APP_URL=http://localhost:3000`, and start Vite with `npm run dev` in a separate terminal.

To see widgets on a filled board, run `npm run example`. How to make your own: [`examples/widgets`](examples/widgets/README.md).

## Self-hosting

1. Copy `.env.example` to `.env` and set the HTTPS URL, a random `APP_SECRET` and the PostgreSQL password. Keep server data on an encrypted disk and back it up.
2. For browser reminders on a hosted server, generate Web Push keys with `npx web-push generate-vapid-keys` and fill in the `VAPID_*` variables.
3. Run `docker compose up -d --build` and put an HTTPS reverse proxy in front of port 3000. Run a single instance of the app: background jobs start together with it.

Uploaded pictures are files, not database rows: Compose keeps them in the `assist-media` volume (elsewhere the `ASSIST_MEDIA_DIR` folder, by default `media` in the data folder). Include it in your backup together with the database.

## Obsidian

Run `npm run build:obsidian`, copy the files from `dist/obsidian` into `.obsidian/plugins/assist-sync` in your vault and enable the plugin. In Assist settings, create a link code for the board you want to sync. In the plugin, enter the Assist HTTPS URL, the code and the path to the notes folder in the vault. Back up that folder before the first sync.

## Checks

```sh
npm run typecheck
npm run build
npm run build:obsidian
node --check obsidian/main.js
```
