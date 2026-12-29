---
name: morning-coffee
description: Plan the working day in MyNotes. Use when the user starts the day or says things like "morning coffee", "καλημέρα", "πρωινός καφές", "στήσε μου την ημέρα", "τι έχω σήμερα", "plan my day", or asks for today's agenda and priorities.
---

# Morning coffee: plan the day

Help the user set up today's agenda: what carries over, what is urgent, what the top priorities are, and what can be deferred or delegated. The user is a team lead of 9 engineers; his day fills up with meetings and requests, so the goal is a short, realistic plan.

Talk to the user in Greek. Keep the data as it is written (Greek task text, `@handle`, `#label`).

## Rules

- First read `docs/data-format.md`. It defines the row syntax and the editing rules.
- Then run `node tools/mynotes.js context`. It returns what the user wrote about himself, his goals, his project and how he wants to work (the `Me` notebook). Use it to judge what matters and how to phrase things. If `filled` is false he has not written it yet: carry on without it and mention once that filling in the `Me` notebook will make the advice better.
- Get and change data with `node tools/mynotes.js <command>` (run from the app root). Do not parse or rewrite the journal by hand when a command exists.
- Never change or reuse a `^id`. Refer to tasks by their text when talking to the user and by id in commands.
- Before any command in the "Write" group, show the user exactly what will change and wait for a yes. One confirmation can cover a batch you have listed.
- Change only what was agreed. Do not rephrase task text, do not tidy other days.

## Steps

### 1. Read the state

Run `node tools/mynotes.js agenda`.

If the command fails because no data folder is found, tell the user and stop.

### 2. Start the day if needed

If `todayExists` is false, or `carryOver` is not empty (days can be created in advance, so today's section may exist while yesterday's open tasks have not moved yet):
- Show the `carryOver` rows (the open tasks of the most recent earlier day) and say they will move to today's section, which is created if it does not exist. Done tasks stay where they are.
- After the user agrees, run `node tools/mynotes.js new-day` and then `agenda` again. From here on use the second output.

If `todayExists` is true and `carryOver` is empty, continue with what is already there.

### 3. Review, briefly

Present a compact overview in this order, skipping empty groups:
1. `meetingsToday`: meetings and calls already written for today.
2. `dueOverdue` and `dueSoon`: tasks whose deadline (`🎯`) has passed or is within 7 days. Deadlines are commitments; follow-ups are reminders to look again.
3. `overdue`: follow-ups whose date has passed. For each, ask: do it today, move the date, or drop it.
4. `upcoming`: follow-ups in the next 7 days. Mention only the ones due today or tomorrow unless the list is short.
5. `waiting`: delegated or blocked items. Point out the ones that need a nudge: no follow-up date, or a follow-up date that is overdue.
6. `reminders`: recurring reminders that are due or overdue (`state`, `due`).
7. `todayRows`: everything else in today's section, with `priority` rows first.
8. `yesterday`: one line on where the time went (`total` minutes and the top tasks), only if there is data.

If rows contain Jira keys (the `jira` field) and a Jira MCP server is available in this session, offer once to check their current status. If there is no Jira MCP, say nothing about it.

### 4. Ask what else is on today

Outlook and Teams are not connected, so ask the user directly, in one message:
- Which meetings are in the calendar today, and at what time?
- Are there unanswered emails or Teams messages that need a reply today?
- Anything else promised to someone for today?

Turn each answer into a task line and collect them for step 6. Use the row syntax: `📅` for a meeting, `📞` for a call, `✉️` for an email, `@handle` for people who exist in contacts (`node tools/mynotes.js people` lists them), an existing `#label` when one fits (`node tools/mynotes.js labels`), and the time at the start of the text for meetings (for example `📅 10:00 Sync με vendor @maria #project-x`).

### 5. Propose the plan

Propose a short agenda:
- **Top 3** for today, to be marked with ❗. Prefer overdue items, hard deadlines and things that unblock other people. Count the meeting hours first: with a full calendar, the top 3 must be small.
- **Order** of today's section: top 3 first, then meetings in time order, then the rest.
- **Defer**: tasks to give a follow-up date instead of doing today.
- **Delegate**: tasks that someone in the team could take, with a suggested person.
- **Nudges**: waiting items to chase today.
- Priority marks to remove from rows that are no longer top priority.

Ask the user to adjust the plan. Then list the exact changes you will make and wait for confirmation.

### 6. Apply

Use only these commands, one change each:

| Change | Command |
|---|---|
| New task, meeting, email | `node tools/mynotes.js capture "<text>"` (prints the new `id`) |
| Mark or unmark priority | `node tools/mynotes.js set-priority <id> on` or `off` |
| Mention a person | `node tools/mynotes.js add-person <id> <handle>` |
| Follow-up date | `node tools/mynotes.js set-followup <id> YYYY-MM-DD` or `none` |
| Deadline | `node tools/mynotes.js set-due <id> YYYY-MM-DD` or `none` |
| Status (for example delegated, so waiting) | `node tools/mynotes.js set-status <id> waiting` |
| Reminder done | `node tools/mynotes.js reminder-done <id>` |
| Order of today's section | `node tools/mynotes.js reorder <id1> <id2> ...` |

Notes:
- Run `capture` first, so the new rows have ids before you reorder.
- `reorder` moves the listed rows to the top of today's section in the given order and leaves the others below in their current order. Pass every row you want placed, top 3 first.
- `capture` always creates an open `[ ]` row at the end of today's section. For another status run `set-status` with the id it printed.
- To delegate a row: `node tools/mynotes.js add-person <id> <handle>` to mention the person, `set-status <id> waiting`, and a follow-up date. To change the wording of a row use `set-text <id> "<text>"`; do not edit task lines by hand.
- Something for a later day ("call HR tomorrow at 11") is captured today with the time in the text and `⏰<that date>`. It then does not count as one of today's meetings.
- Do not mark a reminder done unless the user says it was done.

### 7. Confirm

Run `node tools/mynotes.js agenda` once more and show the final agenda for the day: top 3, meetings, the rest, and what was deferred or delegated. Keep it short. If anything failed, say which command and why.
