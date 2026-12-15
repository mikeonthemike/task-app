import type { WidgetTask } from "./api";

/**
 * Fuzzy task search. The query is split on spaces and every word has to match somewhere
 * (title, project, area, goal, who it's waiting on, priority, repeat rule), so
 * "crm high" finds high-priority tasks in the CRM project. Words match as substrings, as
 * word prefixes, or with a typo or two ("homepge" finds "homepage"). Returns best first.
 */

const FIELD_WEIGHT = { title: 3, project: 2, area: 2, goal: 1.5, waiting: 1.5, priority: 2, other: 1 } as const;
type Field = keyof typeof FIELD_WEIGHT;

const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "");
const words = (s: string) => norm(s).split(/[^a-z0-9]+/).filter(Boolean);

/** Edit distance counting a swap of two neighbours as one edit; gives up past `max`. */
function distance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const d: number[][] = [];
  for (let i = 0; i <= a.length; i++) {
    d[i] = [i];
    for (let j = 1; j <= b.length; j++) d[i][j] = i === 0 ? j : 0;
  }
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

/** 0 = no match; higher is better. */
function scoreToken(token: string, text: string): number {
  const t = norm(text);
  if (!t) return 0;
  const ws = words(text);
  if (ws.includes(token)) return 100;
  if (ws.some((w) => w.startsWith(token))) return 80;
  if (token.length >= 2 && t.includes(token)) return 55;
  if (token.length >= 3) {
    const tolerance = token.length >= 7 ? 2 : token.length >= 4 ? 1 : 0;
    if (tolerance) {
      let best = Infinity;
      for (const w of ws) {
        best = Math.min(best, distance(token, w, tolerance), distance(token, w.slice(0, token.length), tolerance));
      }
      if (best <= tolerance) return 45 - best * 10;
    }
    // Letters in order, e.g. "hmpg" → "homepage": last resort, weak.
    if (token.length >= 3) {
      let at = 0;
      for (const c of token) {
        at = t.indexOf(c, at) + 1;
        if (!at) return 0;
      }
      return 15;
    }
  }
  return 0;
}

function fields(t: WidgetTask): { field: Field; text: string }[] {
  const out: { field: Field; text: string }[] = [{ field: "title", text: t.title }];
  if (t.project) out.push({ field: "project", text: t.project });
  if (t.area) out.push({ field: "area", text: t.area });
  if (t.goal) out.push({ field: "goal", text: t.goal });
  if (t.waitingOn !== null) out.push({ field: "waiting", text: `waiting ${t.waitingOn}` });
  out.push({ field: "priority", text: t.priority ?? "normal" });
  if (t.inbox) out.push({ field: "other", text: "inbox" });
  if (t.focus) out.push({ field: "other", text: "focus top" });
  if (t.overdue) out.push({ field: "other", text: "overdue" });
  if (t.recurrence) out.push({ field: "other", text: `repeat ${t.recurrence}` });
  return out;
}

export function scoreTask(t: WidgetTask, tokens: string[]): number {
  const fs = fields(t);
  let total = 0;
  for (const token of tokens) {
    let best = 0;
    for (const { field, text } of fs) {
      let s = scoreToken(token, text);
      // Priority is a closed vocabulary: don't let typos or loose letters turn "low" into something else.
      if (field === "priority" && s < 80) s = 0;
      best = Math.max(best, s * FIELD_WEIGHT[field]);
    }
    if (!best) return 0;
    total += best;
  }
  return total;
}

export function searchTasks(tasks: WidgetTask[], query: string): WidgetTask[] {
  const tokens = words(query);
  if (!tokens.length) return [];
  return tasks
    .map((task, i) => ({ task, i, score: scoreTask(task, tokens) }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score || Number(a.task.done) - Number(b.task.done) || a.i - b.i)
    .map((r) => r.task);
}
