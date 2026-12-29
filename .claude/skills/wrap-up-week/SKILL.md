---
name: wrap-up-week
description: Weekly review in MyNotes. Use at the end of the week or when the user says things like "wrap up the week", "weekly review", "κλείσιμο εβδομάδας", "ανασκόπηση εβδομάδας", or asks how the week's time was spent, for weekly metrics, KPIs, highlights, or whether new responsibilities appeared.
---

# Wrap up the week

Review the week: where the time went, what was finished, what is stuck, whether new responsibilities appeared, and what matters next week. The result is a review page in the `Reviews` notebook.

Talk to the user in Greek and write the review page in Greek. Keep the data as it is written.

## Rules

- First read `docs/data-format.md`. It defines the row syntax and the editing rules.
- Then run `node tools/mynotes.js context`. It returns what the user wrote about himself, his goals, his project and how he wants to work (the `Me` notebook). Use it to judge what matters and how to phrase things. If `filled` is false he has not written it yet: carry on without it and mention once that filling in the `Me` notebook will make the advice better.
- Get data with `node tools/mynotes.js <command>` (run from the app root).
- Never change or reuse a `^id`, and never write a `^id` in a review page.
- Before creating or changing any file, show the user the content or the change and wait for a yes. One exception you do not need to ask about: any command, even a read one, adds a `^id` to task lines that do not have one yet. This is expected.
- A review that runs before the week is over has partial numbers. Say so once, do not treat it as a problem.
- Change only what was agreed.

## Steps

### 1. Collect

Run:
- `node tools/mynotes.js info` for `dataDir` and the notebook tree.
- `node tools/mynotes.js time-report --range week` (use `--range last-week` if the user is reviewing the week that already ended, for example on a Monday). Note `from`, `to` and `isoWeek`.
- `node tools/mynotes.js tasks --status open`
- `node tools/mynotes.js people`

### 2. Time and metrics

From the time report compute and show:
- Total hours (`total` is in minutes), tracked days, average per tracked day.
- Hours per type (`byKind`) with percentages.
- Deadlines: `tasks.dueOverdue` (open tasks past their `🎯` date) and `tasks.dueSoon` (due in the next 7 days). Report missed deadlines separately from overdue follow-ups: a deadline is a commitment, a follow-up is a reminder to look again.
- Hours per label (`byLabel`), top entries, and the share with no label: that is the `byLabel` entry whose key is `(χωρίς label)`, absent when all tracked time is labelled. A task with two labels counts in both, so label shares can add up to more than 100%.
- Top tasks by time (`byTask`).
- Tasks done in the week (`tasks.doneInRange`) and their count.
- Open tasks (`tasks.open`), overdue follow-ups (`tasks.overdue`, count and list), open priority rows (`tasks.priority`).

Done tasks are counted by the journal day they sit in. If the time log looks incomplete (few tracked days), say so instead of drawing conclusions.

### 3. Highlights and what did not go well

Propose three to five highlights from the done tasks and the biggest time blocks, then ask the user what he would add and what did not go well. Use his words.

### 4. New responsibilities

Read the pages of the `Responsibilities` notebook (paths are in the `info` output, files are under `<dataDir>/notebooks/`). Compare them with the week's work: labels with significant time, recurring meetings, people or topics that keep coming back and are not covered by any page.

For each candidate say what you saw (label, hours, example tasks) and ask whether it is a new responsibility. For the ones he confirms, propose the exact line to add and the page to add it to (a plain bullet, no checkbox). Add it only after confirmation, by editing that page.

If the `Responsibilities` notebook does not exist, skip the comparison and just list the candidate areas in the review.

### 5. Delegation check

From `people`, list per person the `waitingItems` (things the user waits for from them) and the number of `openItems`. For each waiting item show its follow-up date if it has one: take it from the row with the same `id` in `time-report` under `tasks.waiting` (field `followUp`). `openItems` already includes the waiting rows, so report "N open, of which M waiting", not two separate counts.

The data does not record when a row became waiting. Estimate the age from: an overdue follow-up date, the same item appearing in last week's review page (`Reviews/Weekly/`), or ask the user. Suggest for each: nudge now, set a follow-up date (`node tools/mynotes.js set-followup <id> YYYY-MM-DD`), or take it back (`set-status <id> todo`). Apply after confirmation.

### 6. Next week

Suggest three to five priorities for next week from the overdue, priority and waiting rows and from what did not go well. Ask the user to adjust. If he wants some of them as tasks now, add them with `node tools/mynotes.js capture "<text>"` after confirmation (they land in today's journal section and carry over).

### 7. Write the review page

Path: `<dataDir>/notebooks/Reviews/Weekly/<isoWeek>.md`, for example `Reviews/Weekly/2026-W53.md`. Create the folders if they are missing. If the file exists, show the difference and ask before replacing it.

Show the full page to the user first. Use plain bullets, no checkboxes (a `[ ]` here would create a second copy of a task) and no `^id`:

```
# Εβδομάδα 2026-W53 (2026-12-28 έως 2027-01-03)

## Highlights
- ...

## Μετρικές
- Συνολικός χρόνος: 31ω 30λ σε 5 ημέρες (μέσος όρος 6ω 18λ)
- Ανά τύπο: tasks 14ω (44%), meetings 12ω (38%), email 4ω (13%), κλήσεις 1ω 30λ (5%)
- Ανά label: #project-x 10ω, #team 8ω, χωρίς label 3ω
- Tasks που ολοκληρώθηκαν: 23
- Ανοιχτά: 17, καθυστερημένα follow-ups: 4

## Τι δεν πήγε καλά
- ...

## Νέα responsibilities
- ...

## Αναθέσεις σε αναμονή
- @maria: εκτίμηση για project-x (follow-up 2026-12-27, καθυστερημένο)

## Προτεραιότητες επόμενης εβδομάδας
- ...
```

After writing, run `node tools/mynotes.js search "<isoWeek>"` to confirm the page is found, and give the user a five-line summary.
