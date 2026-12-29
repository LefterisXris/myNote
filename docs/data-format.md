# MyNotes data format

Read this before you read or change anything in the MyNotes data folder. The data is the user's real work journal: small mistakes (a changed id, a heading in the wrong place) silently break the link between tasks, time and notes.

## Where the data is

The data folder is resolved in this order: `--data <dir>` on the command line, the `MYNOTES_DATA` environment variable, `dataDir` in `mynotes.config.json` at the app root, then `./data`. `node tools/mynotes.js info` prints the folder in use.

```
<data>/
  notebooks/<notebook>/<tab>/<page>.md      pages, always exactly three levels
  notebooks/Journal/<year>/<YYYY-MM>.md     the journal, one page per month
  notebooks/Templates/<tab>/<name>.md       page templates, not real content
  notebooks/Me/Context/*.md                 who the user is, goals, project, way of working
  notebooks/<nb>/<tab>/<name>.table.json    a table page (for example the links list)
  notebooks/_order.json                     manual order of the notebooks (set by dragging in the app)
  notebooks/<notebook>/_order.json          manual order of the tabs of that notebook
  notes/<id>.md                             long notes attached to one row
  people/<handle>.md                        contacts
  assets/                                   pasted images
  timelog.jsonl                             time entries, one JSON object per line
  reminders.json                            recurring reminders
  state.json                                the running timer. Never edit.
  .trash/                                   what the app deleted. Never edit.
```

The app watches the folder. A change made by a command or an editor shows up in the open app within a second, so there is no need to restart anything. The user may be typing in the same page, so keep edits small and quick.

## What you can do

Everything the app shows is in these files, so an agent can set up or change any of it. Use the command when there is one.

| The user wants to… | How |
|---|---|
| know what is on today, what is late, what waits on others | `agenda` |
| start the day, carry open tasks over | `new-day` |
| add a task, meeting, call or email to today | `capture "<text>"`. The text can carry everything in one call: `❗` for priority and `📅`, `📞` or `✉️` for the type at the start, then the wording with `@handle`, `#label`, `⏰date`, `🎯date` |
| note something for a future day ("call HR tomorrow at 11") | `capture` it today with the time in the text and `⏰<that date>`. It then stays out of today's meetings, shows on that date in the calendar and comes up as a follow-up. Do not use `capture --date <future day>`: that starts that day and pulls the open tasks into it |
| prepare empty days to plan ahead | `add-day <date>` for each day |
| change the wording of a task, or mention a person on it | `set-text <id> "<text>"`, `add-person <id> <handle>` |
| change a task's status (backlog, todo, doing, waiting, done) | `set-status <id> <status>` |
| mark or unmark a priority | `set-priority <id> on\|off` |
| set a deadline | `set-due <id> <date>` |
| set when to look at something again | `set-followup <id> <date>` |
| label a task | `add-label <id> <label>` |
| record time on a task | `log-time <id> <duration>` to add, `set-time <id> <duration>` to set the total |
| keep longer notes on one row (meeting notes, details) | `note <id>` to read, `note-add <id> "<text>"` to append, or edit `notes/<id>.md` |
| get a recurring reminder | `reminder-add`, `reminder-update`, `reminder-done`, `reminder-remove` |
| add or update a contact | `person-set <handle> --name … --role … --areas …` |
| keep a list such as links in a table | `tables`, `table`, `table-add`, `table-set`, `table-remove` |
| see where the time went | `day-report`, `time-report` |
| find something | `search "<words>"` (pages, lines, contacts, table rows, row notes) |
| tell the assistant who he is and what he wants | he writes the `Me` notebook; read it with `context` |
| write a page of free text (a review, a cheat sheet, a 1-1 page) | create or edit the Markdown file under `notebooks/<notebook>/<tab>/` |

Things that exist only in the app and have no file to edit: which labels, dates or done rows are hidden, the theme, the calendar view, the size and position of windows.

## The user's context

The `Me` notebook holds what the user wrote about himself: who he is, his goals, his project and how he wants to work. `node tools/mynotes.js context` returns it as `{ notebook, filled, pages: [{ path, title, filled, content }] }`, without the italic guide questions that come with a new installation. Read it before giving advice or setting priorities. Change these pages only when the user asks.

## Table pages

A page whose file ends in `.table.json` is a table, shown in the app with filtering, sorting and in-place editing. The format is:

```json
{
  "columns": ["Τίτλος","URL","Κατηγορία","Σημειώσεις"],
  "rows": [
    ["Jira board","https://jira.example.com/boards/orion","project",""],
    ["Azure portal","https://portal.azure.com","azure","subscriptions"]
  ]
}
```

Every row has one string per column and sits on its own line. To add entries, append rows to `rows`; keep the one-row-per-line layout and valid JSON. Cells that hold a URL are shown as links. Table rows are not tasks and have no ids. `node tools/mynotes.js search "<text>"` also searches table rows (results of type `table` with `path` and `row`).

Commands: `tables` lists the table pages with their columns and row counts. `table <table> [--filter "<words>"]` prints the rows as `{ row, cells }`, where `row` is the index to use in the other commands. It starts at 0 and shifts after a `table-remove`, so read the table again before changing a second row. `table-add <table> <cell> [<cell> …]` appends a row with the cells in column order; missing cells are left empty and more cells than columns is an error. `table-set <table> <row> <column> <value>` changes one cell (the column by name or by number starting at 1). `table-remove <table> <row>` deletes a row. `<table>` is the path under `notebooks/` or just the name when it is unique, for example `Links`. A new table is a new file with the format above; columns are added by adding a name to `columns` and a cell to every row.

## Pages and rows

A page is a Markdown file. **One line of the file is one block** in the editor: a paragraph, a heading, a list item or a task. Never wrap a block over several lines and never join two blocks. Sub-items are indented with two spaces under their parent. Fenced code blocks (```` ``` ````) are the exception: their lines are left alone and nothing inside them is a task.

A task row:

```
- [ ] ❗ 📅 Sync με vendor @maria #project-x ABC-123 ⏰2027-01-05 ^k3f9a
```

| Part | Syntax | Notes |
|---|---|---|
| List marker | `- ` | Optional. `[ ] text` is also a task. Keep whatever the line already has. |
| Status | `[b]` backlog, `[ ]` todo, `[/]` doing, `[w]` waiting, `[x]` done | A line is a task only if it has a status. |
| Priority | `❗` | Right after the status. |
| Type | `📅` meeting, `📞` call, `✉️` email | After the status and priority. No symbol means a plain task. |
| Person | `@handle` | Lowercase handle of a contact, for example `@maria`, `@g.papadopoulos`. |
| Label | `#label` | Starts with a letter; letters, digits, `_`, `-`. Compared in lowercase. |
| Jira key | `ABC-123` | Detected automatically. |
| Follow-up | `⏰YYYY-MM-DD` | The date the row needs attention again. |
| Due date | `🎯YYYY-MM-DD` | The deadline of the task. Independent of the follow-up date; a row can have both. |
| Row id | `^k3f9a` | Last thing on the line. 4 to 12 characters, `a-z0-9`. |

The order is fixed: marker, status, priority, type, text, id. People, labels, Jira keys, the follow-up date and the due date can be anywhere in the text. If a row has two follow-up or two due dates, the last one counts.

The **row id** is what ties a row to its time entries (`timelog.jsonl`) and its note (`notes/<id>.md`). When a row moves to another day or page it keeps its id. A new task written without an id gets one automatically, from the app or from the next CLI command that runs.

Inline formatting inside the text is normal Markdown plus `<span style="color:#d0342c">…</span>` for colour and `<mark>…</mark>` for highlight. Leave such markup as it is.

Other lines a page can have: headings (`#` to `######`), bullet and numbered list items (a list item can also be a task: `- [ ] text` shows a bullet and a checkbox), fenced code blocks, a separator (`---`), and an image on a line of its own, written as `![](/assets/<file>)` or, when the user resized or moved it, `<img src="/assets/<file>" alt="" width="320" data-x="180">` (`data-x` is the distance from the left edge in pixels). The image files are in `assets/`. Leave image lines as they are.

### Row notes

A row can carry a longer note, shown in the app as a small window that opens from the comment icon on the row. It is the Markdown file `notes/<id>.md`, where `<id>` is the row id. Rows in a note are not tasks. Read it with `note <id>`, append a line with `note-add <id> "<text>"`, or edit the file directly for longer text. An empty file means no note.

## The journal

`notebooks/Journal/<year>/<YYYY-MM>.md` holds one month. Each day is a section that starts with a heading:

```
## 2026-12-29 Τρίτη
- [/] ❗ Code review PAY-412 @nikos #payments ^rev01
  - σχόλια στο PR
[ ] 📅 10:00 Sync με vendor @maria #project-x ^7r19e
**Σύνοψη ημέρας:** 6ω 20λ, 5 tasks ολοκληρώθηκαν.

## 2026-12-28 Δευτέρα
- [x] ❗ Release notes για v2.3 #release ^rel01
```

- The newest day is at the top of the file. The weekday in the heading is in Greek.
- A day section ends at the next heading **of any level**. So never put a heading inside a day: use a bold line (`**Σύνοψη:** …`) instead.
- Starting a new day (`new-day`) creates the section and **moves** into it the open tasks (backlog, todo, doing, waiting) of **every earlier day** of the month, most recent day first, together with their indented sub-lines. In a new month they come from the latest earlier month page. Done tasks and free text stay in the day where they happened. So a done task's day is the day it was finished, and after `new-day` every open task sits in today's section.
- Sub-lines follow their parent: a done sub-task under an open task moves with it, and an open sub-task under a done task moves alone and becomes a top-level row.
- Because open rows move, the day of an open row says nothing about when it was created or when it became waiting.
- Days can be created ahead of time (the app has buttons that add the next day or the rest of the working week), so a section for today or for a future date may already exist and be empty. `new-day` then moves the open tasks of the earlier days to the end of today's existing section; empty days in between do not get in the way. To create an empty day use `add-day <date>`: it puts the heading in the right month page (creating `Journal/<year>/<YYYY-MM>.md` if needed) above the newest older day and moves nothing. The weekdays in headings are Δευτέρα, Τρίτη, Τετάρτη, Πέμπτη, Παρασκευή, Σάββατο, Κυριακή.
- Lines with `---` separate weeks. The app adds three of them under a week it creates; they are optional, belong to no task, and you do not need to add any. Leave existing ones where they are.

## Time log

`timelog.jsonl`, one entry per line, append-only:

```
{"id":"rev01","date":"2026-12-29","minutes":90,"manual":true,"text":"Code review PAY-412 @nikos #payments"}
```

`id` is the row id, `date` the day the work happened, `minutes` an integer (negative entries are corrections), `text` a copy of the row text for the case the row is deleted later. Entries written by the timer also have `start` and `end`. The total of a row is the sum of its entries. Add time with `log-time`. To correct a total use `set-time <id> <duration>`, which writes the difference: an increase is dated on the day whose section the row is in now (today for rows outside the journal), or on `--date` when you pass it; a decrease is taken off the most recent days that have time, so no day goes negative. To add time to a specific past day use `log-time <id> <duration> --date <day>`. Do not edit existing lines.

## Reminders

`reminders.json` holds recurring reminders:

```
{ "reminders": [ { "id": "rem01", "text": "Μηνιαία 1-1 με την ομάδα", "unit": "month", "interval": 1, "start": "2026-11-15", "lastDone": "2026-11-15" } ] }
```

`unit` is `day`, `week`, `month` or `year`. Occurrences are `start`, `start + interval`, and so on. `lastDone` means every occurrence up to that date is covered. The next due date is computed, not stored. Use the commands instead of editing the file: `reminders` to list them with their state, `reminder-add` to create one, `reminder-update` to change its text or recurrence, `reminder-done` when the current occurrence was handled (on a reminder that is not due yet it marks the next occurrence as done, so use it only when the user says it was done), `reminder-remove` to delete it. In the app a reminder can also be turned into a task for today, which adds a row ending in `🔁` to the journal.

## People

`people/<handle>.md`, the file name is the lowercase handle used in `@handle`:

```
---
name: Μαρία Παππά
role: Backend engineer
team: Payments
company:
email: maria@example.com
phone:
areas: migrations
---

Free notes about the person.
```

Only these seven frontmatter fields exist. `areas` is a comma-separated list of what the person is responsible for; the app's contact lookup searches it, so that is where "who do I ask about X" is answered. Create or change a contact with `person-set <handle> --name "…" --role "…" --team "…" --company "…" --email "…" --phone "…" --areas "…"` (only the fields you pass change; the free notes are kept). A field cannot be emptied with the command, and the free notes and the deletion of a contact have no command: edit `people/<handle>.md` for those, or let the user do it in the app. `add-person <id> <handle>` mentions a contact on an existing row. Writing `@handle` in any line links that line to the contact. A 1-1 page for a person lives in a tab named `1-1` (for example `Team/1-1/Μαρία Παππά.md`), with one dated heading per meeting: `## 2026-12-10 1-1`.

## Templates

Pages under `notebooks/Templates/` are templates the user inserts from the toolbar (`{{date}}`, `{{weekday}}`, `{{week}}` and `{{title}}` are placeholders). They are not content: their rows are not tasks, they get no ids and they never appear in reports. Do not change them unless asked.

## The CLI

`node tools/mynotes.js <command>` from the app root. It works whether the app is running or not. It prints JSON on stdout. On an error it prints one line on stderr (sometimes in Greek) and exits with code 1. Durations can be written as `45`, `90m`, `2h`, `1h30m`, `1.5h` or `1:30`. A row id can be given with or without the leading `^`. `--date YYYY-MM-DD` makes any command treat that date as today; `--data <dir>` points it at another data folder.

Row objects look the same in every command:

```json
{
  "id": "rev01",
  "path": "Journal/2026/2026-12.md",
  "line": 1,
  "status": "doing",
  "priority": true,
  "kind": null,
  "text": "Code review PAY-412 @nikos #payments",
  "day": "2026-12-29",
  "people": ["nikos"],
  "labels": ["payments"],
  "followUp": null,
  "due": null,
  "jira": ["PAY-412"]
}
```

`text` is the wording as plain text: Markdown and HTML markup are removed, the `@`, `#`, `⏰`, `🎯` tokens are kept. `path` is relative to `notebooks/` (the `path` printed by `note` and `note-add` is relative to the data folder), `line` is the zero-based line in the file, `kind` is `meeting`, `call`, `email` or `null` for a plain task, `day` is the dated heading above the row (or `null`). All durations are in minutes.

### Read commands

| Command | Returns |
|---|---|
| `context` | `{ notebook, filled, pages: [{ path, title, filled, content }] }`: what the user wrote about himself in the `Me` notebook. |
| `info` | `{ dataDir, today, isoWeek, journalPath, notebooks }`, with every tab and page path. Pages have `type`: `page` or `table`. |
| `agenda` | The state for planning the day, see below. |
| `day-report` | The day's rows and time, see below. |
| `time-report --range today\|week\|last-week\|month\|last-month` or `--from D --to D` (default: today) | `{ isoWeek, from, to, total, trackedDays, averagePerTrackedDay, days, byKind, byLabel, byPerson, byTask, tasks }`. `tasks` is `{ open, byStatus, doneInRange, overdue, upcoming, waiting, priority, dueOverdue, dueSoon }`: `overdue` and `upcoming` are about follow-up dates, `dueOverdue` and `dueSoon` about deadlines (`upcoming` and `dueSoon` include today). `open` and `byStatus` are counts over all tasks as they are now, not over the range; the others are arrays of rows. `priority` leaves out backlog rows. `days` is `[{ date, minutes, byKind: { task, meeting, call, email } }]`. `byTask` items are `{ id, text, minutes, kind, status, labels, path, line }`, with `kind: "task"` for a plain task. In `byLabel` the key `(χωρίς label)` is time on rows without a label, and a row with two labels counts in both. `isoWeek` is the week of `from`. Weeks start on Monday. |
| `tasks [--status open\|backlog\|todo\|doing\|waiting\|done] [--notebook <name>]` | Array of rows. |
| `reminders` | Array of reminders, each with `due`, `days` (negative when late) and `state`: `overdue`, `today` or `upcoming`. |
| `people` | Array of contacts, see below. |
| `note <id>` | `{ id, text, path, content }`: the long note of a row (`content` is empty when there is none). |
| `tables` | Array of `{ path, name, columns, rows }` (`rows` is the count). |
| `table <table> [--filter "<words>"]` | `{ path, columns, total, rows: [{ row, cells }] }`. |
| `search "<words>"` | Matches for all words, ignoring case and Greek accents: up to 60 hits, one shape per `type`: `page` `{ path, line, text }`; `line` `{ path, line, text, status }`; `person` `{ handle, text, detail }`; `table` `{ path, row, text, detail }`; `note` (a row's note) `{ id, path, line, text, detail }`, where `path` and `line` are the row's. All the words must be in the same line, row or contact. |
| `labels` | Array of every label in use. |

`agenda`:

```json
{
  "today": "2026-12-29",
  "dataDir": "C:\\Users\\me\\Documents\\MyNotesData",
  "journalPath": "Journal/2026/2026-12.md",
  "todayExists": false,
  "todayRows": [],
  "carryOver": [ { "id": "rev01", "status": "doing", "text": "Code review PAY-412 @nikos #payments", "…": "…" } ],
  "overdue": [ { "id": "wai01", "followUp": "2026-12-27", "…": "…" } ],
  "upcoming": [ { "id": "eml01", "followUp": "2027-01-02", "…": "…" } ],
  "waiting": [],
  "priority": [],
  "dueOverdue": [ { "id": "rep01", "due": "2026-12-24", "…": "…" } ],
  "dueSoon": [],
  "meetingsToday": [],
  "reminders": [ { "id": "rem01", "text": "Μηνιαία 1-1 με την ομάδα", "due": "2026-12-15", "days": -14, "state": "overdue", "…": "…" } ],
  "yesterday": { "date": "2026-12-28", "total": 150, "byTask": [ { "id": "rel01", "text": "Release notes για v2.3 #release", "minutes": 90, "…": "…" } ] }
}
```

- `todayRows`: the tasks in today's section. `carryOver`: the open tasks that `new-day` would move from the most recent earlier day. It can be non-empty even when today's section exists, because days can be created in advance; `new-day` then appends them to today's section. `dueOverdue` and `dueSoon`: open tasks whose deadline (`🎯`) has passed or falls in the next 7 days.
- `overdue`, `upcoming` (follow-up within 7 days), `waiting`, `priority` cover open tasks in all notebooks, not only the journal.
- `reminders` has only the ones that are due today or overdue.
- `yesterday` is the most recent earlier journal day (Friday on a Monday), with the time logged on it.

`day-report`:

```json
{
  "date": "2026-12-29",
  "dataDir": "…",
  "journalPath": "Journal/2026/2026-12.md",
  "exists": true,
  "byStatus": { "backlog": [], "todo": [], "doing": [], "waiting": [], "done": [] },
  "priority": [],
  "time": {
    "total": 380,
    "byTask": [ { "id": "rev01", "text": "…", "minutes": 90, "kind": "task", "status": "done", "labels": ["payments"] } ],
    "byKind": [ { "key": "task", "minutes": 210 }, { "key": "meeting", "minutes": 150 } ],
    "byLabel": [ { "key": "payments", "minutes": 165 } ]
  },
  "untimed": [],
  "unlabeled": [],
  "labels": ["payments", "project-x", "team"]
}
```

- `untimed`: rows of that day that are doing or done and have no time logged on that day.
- `unlabeled`: rows of that day without any `#label`. `labels`: all labels in use, for suggestions.
- `time` counts every entry logged on that date, including rows that live on other pages.

`people`, one object per contact:

```json
{
  "handle": "nikos", "name": "Νίκος Γεωργίου", "role": "QA engineer", "team": "Payments",
  "company": "", "email": "", "phone": "", "areas": "",
  "lastMention": "2026-12-29",
  "lastMeeting": "2026-12-23",
  "lastOneOnOne": "2026-12-03",
  "plannedMeetings": [ { "id": "pln01", "text": "1-1 με @nikos ⏰2027-01-08", "status": "todo", "kind": "meeting", "day": "2026-12-29", "path": "…", "line": 1 } ],
  "openItems": [],
  "waitingItems": []
}
```

- `lastMeeting`: the newest day with a meeting or call row that mentions the person and is done (or is a plain line without a checkbox).
- `plannedMeetings`: open meeting or call rows that mention them.
- `lastOneOnOne`: the newest dated heading in their page under a `1-1` tab (the page is named after the person or mentions the handle).
- `lastMention`: the newest dated section with any line that mentions them. Open rows move forward every day, so this is recent for anyone with an open item.
- `openItems`, `waitingItems`: open rows that mention them.

### Write commands

| Command | Effect | Prints |
|---|---|---|
| `new-day` | Makes sure today's section exists and moves the open tasks of the most recent earlier day into it. Safe to repeat: a second run moves nothing. | `{ path, created, moved }` |
| `capture "<text>"` | Adds `[ ] <text> ^id` at the end of today's section. Creates the section first if it is missing (which also moves open tasks). | `{ path, line, id }` |
| `add-day <YYYY-MM-DD>` | Creates an empty section for that day. Moves nothing. | `{ path, created }` |
| `add-note "<text>"` | Adds a plain line at the end of the day's section. Refuses headings and tasks. The section must exist: run `new-day` first. | `{ path, line, text }` |
| `reorder <id> [<id> …]` | Moves these top-level rows of the day's section, with their sub-lines, to the top in the given order. | `{ path, date, rows }` |
| `set-status <id> <status>` | Changes the status character. | the row |
| `set-priority <id> on\|off` | Adds or removes `❗`. | the row |
| `set-followup <id> <YYYY-MM-DD\|none>` | Sets, replaces or removes `⏰date`. | the row |
| `set-due <id> <YYYY-MM-DD\|none>` | Sets, replaces or removes the deadline `🎯date`. | the row |
| `add-label <id> <label>` | Appends `#label` if the row does not have it. | the row |
| `add-person <id> <handle>` | Appends `@handle` if the row does not mention the contact. The contact must exist. | the row |
| `set-text <id> "<text>"` | Replaces the wording. Status, priority, type and id stay; `@`, `#`, `⏰`, `🎯` in the new text are read as usual. | the row |
| `log-time <id> <duration>` | Adds time on today's date (or `--date`). Duration: `45`, `1h30m`, `1.5h`, `1:30`. | `{ id, date, minutes, text, totalMinutes }` |
| `set-time <id> <duration> [--date D]` | Sets the row's total time to this value (`0` clears it). | `{ id, text, totalMinutes }` |
| `note-add <id> "<text>"` | Appends a line to the row's note. | `{ id, path, content }` |
| `reminder-add "<text>" --every <n> --unit day\|week\|month\|year [--start D]` | Creates a reminder. | the reminder with `due`, `state` |
| `reminder-update <id> [--text "<text>"] [--every <n>] [--unit …] [--start D]` | Changes the given fields. | the reminder with `due`, `state` |
| `reminder-done <id>` | Marks the current occurrence done. | the reminder with the next `due` |
| `reminder-remove <id>` | Deletes the reminder. | `{ removed }` |
| `person-set <handle> [--name …] [--role …] [--team …] [--company …] [--email …] [--phone …] [--areas …]` | Creates the contact or changes the given fields. | the contact with `created` |
| `table-add <table> <cell> [<cell> …]` | Appends a row to a table. | `{ path, row, cells }` |
| `table-set <table> <row> <column> <value>` | Changes one cell. | `{ path, row, cells }` |
| `table-remove <table> <row>` | Deletes a row. | `{ path, removed, rows }` |

Examples:

```
$ node tools/mynotes.js new-day
{ "path": "Journal/2026/2026-12.md", "created": true, "moved": 5 }

$ node tools/mynotes.js capture "📅 10:00 Sync με vendor @maria #project-x"
{ "path": "Journal/2026/2026-12.md", "line": 7, "id": "7r19e" }

$ node tools/mynotes.js log-time 7r19e 1:00
{ "id": "7r19e", "date": "2026-12-29", "minutes": 60, "text": "10:00 Sync με vendor @maria #project-x", "totalMinutes": 60 }

$ node tools/mynotes.js log-time zzzz9 30
mynotes: Unknown row id "zzzz9".        (stderr, exit code 1)
```

Any command, including the read ones, gives an id to tasks that do not have one yet. That is the only thing a read command writes.

## Editing rules

1. **Never change, remove or reuse an existing `^id`.** Do not copy a line with its id to another place: that creates a duplicate id. Do not write a `^id` anywhere by hand.
2. **New tasks are written as `[ ] text`** with no id; the id is added automatically. Prefer `capture` for tasks in today's journal section, because it prints the id.
3. **One block per line.** Do not wrap lines, do not merge lines, keep the indentation of sub-lines.
4. **Prefer the CLI for anything structured**: status, priority, deadline, follow-up, labels, people, wording of a row, time, row notes, reminders, contacts, table rows, starting or adding a day, reordering a day. Edit Markdown directly only for free text (notes, review pages, the wording of a page).
5. **No headings inside a journal day section.** A heading of any level ends the section, so everything below it would stop belonging to the day. Use bold text.
6. **Do not move open tasks between days by hand.** `new-day` does it.
7. **Never edit `state.json`** or anything in `.trash/`. Do not rewrite existing lines of `timelog.jsonl`.
8. **A `[ ]` anywhere outside `Templates` is a real task.** In review or summary pages write plain bullets, otherwise the same task exists twice.
9. **Do not delete the user's lines.** If a task should go away, mark it done or ask the user to delete it in the app, where it goes to the trash.
10. Text in the data is Greek. Keep the user's wording; do not translate or rephrase rows.
11. Show the user what you are going to change before you change it, and change only that.
