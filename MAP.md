# Map

Assist: boards with tiled widgets (day timeline, notes), Markdown notes, reminders, Obsidian sync. Frontend `web/` (React, Vite), backend `server/` (Fastify, PGlite locally or PostgreSQL), shared constants `shared/`. Most of the UI lives in `web/main.tsx`, `App`: search for the CSS class named below.

## Startup

- Blank screen while the session is unknown. `web/main.tsx`, `App`, `let screen`
- Center, full screen: dot-mark loader while the workspace loads after sign-in. `web/Loader.tsx`, `Loader`; `web/loader.css`, `.loader`
- Theme is applied before first paint from `localStorage` `assist-theme`. `index.html`; tokens `web/theme.css`

## Sign-in screen `/`

- Background: blue decorative shapes. `web/main.tsx`, `.entry-mark`; `web/style.css`, `.entry`, `.entry-stage`
- Top-right: theme toggle. `web/main.tsx`, `.entry-header`; `web/ThemeToggle.tsx`, `ThemeToggle`; icon `web/ThemeIcon.tsx`, `web/themeIcon.css`
- Center: card with title, email and password fields, the "Увійти" button and the "Створити акаунт" switch. `web/AuthForm.tsx`, `AuthForm`, `.login-form`, `.login-switch`
- Sign-up state: extra name field and the "Від 8 символів" hint. `web/AuthForm.tsx`, `registration`; `shared/passwordPolicy.ts`, `minimumPasswordLength`
- Error under the password field. `web/AuthForm.tsx`, `.form-error`; server texts in `server/index.ts`, `/api/auth/`
- Google sign-in button, shown only when Google OAuth is configured (not seen in the browser). `web/AuthForm.tsx`, `googleEnabled`, `.login-alternative`; messages `shared/googleAuth.ts`

## Main board screen `/`

- Top-left: the current board name. Clicking it opens the board switcher. `web/main.tsx`, `.workspace-controls`, `.board-trigger`, `h1.board-title`
- Top-right, `.workspace-actions` in `web/main.tsx`:
  - theme toggle, `ThemeToggle`;
  - settings gear, `.top-settings`;
  - avatar with initials, `.avatar`.
- Center: widget grid made of tiles. `web/main.tsx`, `.widget-grid`; layout maths `web/tiles.ts`, `layoutTiles`, `placeTile`; drag and throw `web/useWidgetDrag.ts`, `useWidgetDrag`
- Center, timeline tile "Розклад дня": day navigation, "Зараз", "+", all-day row, hour grid with a now-line, "Без дати" backlog. `web/Timeline.tsx`, `Timeline`, `.all-day`, `.time-track`, `.now-line`, `.backlog`; wired in `web/main.tsx`, `timeline()`; lanes and dates `web/model.ts`, `lanesFor`, `dateKey`
- Center, notes tile "Замітки": "Створити замітку", the note list, the "Усі замітки" footer. `web/main.tsx`, `notesPanel()`, `.note-list`, `.note-row`, `.notes-footer`; excerpts `web/notePresentation.ts`, `noteExcerpt`
- Between the tiles: a drag handle to resize them. `web/TileDivider.tsx`, `TileDivider`, `useTileCanvas`; `web/tiles.ts`, `resizeTiles`, `clampTileRatio`
- Top edge of each tile: an invisible strip. Double-clicking it or throwing the tile left collapses the widget. `web/WidgetCollapseStrip.tsx`, `WidgetCollapseStrip`; `web/useWidgetDrag.ts`, `isLeftThrow`
- Left edge: tabs for collapsed widgets. Hover shows a preview, click restores the widget. `web/main.tsx`, `.widget-dock-zone`, `.dock-item`, `.widget-preview`
- Right-click on a widget opens a menu: collapse, swap, stack vertically, remove from board. `web/WidgetContextMenu.tsx`, `WidgetContextMenu`; actions built in `web/main.tsx` near `<WidgetContextMenu`
- Bottom: a grab handle. Hovering it opens the board switcher, with one button per board and "+". `web/main.tsx`, `nav.board-switcher`, `.board-options`, `.board-indicator`, `.board-add`; scroll and swipe `web/boardTransition.ts`, `startBoardScroll`, `animateBoardSwitch`
- Empty grid: the "Додати віджет" button (not seen in the browser). `web/main.tsx`, `.empty-widget-grid`
- Bottom: toast messages (not seen in the browser). `web/main.tsx`, `.toast`
- Narrow width (≤540px): the tiles stack vertically and "Зараз" becomes an icon. `web/style.css`, `@media (max-width: 540px)`; `web/tiles.ts`, `canSplitSideBySide`

### Dialogs and popovers

- New or edit task: a modal with title, date, time type (all day / range / point in time), reminder, done and delete. It opens from "+" in the timeline or by clicking a task. `web/main.tsx`, `TaskForm`, `Modal`, `dialog === 'task'`
- New board: a modal with a name field, opened from "+" in the switcher. `web/main.tsx`, `dialog === 'board'`, `Modal`, `.modal`
- Settings: a popover under the gear or the avatar, with these rows:
  - Obsidian link code, "Отримати код", `.pair-code`;
  - browser notifications, when push is available;
  - widget layout and "Додати віджет";
  - account and "Вийти".
  - Code: `web/main.tsx`, `Popover`, `openSettings`, `dialog === 'settings'`, `.integration`.

### Note panel (inside the notes tile)

- Header: "‹ Замітки" to go back, and the save status. `web/main.tsx`, `notesPanel()`, `.notes-back`, `.note-status`; close animation `web/notePresentation.ts`, `animateNoteClose`
- Body: title field and a live Markdown editor (CodeMirror). `web/NoteSheet.tsx`, `NoteSheet` (lazy-loaded), `.note-title-input`; `web/LiveNoteEditor.tsx`, `LiveNoteEditor`
- Bottom toolbar: bold, italic, list, checklist, Markdown, "+". `web/NoteSheet.tsx`, `.note-toolbar`; `web/LiveNoteEditor.tsx`, `toggleNoteStyle`, `toggleNoteList`
- Actions from "+": rename, insert a timeline, insert a task, preview, delete. `web/NoteSheet.tsx`, `.note-actions`, `.note-inserts`, `.note-delete`
- Preview mode and the conflict or retry message (not seen in the browser). `web/NotePreview.tsx`, `NotePreview`; `web/NoteSheet.tsx`, `.note-conflict`
- Autosave with a short debounce and revision checks. `web/useNoteAutosave.ts`, `useNoteAutosave`

## Frontend code without a screen

- Entry and React root: `index.html` → `web/main.tsx`, `createRoot`
- API client, types and date helpers. `web/model.ts`, `api`, `ApiError`, `Board`, `Task`, `Note`, `Workspace`
- Styles: layout and components `web/style.css`; theme tokens `web/theme.css`
- Service worker for Web Push notifications. `public/sw.js`
- Dev server proxying `/api` and `/auth` to port 3001. `vite.config.ts`

## Server

- Entry, Fastify app, all routes, static `dist/client`. `server/index.ts`
- Session and auth:
  - `GET /api/session`, `POST /api/auth/register|login`, `POST /auth/logout`;
  - cookies through `login`, `current`, `requireUser`.
  - Code: `server/index.ts`.
- Google OAuth: `/auth/google` and the callback. Token exchange is in `server/google.ts`, `authUrl`, `exchange`.
- Passwords (scrypt) and the login rate limit. `server/passwords.ts`, `hashPassword`, `verifyPassword`, `limitPasswordRequest`
- Workspace and CRUD:
  - `GET /api/workspace`;
  - `POST`, `PATCH` and `DELETE /api/boards|tasks|notes`;
  - validation in `valid` and `clean`.
  - Code: `server/index.ts`.
- Preferences and push subscription: `PATCH /api/preferences`, `POST /api/push`. Code: `server/index.ts`.
- Obsidian API:
  - `POST /api/obsidian/pair` and `POST /api/obsidian/claim`;
  - `/api/obsidian/notes` CRUD, authenticated by device token through `device`.
  - Code: `server/index.ts`.
- Database:
  - PGlite in `ASSIST_DATA_DIR` (default `.data/`), or PostgreSQL through `DATABASE_URL`;
  - tables `users`, `sessions`, `records`, `pair_codes`, `devices`;
  - encryption with `seal` and `open`.
  - Code: `server/store.ts`, `init`, `list`, `put`, `comparePut`.
- Per-user write lock. `server/locks.ts`, `lockUser`
- Background job that sends due reminders over Web Push. `server/worker.ts`, `reminders`, `startWorker`
- Tests (Vitest): `server/*.test.ts`, `web/*.test.ts`

## Obsidian plugin

- Two-way sync of one vault folder with a board, the "Синхронізувати замітки" command and a settings tab. `obsidian/main.js`, `sync`, `Settings`; `obsidian/manifest.json`

## Deploy and configuration

- Docker image and Compose with PostgreSQL 16. `Dockerfile`, `compose.yaml`
- Environment variables: `APP_URL`, `APP_SECRET`, `POSTGRES_PASSWORD`, `GOOGLE_*`, `VAPID_*`. `.env.example`
- Scripts: dev, server, build, typecheck, test, build:obsidian. `package.json`
- Demo GIF recorder (`npm run demo`), a separate package: sample data `demo/content.ts`, steps `demo/scenario.ts`, mouse and typing `demo/stage.ts`, server, capture and encoding `demo/record.ts`
- Project plan and an agent skill. `planning/PLAN.md`, `planning/luna-agent/SKILL.md`
