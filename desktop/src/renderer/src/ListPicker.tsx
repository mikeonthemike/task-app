import { useState } from "react";
import type { ListId, ListInfo } from "../../shared/api";

interface Props {
  lists: ListInfo[];
  current: ListId;
  onPick: (id: ListId) => void;
  /** Creates a project (optionally under a goal); resolves to an error message, or null on success. */
  onCreateProject: (name: string, goal?: string) => Promise<string | null>;
}

const GROUPS: { kind: ListInfo["kind"]; heading: string | null }[] = [
  { kind: "view", heading: null },
  { kind: "goal", heading: "Goals" },
  { kind: "project", heading: "Projects" },
];

/** Drops down from the header title: every list, grouped like the TUI's order. Areas are left out: they stay on the data, not in navigation. */
export function ListPicker({ lists, current, onPick, onCreateProject }: Props) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [goal, setGoal] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const goals = lists.filter((l) => l.kind === "goal");

  const submit = async () => {
    if (!name.trim()) return;
    const e = await onCreateProject(name, goal || undefined);
    if (e) setErr(e);
  };

  return (
    <nav className="picker" aria-label="Lists">
      {GROUPS.map(({ kind, heading }) => {
        const items = lists.filter((l) => l.kind === kind);
        if (!items.length) return null;
        return (
          <div key={kind}>
            {heading && <h2>{heading}</h2>}
            <ul>
              {items.map((l) => (
                <li key={l.id}>
                  <button className={l.id === current ? "current" : undefined} aria-current={l.id === current} onClick={() => onPick(l.id)}>
                    <span>{l.label}</span>
                    {l.count ? <span className="count">{l.count}</span> : null}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
      <div className="new-project">
        {adding ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
          >
            <input
              autoFocus
              value={name}
              placeholder="Project name"
              onChange={(e) => {
                setName(e.target.value);
                setErr(null);
              }}
              onKeyDown={(e) => e.key === "Escape" && (e.stopPropagation(), setAdding(false))}
            />
            {goals.length > 0 && (
              <select value={goal} onChange={(e) => setGoal(e.target.value)} aria-label="Goal">
                <option value="">No goal</option>
                {goals.map((g) => (
                  <option key={g.id} value={g.label}>
                    {g.label}
                  </option>
                ))}
              </select>
            )}
            {err && <p className="sub">{err}</p>}
          </form>
        ) : (
          <button onClick={() => setAdding(true)}>+ New project</button>
        )}
      </div>
    </nav>
  );
}
