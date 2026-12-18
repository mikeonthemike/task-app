import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ListInfo, MoveDest, Priority, TaskPatch, WidgetTask } from "../../shared/api";
import { addDays, nextWeekday, relativeDate } from "./format";

export interface MenuTarget {
  task: WidgetTask;
  x: number;
  y: number;
}

/** Rows call this on right-click; the Popover owns the one open menu. */
export const TaskMenuContext = createContext<(target: MenuTarget) => void>(() => {});
export const useTaskMenu = () => useContext(TaskMenuContext);

const MENU_W = 200;
const EDGE = 6;

/** Where each section files a task; the Inbox is "no project, no area". */
function destOf(l: ListInfo): MoveDest | null {
  if (l.kind === "project") return { project: l.id.slice("project:".length) };
  if (l.kind === "area") return { area: l.id.slice("area:".length) };
  if (l.id === "inbox") return {};
  if (l.id === "someday") return { someday: true };
  return null;
}

function isCurrent(t: WidgetTask, l: ListInfo): boolean {
  if (l.kind === "project") return t.project === l.id.slice("project:".length);
  if (l.kind === "area") return !t.project && t.area === l.id.slice("area:".length);
  return false;
}

type DateField = "scheduled" | "due";

/** Same emoji the Tasks plugin writes; normal has none. */
const PRIORITIES: { value: Priority | null; label: string; mark: string }[] = [
  { value: "highest", label: "Highest", mark: "🔺" },
  { value: "high", label: "High", mark: "⏫" },
  { value: "medium", label: "Medium", mark: "🔼" },
  { value: null, label: "Normal", mark: "" },
  { value: "low", label: "Low", mark: "🔽" },
  { value: "lowest", label: "Lowest", mark: "⏬" },
];

/** Mirrors MAX_FOCUS in src/core/meta.ts. */
const MAX_FOCUS = 3;

interface Props {
  target: MenuTarget;
  lists: ListInfo[];
  /** Today's current top 3, so a full one can offer a swap. */
  focus: WidgetTask[];
  today: string;
  onClose: () => void;
  onError: (message: string) => void;
}

/** Right-click menu for a task: Move, Set date and Set priority, each opening its own list. */
export function TaskMenu({ target, lists, focus, today, onClose, onError }: Props) {
  const [step, setStep] = useState<"actions" | "sections" | "date" | "priority" | "swap" | "followup" | "newproject">("actions");
  const { task } = target;
  // Edit the date the task already uses: its due date if it has one, otherwise when it starts.
  const [field, setField] = useState<DateField>(task.due ? "due" : "scheduled");
  const [picked, setPicked] = useState("");
  const [followText, setFollowText] = useState("");
  const [projectName, setProjectName] = useState("");
  const [projectError, setProjectError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      if (step !== "actions") setStep("actions");
      else onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [step, onClose]);

  async function move(dest: MoveDest) {
    onClose();
    const r = await window.taskApp.move(task.id, dest);
    if (!r.ok) onError(r.error ?? "Couldn't move that task.");
  }

  async function setFocus(on: boolean, replace?: string) {
    onClose();
    const r = await window.taskApp.setFocus(task.id, on, replace);
    if (!r.ok) onError(r.error ?? "Couldn't change your top 3.");
  }

  async function followUp(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const text = followText.trim();
    if (!text) return;
    onClose();
    const r = await window.taskApp.followUp(task.id, text);
    if (!r.ok) onError(r.error ?? "Couldn't create that follow-up.");
  }

  /** Creates the project, then files this task in it. A failed create (e.g. a duplicate name) stays in the form. */
  async function newProject(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const name = projectName.trim().replace(/\s+/g, " ");
    if (!name) return;
    const created = await window.taskApp.createProject(name);
    if (!created.ok) return setProjectError(created.error ?? "Couldn't create that project.");
    onClose();
    const r = await window.taskApp.move(task.id, { project: name });
    if (!r.ok) onError(r.error ?? "Created the project, but couldn't move the task.");
  }

  async function edit(patch: TaskPatch) {
    onClose();
    const r = await window.taskApp.edit(task.id, patch);
    if (!r.ok) onError(r.error ?? "Couldn't update that task.");
  }

  const current = task[field];
  const other = field === "due" ? task.scheduled : task.due;
  // A repeating task counts from its date, so it can't lose its last one.
  const canClear = !!current && !(task.recurrence && !other);
  const dateChoices = [
    { label: "Today", date: today, hint: false },
    { label: "Tomorrow", date: addDays(today, 1), hint: false },
    { label: "This weekend", date: nextWeekday(addDays(today, -1), 6), hint: true },
    { label: "Next week", date: nextWeekday(today, 1), hint: true },
  ];

  const sections = lists.flatMap((l) => {
    const dest = destOf(l);
    return dest ? [{ l, dest }] : [];
  });
  const groups = [
    { heading: null, items: sections.filter((s) => s.l.kind === "view") },
    { heading: "Projects", items: sections.filter((s) => s.l.kind === "project") },
    { heading: "Areas", items: sections.filter((s) => s.l.kind === "area") },
  ];

  const left = Math.max(EDGE, Math.min(target.x, window.innerWidth - MENU_W - EDGE));
  // Open where you clicked, but slide up as far as needed to fit (measured, since each step differs in height).
  const menuRef = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(0);
  useLayoutEffect(() => setHeight(menuRef.current?.scrollHeight ?? 0), [step, field]);
  const maxHeight = window.innerHeight - 2 * EDGE;
  const top = Math.max(EDGE, Math.min(target.y, window.innerHeight - EDGE - Math.min(height, maxHeight)));

  return (
    <>
      <div
        className="menu-backdrop"
        onMouseDown={onClose}
        onContextMenu={(e) => {
          e.preventDefault();
          onClose();
        }}
      />
      <div ref={menuRef} className="menu" role="menu" style={{ left, top, width: MENU_W, maxHeight }}>
        {step !== "actions" && (
          <button role="menuitem" className="menu-back" onClick={() => setStep("actions")}>
            <span aria-hidden="true">‹</span>
            <span>Back</span>
          </button>
        )}
        {step === "actions" && (
          <>
            {!task.done && (
              <button
                role="menuitem"
                onClick={() => (task.focus ? setFocus(false) : focus.length < MAX_FOCUS ? setFocus(true) : setStep("swap"))}
              >
                <span>{task.focus ? "Remove from top 3" : focus.length < MAX_FOCUS ? "Add to top 3" : "Swap into top 3"}</span>
                {!task.focus && focus.length >= MAX_FOCUS && <span aria-hidden="true">›</span>}
              </button>
            )}
            <button role="menuitem" onClick={() => setStep("followup")}>
              <span>Create follow-up</span>
              <span aria-hidden="true">›</span>
            </button>
            <button role="menuitem" onClick={() => setStep("sections")}>
              <span>Move</span>
              <span aria-hidden="true">›</span>
            </button>
            <button role="menuitem" onClick={() => setStep("date")}>
              <span>Set date</span>
              <span aria-hidden="true">›</span>
            </button>
            <button role="menuitem" onClick={() => setStep("priority")}>
              <span>Set priority</span>
              <span aria-hidden="true">›</span>
            </button>
          </>
        )}
        {step === "date" && (
          <>
            <div className="menu-segments" role="group" aria-label="Which date">
              {(["scheduled", "due"] as const).map((f) => (
                <button key={f} aria-pressed={field === f} className={field === f ? "on" : undefined} onClick={() => setField(f)}>
                  {f === "scheduled" ? "When" : "Due"}
                </button>
              ))}
            </div>
            {current && <div className="menu-title">{`${field === "due" ? "Due" : "Starts"} ${relativeDate(current, today)}`}</div>}
            {dateChoices.map(({ label, date, hint }) => (
              <button key={label} role="menuitem" disabled={date === current} onClick={() => edit({ [field]: date })}>
                <span>{label}</span>
                <span className="menu-hint">{date === current ? "✓" : hint ? relativeDate(date, today) : ""}</span>
              </button>
            ))}
            <form
              className="menu-date"
              onSubmit={(e) => {
                e.preventDefault();
                if (picked) edit({ [field]: picked });
              }}
            >
              <input type="date" aria-label="Pick a date" value={picked || current || ""} onChange={(e) => setPicked(e.target.value)} />
              <button type="submit" disabled={!picked || picked === current}>
                Set
              </button>
            </form>
            <button
              role="menuitem"
              disabled={!canClear}
              title={current && !canClear ? "A repeating task needs a date to count from." : undefined}
              onClick={() => edit({ [field]: null })}
            >
              <span>{field === "due" ? "No due date" : "No start date"}</span>
            </button>
          </>
        )}
        {step === "priority" && (
          <>
            <div className="menu-title">Priority (importance)</div>
            {PRIORITIES.map(({ value, label, mark }) => {
              const here = (task.priority ?? null) === value;
              return (
                <button key={label} role="menuitem" disabled={here} onClick={() => edit({ priority: value })}>
                  <span>
                    <span className="menu-mark" aria-hidden="true">
                      {mark}
                    </span>
                    {label}
                  </span>
                  {here && <span aria-hidden="true">✓</span>}
                </button>
              );
            })}
          </>
        )}
        {step === "followup" && (
          <>
            <div className="menu-title">Follow-up to “{task.title}”</div>
            <form className="menu-follow" onSubmit={followUp}>
              <input
                autoFocus
                aria-label="Follow-up task"
                placeholder="e.g. chase on Friday"
                value={followText}
                onChange={(e) => setFollowText(e.target.value)}
              />
              <button type="submit" disabled={!followText.trim()}>
                Add
              </button>
            </form>
          </>
        )}
        {step === "newproject" && (
          <>
            <div className="menu-title">Move “{task.title}” to a new project</div>
            <form className="menu-follow" onSubmit={newProject}>
              <input
                autoFocus
                aria-label="Project name"
                placeholder="Project name"
                value={projectName}
                onChange={(e) => {
                  setProjectName(e.target.value);
                  setProjectError(null);
                }}
              />
              <button type="submit" disabled={!projectName.trim()}>
                Add
              </button>
            </form>
            {projectError && <div className="menu-title">{projectError}</div>}
          </>
        )}
        {step === "swap" && (
          <>
            <div className="menu-title">Swap out which?</div>
            {focus.map((f) => (
              <button key={f.id} role="menuitem" className="menu-task" title={f.title} onClick={() => setFocus(true, f.id)}>
                <span>{f.title}</span>
              </button>
            ))}
          </>
        )}
        {step === "sections" && (
          <>
            <div className="menu-title">Move to…</div>
            {groups.map(
              (g) =>
                (g.items.length > 0 || g.heading === "Projects") && (
                  <div key={g.heading ?? "views"}>
                    {g.heading && <h2>{g.heading}</h2>}
                    {g.items.map(({ l, dest }) => {
                      const here = isCurrent(task, l);
                      return (
                        <button key={l.id} role="menuitem" disabled={here} onClick={() => move(dest)}>
                          <span>{l.label}</span>
                          {here && <span aria-hidden="true">✓</span>}
                        </button>
                      );
                    })}
                    {g.heading === "Projects" && (
                      <button role="menuitem" onClick={() => setStep("newproject")}>
                        <span>+ New project…</span>
                        <span aria-hidden="true">›</span>
                      </button>
                    )}
                  </div>
                ),
            )}
          </>
        )}
      </div>
    </>
  );
}
