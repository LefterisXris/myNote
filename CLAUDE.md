# MyNotes

A personal, fully local notes and work-management app in the style of OneNote, for one user (a team lead). A small Node server serves a React editor; everything is stored as plain Markdown and JSON files. No cloud, no database, no accounts.

## Data

- User data lives in the data folder: `--data <dir>`, else `MYNOTES_DATA`, else `dataDir` in `mynotes.config.json`, else `./data`. `node tools/mynotes.js info` prints it.
- **Read `docs/data-format.md` before reading or changing any data.** It defines the row syntax, the journal rules and the editing rules (most important: never change or reuse a `^id`, one block per line, no headings inside a journal day).
- The `Me` notebook is the user's own description of himself, his goals and his project. `node tools/mynotes.js context` prints it.
- Pages are Markdown (`.md`) or tables (`.table.json`, used for example for the links list).
- `data/` is real user data and is not in git. For experiments and tests use a temporary folder with `--data`.

## CLI

`node tools/mynotes.js <command>` reads and changes the data safely, with JSON output. It works with or without the server running. Use it instead of parsing files by hand.

- Read: `context` (who the user is: read it first), `info`, `agenda`, `day-report`, `time-report`, `tasks`, `reminders`, `people`, `note`, `tables`, `table`, `search`, `labels`
- Write: `new-day`, `capture`, `add-note`, `reorder`, `set-status`, `set-priority`, `set-due`, `set-followup`, `add-label`, `add-person`, `set-text`, `add-day`, `log-time`, `set-time`, `note-add`, `reminder-add`, `reminder-update`, `reminder-done`, `reminder-remove`, `person-set`, `table-add`, `table-set`, `table-remove`
- `docs/data-format.md` has a "What you can do" table that maps what the user asks for to the command.
- `node tools/mynotes.js help` lists the arguments. `--date YYYY-MM-DD` overrides today.

## Skills

In `.claude/skills/`. Each one talks to the user in Greek and asks before changing anything.

- `morning-coffee`: plan the day (carry-over, follow-ups, meetings, top 3).
- `wrap-up-day`: update progress, log time per task, label tasks, summarize the day, prepare tomorrow.
- `wrap-up-week`: weekly metrics, highlights, new responsibilities, delegation check; writes `Reviews/Weekly/<ISO week>.md`.
- `wrap-up-month`: 1:1s and meetings to organize, reminders, responsibilities, backlog; writes `Reviews/Monthly/<YYYY-MM>.md`.

## Development

```
npm test          # node --test: server, Markdown format, shared helpers, CLI
npm run build     # rebuilds dist/ with Vite
npm run dev       # Vite dev server; the Node server must be running on 4747
npm start         # server plus app window
```

- `dist/` is committed so the app runs with only Node installed. Rebuild it after every change in `web/` and commit the result.
- Target Node 23.5 or newer. Tests must pass there too: `npx -y node@23.5.0 --test`.
- The user's live app uses port 4747. Tests start servers on port 0 and use temp folders.

## Layout and conventions

- `server/`: plain JavaScript (ESM), only built-in Node modules, no dependencies.
- `shared/`: pure helpers used by server, web and CLI (row syntax, dates, reminders, reports). Put logic that more than one side needs here.
- `web/`: React and TipTap, built with Vite.
- `tools/mynotes.js`: the CLI, zero dependencies, reuses `server/` and `shared/`.
- `tests/`: `node:test`, no test dependencies.
- UI strings, code comments and `README.md` are in Greek. `CLAUDE.md`, `docs/` and the skills are in English.
- When the data format or a CLI command changes, update `docs/data-format.md`, the skills that use it and `tests/cli.test.js` together. When a feature the user can see changes, update `README.md` too.
- The UI never uses the browser's `prompt`, `confirm` or `alert`: use `dialog` from `web/src/dialog.jsx`.
- A page is Markdown (`DocEditor.jsx`) or a table (`TableView.jsx`, format in `shared/table.js`). Row syntax lives in `shared/rows.js`, the Markdown conversion in `shared/markdown.js`; the editor behaviour (shortcuts, row widgets, images, multiple cursors) is in `web/src/extensions.js` and `web/src/multicursor.js`.
- Start the app with `start.cmd`: the server runs hidden, stops about half a minute after the window closes, and logs to `mynotes.log`.
