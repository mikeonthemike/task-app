import assert from "node:assert/strict";
import { test } from "node:test";
import type { WidgetTask } from "../desktop/src/shared/api.ts";
import { searchTasks } from "../desktop/src/shared/search.ts";

const t = (id: string, title: string, o: Partial<WidgetTask> = {}): WidgetTask => ({
  id, title, project: null, area: null, goal: null, due: null, scheduled: null, priority: null,
  estimateMinutes: null, waitingOn: null, recurrence: null, focus: false, inbox: false, overdue: false, done: false, ...o,
});
const tasks = [
  t("1", "Draft homepage copy", { project: "Website", priority: "high" }),
  t("2", "Call the dentist", { area: "Personal" }),
  t("3", "Send CRM invoice", { project: "CRM", priority: "low" }),
  t("4", "Chase quote", { waitingOn: "Morgan" }),
];
const ids = (q: string) => searchTasks(tasks, q).map((x) => x.id);

test("matches titles, with typos and word prefixes", () => {
  assert.deepEqual(ids("homepge"), ["1"]);
  assert.deepEqual(ids("dent"), ["2"]);
  assert.deepEqual(ids("dentsit"), ["2"]);
});
test("matches project, area, waiting-on", () => {
  assert.deepEqual(ids("website"), ["1"]);
  assert.deepEqual(ids("personal"), ["2"]);
  assert.deepEqual(ids("morgan"), ["4"]);
});
test("every word must match; priority is a field", () => {
  assert.deepEqual(ids("crm invoice"), ["3"]);
  assert.deepEqual(ids("high"), ["1"]);
  assert.deepEqual(ids("crm high"), []);
  assert.deepEqual(ids("zzzz"), []);
  assert.deepEqual(ids("  "), []);
});
