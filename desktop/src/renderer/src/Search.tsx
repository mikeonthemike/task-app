import { useEffect, useMemo, useRef, useState } from "react";
import type { Snapshot, WidgetTask } from "../../shared/api";
import { searchTasks } from "../../shared/search";
import { SortableList } from "./SortableList";

interface Props {
  snap: Snapshot;
  query: string;
  onQuery: (q: string) => void;
  onClose: () => void;
  onError: (message: string) => void;
}

/** The search field for the header; focuses itself when it appears. */
export function SearchField({ query, onQuery, onClose }: Pick<Props, "query" | "onQuery" | "onClose">) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus(), []);
  return (
    <div className="search">
      <svg viewBox="0 0 16 16" aria-hidden="true">
        <circle cx="7" cy="7" r="4.5" />
        <path d="m10.5 10.5 3 3" />
      </svg>
      <input
        ref={input}
        value={query}
        placeholder="Search tasks, projects, priority…"
        aria-label="Search tasks"
        onChange={(e) => onQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            onClose();
          }
        }}
      />
      {query && (
        <button className="clear" aria-label="Clear search" onClick={() => onQuery("")}>
          ×
        </button>
      )}
    </div>
  );
}

/** Results across every list, best match first. */
export function SearchResults({ snap, query, onError }: Pick<Props, "snap" | "query" | "onError">) {
  const [all, setAll] = useState<WidgetTask[]>([]);
  // The snapshot changes on every vault write, so it also refreshes what can be found.
  useEffect(() => {
    let live = true;
    window.taskApp.getSearchable().then((t) => live && setAll(t));
    return () => {
      live = false;
    };
  }, [snap]);

  const results = useMemo(() => searchTasks(all, query), [all, query]);
  if (!query.trim()) return <p className="empty">Type to search every task, including Someday and the Logbook.</p>;
  if (!results.length) return <p className="empty">No tasks match “{query.trim()}”.</p>;
  return (
    <section>
      <h2>
        Results <span className="count">{results.length}</span>
      </h2>
      <SortableList tasks={results} today={snap.date} onError={onError} />
    </section>
  );
}
