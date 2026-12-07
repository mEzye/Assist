# Assist: project plan

Assist is a personal web workspace that shows the day plan, ideas, events, study materials, files and tools in one place. The first version focuses on organizing the day and on Markdown notes. The web UI talks to an always-on backend that handles sync and reminders.

## Boards and widgets

- Boards are separate workspaces for different purposes. Notes belong to boards, and there is a combined view of all notes.
- Widgets snap to a responsive grid. Double-clicking a widget title collapses it to the left edge, where fixed strips with titles appear. Hovering shows a preview, clicking restores the widget. The list is scrollable.
- The board switcher appears near the bottom edge. Clicking selects a board, scrolling switches boards immediately. Phones and keyboards need access without hover.
- A clean interface with Apple-style rounded corners and no pill-shaped elements. Actions get a system of keyboard shortcuts, leaving common combinations unassigned.
- The grid and animations must stay smooth on different screens and respect the system reduced-motion setting. CSS Grid is the basis for the first version; Yoga can be considered if needed.

## Day planning

- All-day tasks are shown at the top. Undated tasks are available in a separate list.
- Time ranges are shown as bars. Overlapping tasks are placed in separate lanes automatically. Times can be changed by dragging or editing.
- A point-in-time task or reminder is shown as a blue line with a dot. When done, it turns green and the dot gets a check mark.
- The timeline smoothly follows the current time and keeps it near the middle of the widget. Manual scrolling, dragging or editing pauses auto-follow while the current-time marker keeps updating. The "Now" button or a reload resumes it.
- Times and dates are shown in the user's time zone. Day boundaries and daylight saving transitions need separate testing.

## Markdown and Obsidian

- A note opens in a panel on the left. The source of truth is a Markdown file that can be edited normally.
- System embeds, such as `assist` blocks, let one file hold several interactive widgets. A task link opens the task on its day in the timeline. Later it may open a calendar or a team board.
- In the first version the Obsidian plugin is installed manually. It syncs one selected vault folder with its subfolders. It is connected with a one-time code tied to a board.
- Sync is two-way for create, edit, rename and delete. A stable ID is stored in the frontmatter. New files go to the default board. After a reconnect, changes catch up, and on conflict both versions are kept.

## Accounts and reminders

- In the first version, Google is the main sign-in and account recovery method. Each user has an isolated space. Deployment requires HTTPS and encrypted storage, and integration tokens are stored encrypted.
- Tasks are stored only in Assist. The Google Tasks integration was dropped: its API passes dates without a time of day and doesn't expose recurrence, so exact times on the timeline can't be synced.
- Assist sends Web Push once the browser grants permission, including when the tab is closed. The backend reschedules or cancels reminders after changes and retries delivery after temporary errors.

## Implementation and testing

1. Build the web UI with React and TypeScript and the backend with Node.js, Fastify and PostgreSQL. Provide background processing of reminders inside the always-running app.
2. Implement boards, the widget grid, the timeline and Markdown notes. Expose base interfaces and a registry for adding new widgets.
3. Add Google OAuth, Web Push and Obsidian sync. Deployment requires a permanent host, Docker Compose, HTTPS, Google OAuth and VAPID.
4. Test flows on phone and desktop, keyboard and touch, overlapping ranges, dates and time zones, user isolation and data persistence across restarts. On live integrations, test Web Push with the tab closed and Obsidian recovery after offline edits, renames and conflicts.

## Future work

- A manual widget builder with several complexity levels, custom appearance and interaction between widgets.
- A wider calendar, ideas, events, study, files and other tools. Free placement of timeline bars as a possible direction.
- Team boards, team planning, organization accounts and permissions.
- Other sign-in methods, an extra key or second factor, and recovery flows.
- LLM integration through a CLI or a token.

## Development conventions

Use Terra with medium reasoning effort for most coding work, and raise it if quality keeps falling short. Styling is done by the main agent, or the main agent gives Terra exact design requirements. The [Luna Skill](./luna-agent/SKILL.md) is kept next to this plan.
