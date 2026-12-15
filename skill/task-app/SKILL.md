---
name: task-app
description: Manages the user's personal task manager (Things-style, markdown in their Obsidian vault) via the `task-app` MCP tools or CLI, never by hand-editing vault files. Trigger when the user wants to add/capture a task ("remind me to...", "I need to...", "waiting on X for Y"); asks what's on their plate, today, focus, overdue, upcoming, goals or waiting-on; wants a morning plan, top 3, shutdown or weekly review; wants actions pulled from meeting notes or Gmail/Calendar/Slack; wants to complete, reopen, move or archive tasks; or wants calendar focus blocks. Also trigger on "my Obsidian tasks" or "my daily note". Needs the task-app MCP tools or a shell with the CLI.
compatibility: In Claude Desktop chat, uses the local task-app MCP server (read tasks, capture to the Inbox). Otherwise works with any agent that can run shell commands on the machine that holds the vault, with the `task-app` CLI on PATH (installed via `npm link` from a clone of the task-app repo). Not usable in a browser-only or sandboxed session with no access to the host shell. Gmail/Calendar/Slack steps use whatever connectors the session has, and are skipped (and said so) when one is missing.
---

# task-app

## Which interface you have

Check your tools first. If you have the `task-app` MCP tools (`list_tasks`, `review`, `goals`,
`daily_note`, `add_task`), you are in Claude Desktop chat and there is **no shell**: use them and
don't look for the CLI or conclude the vault is unreachable. They are read-mostly. `add_task`
captures to the Inbox (same rules as `task-app add`: dates go in `due`/`scheduled` as YYYY-MM-DD,
never in the title). For anything they can't do (complete, edit, move, focus, notes, sweep), say
so and tell the user to do it from Claude Code or the CLI. If you have neither the MCP tools nor
a shell on the vault's machine, say that and stop; don't guess at their tasks.

The rest of this file describes the CLI, which is the full interface.

The user's tasks live as plain markdown in their Obsidian vault, in the
[Obsidian Tasks plugin](https://publish.obsidian.md/tasks/) format. A local CLI called
`task-app` is the only supported way to read or change them. It has no AI or API keys of its
own, so **you are the smart layer**: you parse intent, plan the day, and drive `task-app`
with explicit flags.

## Ground rules

- **Never hand-edit task lines** in the vault. The emoji-field syntax is easy to get subtly
  wrong, and project/area come from which file a task lives in. If `task-app` can't do
  something, say so rather than improvising. You may *read* the user's notes, and you may edit
  `Tasks/Goals.md` when the user asks you to change their goals.
- **Propose, then act.** Top-3 focus, calendar focus blocks, triage moves and captures from notes
  are proposals until the user says yes. Scheduled or unattended runs write their proposals into
  the daily note and chat; they never set focus, create calendar events, send messages, or
  reorganise tasks.
- Before first use in a session, run `task-app help`. Shells used by tools often don't source
  `~/.zshrc`, so if `task-app` is "not found", retry with `"$(npm prefix -g)/bin/task-app"`
  before concluding it's missing. Don't reinstall or reconfigure it yourself. (The config lives
  at `~/.config/task-app/config.json`; setup is `task-app init`.)
- If a command fails with "is no longer in …" or "appears N times", run `task-app doctor`, show
  the user what it found, and run `--fix` only with their OK.

## Command reference

```bash
task-app add "<title>" [--project P] [--area A] [--due D] [--scheduled D] [--start D] \
  [--priority highest|high|medium|low|lowest] [--recurrence "every week"] [--tag t] [--notes "..."] [--someday] \
  [--goal G] [--focus] [--waiting "Person"] [--followup D] [--est 30m] [--literal]
task-app list [inbox|today|overdue|upcoming|anytime|someday|logbook|all|focus|waiting|recurring|project:<n>|area:<n>|goal:<n>] [--json]
task-app complete <id>            # recurring tasks get their next occurrence automatically (always after today)
task-app uncomplete <id>          # also removes that untouched next occurrence
task-app skip <id>                # recurring task → next occurrence without logging it
task-app delete <id>              # remove a duplicate or mistaken task entirely (not a substitute for complete/skip)
task-app edit <id> [--title T] [--due D|none] [--scheduled D|none] [--start D|none] [--priority P|none] \
  [--recurrence R|none] [--tag T] [--goal G|none] [--waiting P|none] [--followup D|none] [--est E|none] \
  [--notes "..."]   # --notes adds a note line (skips one already there)
task-app move <id> [--project P | --area A | --someday | --inbox]
task-app focus <id> [<id> <id>]   # EXACTLY these become today's top 3; --add/--remove/--clear; no args = show
task-app goals [--json]
task-app project <name> [--goal G|none] [--area A|none]
task-app review [--json] [--date D]   # everything a plan/review needs, in one read
task-app notes [--since D] [--content] [--json]   # notes changed since D: ## Actions + already-captured tasks
task-app capture [--dry-run] [--json]   # sweep of the notes world: every ## Actions bullet from an untouched note → Inbox, verbatim
task-app note show [--date D] [--section S] [--previous] [--json]
task-app note write --section S [--date D] [--text "..."]   # or pipe the body on stdin (preferred)
task-app note ensure --section S [--section S2 ...] [--date D]   # add empty headings the note lacks; never touches existing ones
task-app sweep                    # archive completed tasks into Logbook.md; safe anytime
task-app doctor [--fix] [--json]  # vault health check
```

Use `--json` whenever you're reasoning over tasks, and plain output only when relaying state
to the user. Dates are `YYYY-MM-DD`; resolve relative dates yourself (`date +%F`, and see
"Time and working hours" below). Project and area names must match existing ones exactly, so check
`task-app list all --json` or `task-app review --json` → `projects` before using a new name.

## Time and working hours

- **Timezone**: the machine's local timezone (`date +%Z`), unless the user has told you otherwise.
  Use it for "today", calendar ranges and every time you write.
- **Working day**: 08:30–17:30, Monday–Friday, unless the user's own instructions (their
  memory, `AGENTS.md`/`CLAUDE.md`, or what they've said in chat) give different hours. Free
  blocks and capacity checks only count time inside the working day.
- **Routine times** (08:30 plan, 16:30 shutdown, Friday 16:00 review) are suggested schedules.
  Whatever runs them decides when they fire; the routines work at any time of day.

## The model

- **Goals** are the ~90-day outcomes, one `## Heading` each in `Tasks/Goals.md` (`horizon:` in
  frontmatter). Projects link via frontmatter `goal:` (`task-app project X --goal G`), and their
  tasks inherit it. Other tasks can link with `--goal`. A goal with no open task is a gap to flag,
  not something to fill by inventing work.
- **Focus** (`#focus`) is today's top 3. It always shows in Today, and `task-app focus a b c`
  replaces the set.
- **Waiting-on** (`--waiting "Name"`, stored as `#waiting/name`) covers anything someone else owes
  the user. Its ⏳ scheduled date is the follow-up (`--followup`), so it resurfaces in Today on the
  day to chase it. When capturing "X will send me Y", use this rather than a plain task, and
  propose a follow-up date.
- **Priority means importance, never urgency.** Dates carry urgency, so the two together give the
  Eisenhower quadrants (the vault's `Eisenhower.md` query note groups them). Every task has a
  priority, and the default is **normal** (Obsidian Tasks `priority.number` 3). Normal is stored
  as *no emoji*: the Tasks format has no marker for it, so a missing emoji means normal, not
  unset. To set a task back to normal, use `--priority none`. Decide the priority on every capture:
  - `medium` 🔼 when the task moves a goal forward or dropping it would really cost something.
    This is the "important" threshold.
  - `high` ⏫ / `highest` 🔺 sparingly, for the few things that matter most this quarter.
  - `low` 🔽 / `lowest` ⏬ for nice-to-haves.
  - Never raise a priority because something is due soon. Set or tighten the date instead.
  When you set anything other than normal, say which priority you chose in your confirmation.
- **Only 📅 due counts as urgent in the matrix.** Today and `overdue` also treat a past ⏳
  scheduled date as late, so an open task with a past ⏳ and no 📅 is overdue in Today but not
  urgent in the matrix. That split is deliberate. Such a task usually means a date was set
  arbitrarily and then overtaken. `review --json` lists these under `scheduledPastNoDue`
  (`daysPast`, and `stale` at 7+ days; waiting-on and Someday items are left out). Don't change
  either rule, and never re-date these silently. Ask about each one: a real `--due`, a new
  `--scheduled`, or no date (`--scheduled none`). Recurring ones may just need `skip`. Act on a
  yes. `doctor` doesn't report them, because nothing in the vault is broken.
- **Estimates** (`--est 45m`) let a plan be checked against free calendar time.
- **Recurring tasks** (`--recurrence "every monday"` plus a `--scheduled` first date) spawn their
  next occurrence on `complete`, always after today, so missed weeks don't pile up as overdue.
  When a week isn't happening, `skip` it rather than completing it. Rules: `every [N]
  day/week/month/year(s)`, `every weekday`, `every <weekday>`, `every [N] month(s) on the last`
  (month end: use this, not `every month` from a 31st, which drifts), optionally `… when done`.
- **The daily note** (`<vault>/YYYY-MM-DD.md`) is the master record of the day. task-app owns only
  its `## Plan`, `## Meetings`, `## Shutdown` and `## Weekly Review` sections, written with `note write`.
  `## Notes` and `## Actions` are the user's: task-app may only add them as empty headings with
  `note ensure`, never `note write` them (that replaces the whole section). Write the owned sections
  as plain lists that reference task ids like `(abc123)`, **never `- [ ]` checkboxes**
  (Obsidian Tasks would treat those as duplicate tasks).

## Routines

Each routine has its own file next to this one. Read the relevant file and follow it:

| When | Routine | File |
|---|---|---|
| Morning, or "plan my day" / "what should I focus on" | Morning plan | `routines/morning-plan.md` |
| End of day, or "shut down" / "wrap up the day" | Evening shutdown | `routines/shutdown.md` |
| Friday afternoon, or "weekly review" | Weekly review | `routines/weekly-review.md` |
| "Process my notes", "capture actions from…" | Meeting-notes capture | `routines/meeting-capture.md` |
| "Triage my inbox" / "clear the inbox"; step 2 of the weekly review | Inbox triage | `routines/triage-inbox.md` |
| Part of the morning plan, or "add meeting prep to my note" | Meeting context (`## Meetings`) | `routines/meeting-prep.md` |

A full brief on one meeting that isn't going into the note ("prep me for my 2pm") belongs to a
standalone meeting-prep skill if the user has one. Otherwise, brief them in chat using the same
sourcing rules as `routines/meeting-prep.md`.

`task-app capture` is not the meeting-capture routine — it's a blunter, mechanical fallback that
adds every `## Actions` bullet verbatim, no classification or dedup-by-meaning. Use
`meeting-capture.md`'s routine for "process my notes"; reach for `capture --dry-run` only as an
occasional safety net (e.g. "did I miss capturing anything?") to show the user what's sitting
untouched, and only actually add it with their OK.

For a quick "what's on my plate?", skip the full routine: `task-app review` (plain) plus
today's calendar, answered in a few lines.

## Natural-language capture

For "add: call the dentist tomorrow" or a rough note: work out the title (short, verb-first),
dates, project/area, goal, priority (normal unless it's clearly important or clearly
optional; see "The model"), waiting-on and estimate yourself, and call `task-app add` with
explicit flags. The CLI only guesses a date from the title when `add` gets no flags at all, so
any flag keeps the title verbatim. For a bare Inbox item with no other flags, pass `--literal`.
`add`/`edit` reject titles containing `[area:…]`, a task-app `--flag` or a Tasks emoji field
(`➕ 2026-10-12`); that means a flag or date got quoted into the title, so fix the command.

## Pulling in Gmail / Calendar / Slack

Use your own connectors; task-app has no sync module. Fetch the items (starred or labelled mail,
Slack messages with the agreed reaction), check `task-app list all --json` for a dedup tag
(`#gmail/<messageId>`, `#slack/<ts>`), and add new ones with a title you write and
`--tag gmail/<id>` (or `slack/<ts>`). They land in the Inbox unless one clearly belongs to an
existing project. This is capture-only: don't triage or reorganise existing tasks. If a connector
isn't available in this session, say so rather than skipping it silently.

## Calendar focus blocks

Only when the user says yes to specific proposed blocks: one event each, titled
`Focus: <task title>`, with the task id in the description. First check that the slot has no
`Focus:` event already.

## Vault layout

```
<tasks>/                  # usually Tasks/ or tasks/ (see the config)
  Inbox.md  Someday.md  Logbook.md  Goals.md
  Areas/<Name>.md
  Projects/<Name>.md      # frontmatter: area:, goal:
<vault>/YYYY-MM-DD.md     # daily notes
<vault>/**/*.md           # the user's meeting notes (template has ## Notes / ## Actions)
```
