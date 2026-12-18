/** What the main process sends every window. Plain JSON, rebuilt on every vault change. */
export interface WidgetTask {
  id: string;
  title: string;
  project: string | null;
  area: string | null;
  /** The goal it serves: its own #goal/ tag, else its project's. */
  goal: string | null;
  due: string | null;
  scheduled: string | null;
  priority: string | null;
  estimateMinutes: number | null;
  waitingOn: string | null;
  /** The 🔁 rule, e.g. "every monday". */
  recurrence: string | null;
  focus: boolean;
  /** Unfiled: sitting in Inbox.md with no project or area yet. */
  inbox: boolean;
  overdue: boolean;
  done: boolean;
}

/** The TUI's lists, plus "all" (every open task outside Someday, grouped by project/area). */
export type ListId =
  | "today"
  | "all"
  | "inbox"
  | "waiting"
  | "upcoming"
  | "anytime"
  | "someday"
  | "logbook"
  | `project:${string}`
  | `area:${string}`
  | `goal:${string}`;

export interface ListInfo {
  id: ListId;
  label: string;
  kind: "view" | "goal" | "project" | "area";
  /** Open tasks in it; null where a count isn't meaningful (Logbook). */
  count: number | null;
}

export interface Snapshot {
  date: string;
  /** Open #focus tasks: the top 3 Claude proposed and the user confirmed. Read-only here. */
  focus: WidgetTask[];
  /**
   * When nothing is tagged #focus yet: the top 3 today's `## Plan` proposes, still waiting for
   * the user's "confirm" to Claude. Shown as proposed; the widget never sets focus itself.
   */
  proposed: WidgetTask[];
  /** Today and overdue, minus focus and follow-ups. Overdue first. */
  today: WidgetTask[];
  /** Waiting-on items whose follow-up date has arrived. */
  followUps: WidgetTask[];
  doneToday: WidgetTask[];
  inboxCount: number;
  /** Body of today's `## Plan` in the daily note, if written. */
  plan: string | null;
  /** Every list the popover can switch to, in TUI order. */
  lists: ListInfo[];
  pillVisible: boolean;
  /** Set when the vault or config can't be read; everything else is empty then. */
  error: string | null;
}

/** The Eisenhower popout's lists, sorted as `Tasks/Eisenhower.md` sorts them (see src/core/eisenhower.ts). */
export interface Matrix {
  doNow: WidgetTask[];
  schedule: WidgetTask[];
  delegate: WidgetTask[];
  question: WidgetTask[];
  waiting: WidgetTask[];
}

export interface Result {
  ok: boolean;
  error?: string;
}

/** Where a task can be filed: exactly one of these, or none for the Inbox. */
export interface MoveDest {
  project?: string;
  area?: string;
  someday?: boolean;
}

export type Priority = "highest" | "high" | "medium" | "low" | "lowest";

/** In-place fields the widget can change; null clears (priority null = normal). */
export interface TaskPatch {
  scheduled?: string | null;
  due?: string | null;
  priority?: Priority | null;
}

export interface CapturePreview {
  title: string;
  scheduled: string | null;
  due: string | null;
  recurrence: string | null;
  /** Set when a date in the text was left in the title (e.g. one that would jump to next year). */
  warning: string | null;
}

export interface TaskAppApi {
  getSnapshot(): Promise<Snapshot>;
  getList(id: ListId): Promise<WidgetTask[]>;
  getMatrix(): Promise<Matrix>;
  /** Every task worth finding: open, Someday and recent Logbook. Filtering happens in the widget. */
  getSearchable(): Promise<WidgetTask[]>;
  onSnapshot(cb: (s: Snapshot) => void): () => void;
  complete(id: string): Promise<Result>;
  uncomplete(id: string): Promise<Result>;
  move(id: string, dest: MoveDest): Promise<Result>;
  edit(id: string, patch: TaskPatch): Promise<Result>;
  /** Add a task to today's top 3, or take it out. When the top 3 is full, `replace` is the focus task it takes the place of. */
  setFocus(id: string, on: boolean, replace?: string): Promise<Result>;
  /** Save a manual order for one list or group (`key` from the snapshot's order keys); `ids` top to bottom. */
  /** Create a new task from `text` (dates parsed as in quick capture), filed beside `id` and linked back to it. */
  followUp(id: string, text: string): Promise<Result>;
  setOrder(key: string, ids: string[]): Promise<Result>;
  /** Create an empty project file; `goal` (a goal name) links it. */
  createProject(name: string, goal?: string): Promise<Result>;
  capture(text: string): Promise<Result>;
  previewCapture(text: string): Promise<CapturePreview>;
  openTask(id: string): Promise<void>;
  openDailyNote(): Promise<void>;
  togglePill(): Promise<void>;
  openMatrix(): Promise<void>;
  hideWindow(): void;
  /** Fired each time the capture window is summoned, so it can clear and refocus. */
  onCaptureReset(cb: () => void): () => void;
}

declare global {
  interface Window {
    taskApp: TaskAppApi;
  }
}
