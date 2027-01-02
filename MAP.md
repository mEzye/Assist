# Map

Assist: boards with tiled widgets (day timeline, notes, pictures and custom ones), Markdown notes, reminders, Obsidian sync. Frontend `web/` (React, Vite), backend `server/` (Fastify, PGlite locally or PostgreSQL), shared code `shared/`. Most of the UI is wired in `web/main.tsx`, `App`: search for the CSS class named below. The goal of the project: `planning/IDEA.md`.

## Startup

- Blank screen while the session is unknown. `web/main.tsx`, `App`, `let screen`
- Center, full screen: dot-mark loader while the workspace loads after sign-in. `web/Loader.tsx`, `Loader`; its dots are drawn in their own thread by `web/loader.worker.ts`, times `web/loaderTimes.ts`; `web/loader.css`, `.loader`
- Theme is applied before first paint from `localStorage` `assist-theme`. `index.html`; tokens `web/theme.css`

## Sign-in screen `/`

- Background: blue decorative shapes. `web/main.tsx`, `.entry-mark`; `web/style.css`, `.entry`, `.entry-stage`
- Top-right: theme toggle. `web/main.tsx`, `.entry-header`; `web/ThemeToggle.tsx`, `ThemeToggle`; icon `web/ThemeIcon.tsx`, `web/themeIcon.css`
- Center: card with title, email and password fields, the "Увійти" button and the "Створити акаунт" switch. `web/AuthForm.tsx`, `AuthForm`, `.login-form`, `.login-switch`
- Sign-up state: extra name field and the "Від 8 символів" hint. `web/AuthForm.tsx`, `registration`; `shared/passwordPolicy.ts`, `minimumPasswordLength`
- Error under the password field. `web/AuthForm.tsx`, `.form-error`; server texts in `server/index.ts`, `/api/auth/`
- Google sign-in button, shown only when Google OAuth is configured (not seen in the browser). `web/AuthForm.tsx`, `googleEnabled`, `.login-alternative`; messages `shared/googleAuth.ts`

## Main board screen `/`

- Home, the first board, shows tasks and notes of all boards. `shared/homeBoard.ts`, `HOME_BOARD`; created and ordered in `server/boards.ts`, `boardsOf`
- Top-left: the current board name. Clicking it opens the board switcher; a double click on it, on the empty strip beside it or on the empty switcher panel goes to Home. `web/main.tsx`, `.workspace-controls`, `.board-trigger`, `h1.board-title`; `web/useHomeDoubleClick.ts`, `clickName`, `onTopStrip`
- Top-right, `.workspace-actions` in `web/main.tsx`:
  - search button, opens the command palette, `openPalette`;
  - language switch, `web/LangToggle.tsx`; strings in `web/i18n.ts` and `web/strings/`;
  - theme toggle, `ThemeToggle`;
  - settings gear, `.top-settings`;
  - avatar with initials, `.avatar`.
- Center: widget grid made of tiles, any number of widgets. `web/main.tsx`, `.widget-grid`, `widgetBlock`; which widgets a board has and what can be done with them `web/widgets/useBoardWidgets.ts`; saving a layout `web/widgets/useBoardLayout.ts`; layout maths `web/tiles.ts`, `readTiles`, `layoutTiles`, `placeTile`; drag and throw `web/useWidgetDrag.ts`, `useWidgetDrag`
- The container of every widget: head, body, collapse strip, a message when the inside breaks. `web/widgets/WidgetFrame.tsx`; `web/widgets/ErrorBoundary.tsx`; `web/widgets/widgets.css`. Icon, name, smallest size and own component of a kind of widget: `web/widgets/registry.tsx`, `standard`
- Center, a placed widget ("Pictures" or a custom one): cards or rows drawn from its template. `web/widgets/TemplateWidget.tsx`; card `ItemCard.tsx`, rows `ItemList.tsx`, the large view `ItemView.tsx`, values `FieldValues.tsx`, `fields.ts`; entries `useItems.ts`; adding pictures `useUploads.ts`, `images.ts`; dragging entries `useReorder.ts`; look `items.css`, all in `web/widgets/`; strings `web/strings/widgetItems.ts`
- Center, timeline tile "Розклад дня": day navigation, "Зараз", "+", all-day row, hour grid with a now-line, "Без дати" backlog. `web/Timeline.tsx`, `Timeline`, `.all-day`, `.time-track`, `.now-line`, `.backlog`; wired in `web/main.tsx`, `timeline()`; lanes and dates `web/model.ts`, `lanesFor`, `dateKey`
- Over "No date", on today only: the folding "Not done" list of past days' open tasks, newest first, each with a check and "To today"; drag one onto the scale for a time. `shared/overdue.ts`, `isOverdue`; `web/Timeline.tsx`, `overdue`, `toggleOverdue` (`assist-overdue`); `web/overdue.css`; selection in `web/selection.ts`, `shownTasks`
- Tasks tied to an event ("before" / "after"): the "Before events" list above "Not done", the event's name on chips and cards, a mark with the number of open ones on the event's card, a quiet outline when the event is selected. `shared/ties.ts`, `openBefore`; `web/Timeline.tsx`, `ahead`, `kin`, `beforeMark`, `chip`; `.bottom-lists` in `web/overdue.css`; `web/tieView.tsx`; `web/ties.css`; `web/selection.ts`, `isAheadBefore`
- On the timeline: tasks of different boards that overlap lie as a folded stack of ordinary cards with a count mark; a click unfolds it into lanes, a click past it or Escape folds it. A new overlap shows a toast with "Show". `shared/overlaps.ts`, `overlapsOn`, `overlapStacks`, `newOverlaps`; `web/Timeline.tsx`, `opened`; `web/model.ts`, `lanesFor`; `web/main.tsx`, `announceOverlaps`, `showOverlap`; `web/overlaps.css`, `.stacked`
- Selection: a click selects a task and outlines its linked notes, a double click opens it (a tap on touch); Ctrl and Shift select several tasks or notes; Delete, Enter, Escape. `web/selection.ts`, `nextPick`, `shownTasks`, `linkedNotes`; `web/Timeline.tsx`, `clickTask`, `openFirst`; `web/useSelection.ts`, `pick`; `web/main.tsx`, `pickedTasks`, `pickedNotes`; `web/selection.css`
- Top right corner of a timeline card: a paperclip, opens or creates the note of the event; also the note button of the task card. `web/EventClip.tsx`; `web/eventNote.css`; `web/main.tsx`, `openEventNote`; date headings of a repeating event `web/eventNote.ts`, `withDateHeading`; link `Task.eventNoteId`
- Over the head of a widget with a selection: a bar with the count, "Move to…", delete and clear. `web/SelectionBar.tsx`; `web/main.tsx`, `selectionBar`, `movePicked`; `web/selection.css`
- Center, notes tile "Замітки": "Створити замітку", the note list, the "Усі замітки" footer. `web/widgets/NotesPanel.tsx`, `.note-list`, `.note-row`, `.notes-footer`; wired in `web/main.tsx`, `notesPanel()`; excerpts `web/notePresentation.ts`, `noteExcerpt`
- A narrow board (phone) is one column that scrolls as a page: order, folding, "Show all". `web/boardColumn.tsx`, `ColumnContext`, `useFirstRows`; `web/boardColumn.css`; `web/tiles.ts`, `columnOrder`
- Between the tiles: a drag handle to resize them. `web/TileDivider.tsx`, `TileDivider`, `useTileCanvas`; `web/tiles.ts`, `resizeTiles`, `clampTileRatio`
- Top edge of each tile: an invisible strip. Double-clicking it or throwing the tile left collapses the widget. `web/WidgetCollapseStrip.tsx`, `WidgetCollapseStrip`; `web/useWidgetDrag.ts`, `isLeftThrow`
- Left edge: tabs for collapsed widgets. Hover shows a preview, click restores the widget. `web/widgets/WidgetDock.tsx`, `.widget-dock-zone`, `.dock-item`, `.widget-preview`
- Right-click on a task (chip, card, its clip) or a note row opens its own menu: open, done, to today, to tomorrow, note, delete; on a part of a selection, for all of it. `web/main.tsx`, `itemsAt`, `taskActions`, `noteActions`; `data-item` in `web/Timeline.tsx`
- Right-click on the rest of a widget opens a menu: collapse, swap with its neighbour, change direction, add a widget (a second menu beside the first, which stays; `MenuAction.sub`), rename, remove. `web/WidgetContextMenu.tsx`, `WidgetContextMenu`; actions in `web/main.tsx`, `widgetActions`
- Bottom: a grab handle. Hovering it opens the board switcher, with one button per board and "+". `web/main.tsx`, `nav.board-switcher`, `.board-options`, `.board-indicator`, `.board-add`; scroll and swipe `web/boardTransition.ts`, `startBoardScroll`, `animateBoardSwitch`; ready pictures of the boards `web/boardPictures.ts`
- Right click on a board's name (in the switcher or at the top) or the palette row "Name and colour of the board": a small panel above the capsule or under the name. The colour is saved at once, the name when the panel goes away, Escape drops it. Home has none. `web/widgets/BoardForms.tsx`, `EditBoardForm`, `boardColors`; `web/main.tsx`, `editBoard`, `boardMenu`; `web/Popover.tsx`, `compact`
- Above the switcher a strip of small boards flows out from under the capsule on hover (a canvas of dots, each with its piece of the board) and follows the pointer or the wheel. `web/BoardPreview.tsx`, `BoardPreviews`; engine `web/boardStrip.ts` in a worker (`web/boardStrip.worker.ts`), called through `web/boardStripLink.ts`; `web/boardPreview.css`. The cards are real pictures: a still copy of the board is written into an SVG image and drawn small, `web/boardMiniature.ts`, `writeMiniature`, `drawMiniature`. A board that changes while another one is open is drawn unseen behind it for a new picture, `web/boardPictures.ts`, `showBehind`; `web/main.tsx`, `boardBehind`, `data-behind`
- Daily board: weather, today, notes of the day, all boards together. `web/widgets/daily/`; tasks and actions reach them through `DailyContext` from `web/main.tsx`; the ready layout comes when a new board is given exactly these widgets, `web/widgets/BoardForms.tsx`; weather from Open-Meteo `server/weather.ts`, place `shared/place.ts`
- Ideas: a widget of text cards; `I` or the "Idea" row of the palette throws one in from any board. `web/main.tsx`, `createIdea`; `web/widgets/useItems.ts`, `addFirst`; `web/widgets/ItemCard.tsx`, `ThoughtCard`; `web/strings/ideas.ts`
- Empty grid: the "Add widget" button. `web/main.tsx`, `.empty-widget-grid`
- Bottom: toast messages (not seen in the browser). `web/main.tsx`, `.toast`
- Narrow width (≤540px): the tiles stack vertically and "Зараз" becomes an icon. `web/style.css`, `@media (max-width: 540px)`; `web/tiles.ts`, `canSplitSideBySide`

### Dialogs and popovers

- New or edit task: the task's own card on the scale with a strip of buttons under it (time, reminder, repeat, tie to an event, board, note, delete), each unfolding its list. It opens from "+", a click on an empty spot of the timeline, `N`, or by double-clicking a task. The edges that change the time are also on a task selected by one click: `web/TaskGrips.tsx`. `web/TaskEditor.tsx`; `web/taskEditor.css`; the draft's place on the scale `web/Timeline.tsx`; saving in `web/taskRequests.ts`
- In the strip, the reminder: off, at the start or ahead of it. `web/TaskEditor.tsx`; `shared/reminders.ts`, `reminderLeads`, `defaultLead`
- In the strip, "Before" / "After" an event; the date follows it until an own date is set. `web/TaskEditor.tsx`; `shared/ties.ts`, `tieEvents`, `placeBy`
- Delete question, a small panel where it was asked, with "This one" / "All" for repeating tasks. `web/ConfirmDelete.tsx`; `web/main.tsx`, `askDeleteTasks`, `askDeleteNotes`
- Command palette (`Ctrl+K`, `/`): search, quick add, list of shortcuts. `web/CommandPalette.tsx`; `web/paletteSearch.ts`, `search`; `shared/quickAdd.ts`, `parseQuickAdd` (`@before Event` ties); clickable hints of what the text understands `hints`, `.palette-hints`, `.palette-more`; `web/palette.css`; keys in `web/useShortcuts.ts`
- New board: a panel above the capsule with a name, a colour and tiles of what is on the board. `web/widgets/BoardForms.tsx`, `NewBoardForm`. A widget is renamed in its own heading: `web/widgets/WidgetFrame.tsx`, `RenameContext`
- "Add widget": a small menu with hidden timeline or notes, standard widgets, the user's templates; behind `{}` a new template from JSON. `web/widgets/AddWidget.tsx`; `web/main.tsx`, `openAddWidget`; opened from the widget menu, the settings and an empty board
- Settings: a popover under the gear or the avatar, with these rows:
  - Obsidian link code, "Отримати код", `.pair-code`;
  - browser notifications switch, when push is available, `.switch`, `web/usePush.ts`;
  - "Motion blur" switch, `web/motionBlur.ts` (`motionBlurOn`, `data-motion-blur="off"` on `<html>`): turns off `--motion-blur` in `web/style.css`, the blur along the way of dragged and moved things (`web/motionTrail.ts`, `trail`) and the blur of the board previews;
  - "Background": a button that opens the list of pictures with the "Glint on the edges" switch (off by default), `web/BackgroundPicker.tsx`, `web/backgroundPicker.css`; names `web/strings/backgrounds.ts`; drawn pictures `web/scenes.ts`; photos for day and night `web/backdrops/` (authors in `SOURCES.md`); `web/background.ts` (`backdrop`, `glint`, `data-backdrop` and `data-glint` on `<html>`): draws the picture once for each theme and sets `--backdrop`, `--backdrop-soft`, `--backdrop-glint`; `.widget-grid > .panel` in `web/style.css` lays the soft copy under the veil (`--veil` in `web/theme.css`). An own photo is kept in IndexedDB. Settings on `<html>` in general: `web/rootSetting.ts`
  - widget layout and "Додати віджет";
  - account with the email blurred until a click (`web/PrivateText.tsx`) and "Вийти".
  - Code: `web/SettingsContent.tsx`, `.integration`; `web/Popover.tsx`; `web/main.tsx`, `openSettings`.

### Note panel (inside the notes tile)

- Header: "‹ Замітки" to go back, and the save status. `web/widgets/NotesPanel.tsx`, `.notes-back`, `.note-status`; close animation `web/notePresentation.ts`, `animateNoteClose`
- Body: title field and a live Markdown editor (CodeMirror). `web/NoteSheet.tsx`, `NoteSheet` (lazy-loaded), `.note-title-input`; `web/LiveNoteEditor.tsx`, `LiveNoteEditor`
- Checkbox lines are tasks: a date chip, hidden `^t-` ids. `web/noteEditorTasks.ts`; `@` opens name and date fields in place of the line, `web/NoteFields.tsx`, `noteFields`, `.note-fields`; `web/AssistBlock.tsx` for inserted tasks and timelines; `web/noteTasks.css`
- Ties in a note: "Before an event…" / "After an event…" in the date field, or typed `before …` / `до …`; the chip names the event. `web/NoteFields.tsx`, `eventWords`; `web/noteEditorTasks.ts`, `DateChip`; server `server/ties.ts`, `server/noteTasks.ts`
- Bottom toolbar: bold, italic, list, checklist, date and time (the `@` fields, `web/NoteFields.tsx`, `attachDate`), Markdown, "+". `web/NoteSheet.tsx`, `.note-toolbar`; `web/LiveNoteEditor.tsx`, `toggleNoteStyle`, `toggleNoteList`
- Actions from "+": rename, insert a timeline, insert a task, preview, delete. `web/NoteSheet.tsx`, `.note-actions`, `.note-inserts`, `.note-delete`
- Preview mode and the conflict or retry message (not seen in the browser). `web/NotePreview.tsx`, `NotePreview`; `web/NoteSheet.tsx`, `.note-conflict`
- Autosave with a short debounce and revision checks. `web/useNoteAutosave.ts`, `useNoteAutosave`

## Frontend code without a screen

- Entry and React root: `index.html` → `web/main.tsx`, `createRoot`
- API client, types and date helpers. `web/model.ts`, `api`, `ApiError`, `Board`, `Task`, `Note`, `Workspace`
- Styles: layout and components `web/style.css`; theme tokens `web/theme.css`
- Service worker for Web Push notifications. `public/sw.js`
- Buttons: one layer of "ice" drawn on a canvas under a group of neighbours, parting around the pointed and the chosen one. `web/ice/ice.ts` (`ice`, a ref for an element with `data-ice="group|pick|menu|one|switch"`, children `.ice-cell`), `web/ice/Button.tsx`, `web/ice/ice.css`; round or square is a setting Groups with `data-solid` or `data-glass` are see-through: a `.frost` pane with a blur under every piece. What such a group stands in may only move: opacity, a filter, a clip or a `view-transition-name` on it would stop the blur, so the group fades by its parts (`part-in` in `web/ice/ice.css`).
- Dev server proxying `/api` and `/auth` to port 3001. `vite.config.ts`

- Titles and excerpts without Markdown marks, for everything that cannot show formatting. `shared/plainText.ts`, `withoutMarks`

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
- Repeating tasks: `shared/recurrence.ts`, `expandTasks`; `server/repeat.ts`, `patchOccurrence`, `settleSeries`
- Note lines and tasks in step: `shared/noteTasks.ts`, `parseNoteLines`; `server/noteTasks.ts`, `planSync`, `syncTask`
- Preferences and push subscription: `PATCH /api/preferences`, `POST` and `DELETE /api/push`. Code: `server/index.ts`; `server/push.ts`, `subscribe`, `unsubscribe`.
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
- Background job that sends due reminders over Web Push. `server/worker.ts`, `reminders`, `dueReminders` (`Task.remindBefore`), `reminderBody`, `startWorker`; an edit never makes a past reminder due: `silencePast`
- Widgets: template, placed widget and entry, their checks and the standard templates `shared/widgets.ts`; routes `/api/templates`, `/api/widgets`, `/api/widgets/:id/items` in `server/widgets.ts`. Records of kind `templates`, `widgets` and `items:<widget id>`
- Pictures: `POST /api/media`, `GET /api/media/:id`, files in `ASSIST_MEDIA_DIR` (default `media` in the data folder). `server/media.ts`, `MediaStore`, `diskStore`
- Web Push keys, made once and kept with the data. `server/pushKeys.ts`
- Daily copy beside the data folder and the way back (`npm run restore`). `server/backup.ts`, `server/restore.ts`; start with Windows (`npm run autostart`) `scripts/autostart.mjs`
- Tests (Vitest): `server/*.test.ts`, `web/*.test.ts`, `web/widgets/*.test.ts`, `shared/*.test.ts`

## Obsidian plugin

- Two-way sync of one vault folder with a board, the "Синхронізувати замітки" command and a settings tab. `obsidian/main.js`, `sync`, `Settings`; `obsidian/manifest.json`

## Deploy and configuration

- Docker image and Compose with PostgreSQL 16. `Dockerfile`, `compose.yaml`
- Environment variables: `APP_URL`, `APP_SECRET`, `ASSIST_MEDIA_DIR`, `POSTGRES_PASSWORD`, `GOOGLE_*`, `VAPID_*`. `.env.example`
- Scripts: dev, server, build, typecheck, test, build:obsidian. `package.json`
- Demo GIF recorder (`npm run demo`), a separate package: sample data `demo/content.ts`, steps (sign-in, quick add, overlap stack, `@` in a note, repeating task, boards, theme) `demo/scenario.ts`, mouse and typing `demo/stage.ts`, server, capture and encoding `demo/record.ts`
- The goal in the user's words `planning/IDEA.md`, the plan and an agent skill `planning/PLAN.md`, `planning/luna-agent/SKILL.md`
- How to make a widget, with example templates. `examples/widgets/README.md`
- A filled board to look at (`npm run example`). `examples/widgets/example.ts`
