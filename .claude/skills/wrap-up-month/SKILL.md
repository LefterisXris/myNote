---
name: wrap-up-month
description: Monthly review in MyNotes. Use at the end or start of a month, or when the user says things like "wrap up the month", "monthly review", "κλείσιμο μήνα", "ανασκόπηση μήνα", or asks who he has not had a 1:1 with, which meetings to organize, or to review reminders, responsibilities and the backlog.
---

# Wrap up the month

Review the month and organize the next one: time spent, 1:1s and other meetings to schedule, recurring reminders, responsibilities and backlog. The result is a review page in the `Reviews` notebook.

Talk to the user in Greek and write the review page in Greek. Keep the data as it is written.

## Rules

- First read `docs/data-format.md`. It defines the row syntax and the editing rules.
- Then run `node tools/mynotes.js context`. It returns what the user wrote about himself, his goals, his project and how he wants to work (the `Me` notebook). Use it to judge what matters and how to phrase things. If `filled` is false he has not written it yet: carry on without it and mention once that filling in the `Me` notebook will make the advice better.
- Get and change data with `node tools/mynotes.js <command>` (run from the app root).
- Never change or reuse a `^id`, and never write a `^id` in a review page.
- Before any write command and before creating or changing any file, show the user what will change and wait for a yes. One exception you do not need to ask about: any command, even a read one, adds a `^id` to task lines that do not have one yet. This is expected.
- Change only what was agreed.

## Steps

### 1. Collect

Run:
- `node tools/mynotes.js info` for `dataDir`, `today` and the notebook tree.
- `node tools/mynotes.js time-report --range month` (use `--range last-month` when the month has already ended, for example in the first days of the next one). Note `from` and `to`; the month is the first seven characters of `from`.
- `node tools/mynotes.js people`
- `node tools/mynotes.js reminders`
- `node tools/mynotes.js tasks --notebook Backlog` (an empty result means there is no backlog to review: skip that step)

### 2. Time

Summarize from the time report: total hours (`total` is in minutes), tracked days, hours per type (`byKind`) and per label (`byLabel`) with percentages, top tasks (`byTask`), tasks done (`tasks.doneInRange`), missed deadlines (`tasks.dueOverdue`), overdue follow-ups (`tasks.overdue`). If earlier weekly reviews exist under `Reviews/Weekly/`, read the ones of this month and reuse their highlights. The file names are ISO weeks, so match them by the date range in the first heading of each page; a week that spans two months belongs to both.

### 3. Meetings to organize

This is the main purpose of the monthly review.

- Ask once who the direct reports are if the contacts do not make it clear (the `team` and `role` fields help). Remember the answer for the rest of the session.
- For each team member look at `lastOneOnOne` (the newest dated heading in their page under a `1-1` tab), `lastMeeting` (the newest day with a finished meeting or call row that mentions them) and `plannedMeetings` (open meeting rows that mention them). A person with neither date inside the month and nothing planned has probably not had a 1:1. Both dates are hints: `lastMeeting` counts any meeting that mentions them, and `lastOneOnOne` counts a dated heading even if the section under it is still an empty template. Confirm with the user instead of asserting.
- Scheduling is about the coming month: propose a 1:1 for every direct report, and put first the people who had none in the month being closed.
- Show a table: person, last 1-1, last meeting, planned, open items, waiting items. Mark who needs a 1:1.
- Ask about other periodic meetings worth scheduling next month (team retrospective, stakeholder sync, vendor review).

For every meeting the user wants, propose a task with a follow-up date on the day by which it should be scheduled, for example `📅 1-1 με @nikos ⏰2027-01-08`. After confirmation add each with:

`node tools/mynotes.js capture "<text>"`

Open items of the person (`openItems`) are good agenda points: mention them, do not copy them.

### 4. Reminders

From `reminders` show: overdue and due today first, then the rest with their next `due` date and recurrence (`interval`, `unit`).

- For the ones that are overdue or due today ask whether they were done: `node tools/mynotes.js reminder-done <id>`.
- Suggest new recurring reminders when the month shows a pattern that is handled by memory today, for example monthly 1:1s, a quarterly review, license renewals. After confirmation:
  `node tools/mynotes.js reminder-add "<text>" --every <n> --unit day|week|month|year --start YYYY-MM-DD`

### 5. Responsibilities

Read the pages of the `Responsibilities` notebook (paths are in the `info` output, files are under `<dataDir>/notebooks/`). Compare them with the month's time per label and with the weekly reviews: which areas took time and are not listed, and which listed areas got no time at all. Propose additions or removals as plain bullets, and edit a page only after the user confirms the exact line.

### 6. Backlog

From `tasks --notebook Backlog` (and `node tools/mynotes.js tasks --status backlog` for backlog rows elsewhere) show the items in the order they are listed (the data has no age for backlog rows). For each group ask: promote, keep, or drop.

- Promote: `node tools/mynotes.js set-status <id> todo` and always `set-followup <id> YYYY-MM-DD` with a date the user picks. The row stays in its Backlog page and does not move with the daily journal, so the follow-up date is what brings it back into daily planning.
- Keep: no change.
- Drop: do not delete lines yourself. Tell the user which rows to delete in the app, or mark them done if he prefers: `set-status <id> done`.

### 7. Write the review page

Path: `<dataDir>/notebooks/Reviews/Monthly/<YYYY-MM>.md`. Create the folders if they are missing. If the file exists, show the difference and ask before replacing it.

Show the full page to the user first. Use plain bullets, no checkboxes (a `[ ]` here would create a second copy of a task) and no `^id`:

```
# Μήνας 2026-12

## Highlights
- ...

## Χρόνος
- Συνολικά: 128ω σε 20 ημέρες
- Ανά τύπο: tasks 52%, meetings 34%, email 10%, κλήσεις 4%
- Ανά label: #project-x 40ω, #team 31ω, ...
- Tasks που ολοκληρώθηκαν: 84

## Ομάδα και meetings
- 1-1 που έγιναν: @maria (2026-12-28), @nikos (2026-12-23)
- Να προγραμματιστούν: ...

## Υπενθυμίσεις
- ...

## Responsibilities
- ...

## Backlog
- ...

## Προτεραιότητες επόμενου μήνα
- ...
```

After writing, run `node tools/mynotes.js search "<YYYY-MM>"` to confirm the page is found, and give the user a short summary with the meetings that were added and their dates.
