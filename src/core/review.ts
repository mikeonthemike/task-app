import type { AppConfig } from "../config.js";
import { checkVault } from "./doctor.js";
import { taskJson } from "./json.js";
import { estimateMinutes, waitingOn } from "./meta.js";
import { scanNotes, unprocessedNotes } from "./notes.js";
import type { TaskStore } from "./store.js";
import type { Task } from "./task.js";
import { addDays, daysBetween, todayStr } from "./task.js";

export const INBOX_STALE_DAYS = 3;
export const TASK_STALE_DAYS = 21;
export const DUE_SOON_DAYS = 7;
export const SCHEDULED_STALE_DAYS = 7;
export const PROJECT_QUIET_DAYS = 21;
const RECENT_DAYS = 7;

/**
 * When a group of tasks (a project's, or a goal's) last moved: the latest ➕ created or ✅ done
 * date among them. Done tasks count because a swept Logbook entry keeps its #project tag. Written
 * dates only, never file times. `quiet` needs open work (`hasOpen`) that's gone `PROJECT_QUIET_DAYS`
 * or more without activity; with no dated task at all the answer is unknown, so not quiet.
 */
export function activityOf(tasks: Task[], hasOpen: boolean, today: string) {
  let last: string | null = null;
  for (const t of tasks) {
    for (const d of [t.created, t.doneDate]) if (d && (!last || d > last)) last = d;
  }
  const quietDays = last ? daysBetween(last, today) : null;
  return { lastActivity: last, quietDays, quiet: hasOpen && quietDays !== null && quietDays >= PROJECT_QUIET_DAYS };
}

/**
 * Open tasks whose urgency signals disagree: the ⏳ scheduled date has passed, so Today and
 * `overdue` count them as late, but there's no 📅 due date, so the Eisenhower matrix (and its
 * vault query note) calls them not urgent. That split is deliberate; these usually mean a date was
 * set arbitrarily and then overtaken, so the fix is a human decision (real due date, new scheduled
 * date, or no date), never an automatic one. Waiting-on items are left out because their ⏳ is the
 * follow-up date, and so is Someday. Oldest first; `stale` once SCHEDULED_STALE_DAYS have passed.
 */
export function scheduledPastNoDue(tasks: Task[], today: string): { task: Task; daysPast: number; stale: boolean }[] {
  return tasks
    .filter((t) => !t.done && !t.someday && waitingOn(t) === null && !t.due && t.scheduled && t.scheduled < today)
    .sort((a, b) => a.scheduled!.localeCompare(b.scheduled!))
    .map((task) => {
      const daysPast = daysBetween(task.scheduled!, today);
      return { task, daysPast, stale: daysPast >= SCHEDULED_STALE_DAYS };
    });
}

/**
 * Everything the morning plan, shutdown and weekly review need to reason about, in one
 * read. Pure data — deciding what it means is the planner's (Claude's) job.
 */
export function buildReview(config: AppConfig, store: TaskStore, today = todayStr()) {
  const json = (t: Task) => taskJson(t, store);
  const all = store.all();
  const open = all.filter((t) => !t.done);
  const recentlyDone = all.filter((t) => t.done && t.doneDate && daysBetween(t.doneDate, today) < RECENT_DAYS);
  const age = (t: Task) => (t.created ? daysBetween(t.created, today) : null);
  const minutes = (ts: Task[]) => ts.reduce((sum, t) => sum + (estimateMinutes(t) ?? 0), 0);

  const focus = store.focus();
  const todayTasks = store.today();
  const waiting = store.waiting();

  // Only notes dated in the last RECENT_DAYS can qualify, so the mtime pre-filter (which skips
  // reading older files) never drops one: a copy or sync only ever makes a file's mtime newer.
  const notesUnprocessed = unprocessedNotes(
    scanNotes(config, all, { since: addDays(today, -(RECENT_DAYS - 1)) }),
    today,
    RECENT_DAYS,
  );

  const projectNames = store.projects();
  const projects = projectNames.map((name) => {
    const openHere = open.filter((t) => t.project === name);
    return {
      name,
      goal: store.projectGoal(name),
      open: openHere.length,
      doneLast7: recentlyDone.filter((t) => t.project === name).length,
      ...activityOf(all.filter((t) => t.project === name), openHere.some((t) => !t.someday), today),
      /** No open tasks, so nothing moves it forward. */
      noNextAction: openHere.filter((t) => !t.someday).length === 0,
    };
  });

  const goals = store.goals().map((g) => {
    const openHere = open.filter((t) => store.goalOf(t) === g.name && !t.someday);
    return {
      name: g.name,
      description: g.description,
      projects: projects.filter((p) => p.goal?.toLowerCase() === g.name.toLowerCase()).map((p) => p.name),
      open: openHere.length,
      focusToday: focus.filter((t) => store.goalOf(t) === g.name).length,
      doneLast7: recentlyDone.filter((t) => store.goalOf(t) === g.name).length,
      ...activityOf(all.filter((t) => store.goalOf(t) === g.name), openHere.length > 0, today),
      /** Nothing open serves this goal at all. */
      noActiveTask: openHere.length === 0,
    };
  });

  return {
    date: today,
    horizon: store.horizon(),
    daysToHorizon: store.horizon() ? daysBetween(today, store.horizon()!) : null,
    counts: {
      open: open.length,
      inbox: store.inbox().length,
      today: todayTasks.length,
      overdue: store.overdue().length,
      focus: focus.length,
      waiting: waiting.length,
      notesUnprocessed: notesUnprocessed.length,
      doneLast7: recentlyDone.length,
      doneToday: all.filter((t) => t.done && t.doneDate === today).length,
    },
    focus: focus.map(json),
    today: todayTasks.map(json),
    overdue: store.overdue().map(json),
    dueSoon: open
      .filter((t) => t.due && t.due > today && t.due <= addDays(today, DUE_SOON_DAYS))
      .sort((a, b) => a.due!.localeCompare(b.due!))
      .map(json),
    inbox: store.inbox().map((t) => ({ ...json(t), ageDays: age(t), stale: (age(t) ?? 0) >= INBOX_STALE_DAYS })),
    waiting: {
      followUpDue: waiting.filter((t) => t.scheduled && t.scheduled <= today).map(json),
      noFollowUpDate: waiting.filter((t) => !t.scheduled).map(json),
      later: waiting.filter((t) => t.scheduled && t.scheduled > today).map(json),
    },
    /** Recent notes with open ## Actions and no task captured from them yet: exactly what `capture` would add. */
    notesUnprocessed,
    goals,
    projects,
    /** Open, dated-or-filed work that isn't linked to any goal (excludes Inbox and Someday). */
    unlinked: open.filter((t) => !t.someday && !store.goalOf(t) && (t.project || t.area)).map(json),
    /** Open for a while with no dates and no focus — candidates to schedule, drop or move to Someday. */
    stale: open
      .filter((t) => !t.someday && !t.scheduled && !t.due && (age(t) ?? 0) >= TASK_STALE_DAYS)
      .map((t) => ({ ...json(t), ageDays: age(t) })),
    /** Overdue by ⏳ only (no 📅), so not urgent in the matrix: ask whether each needs a real date. */
    scheduledPastNoDue: scheduledPastNoDue(open, today).map(({ task, ...rest }) => ({ ...json(task), ...rest })),
    estimates: {
      focusMinutes: minutes(focus),
      todayMinutes: minutes(todayTasks),
      unestimatedToday: todayTasks.filter((t) => estimateMinutes(t) === null).map((t) => t.id),
    },
    doneToday: all.filter((t) => t.done && t.doneDate === today).map(json),
    recentlyDone: recentlyDone.map(json),
    vaultIssues: checkVault(config),
  };
}
