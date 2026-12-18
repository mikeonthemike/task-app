import { contextBridge, ipcRenderer, type IpcRendererEvent } from "electron";
import type { Snapshot, TaskAppApi } from "../shared/api.js";

// The renderer is sandboxed; this is the whole surface it gets.
const api: TaskAppApi = {
  getSnapshot: () => ipcRenderer.invoke("snapshot:get"),
  getList: (id) => ipcRenderer.invoke("list:get", id),
  getSearchable: () => ipcRenderer.invoke("search:all"),
  getMatrix: () => ipcRenderer.invoke("matrix:get"),
  onSnapshot: (cb) => {
    const listener = (_e: IpcRendererEvent, s: Snapshot) => cb(s);
    ipcRenderer.on("snapshot", listener);
    return () => ipcRenderer.removeListener("snapshot", listener);
  },
  complete: (id) => ipcRenderer.invoke("task:complete", id),
  uncomplete: (id) => ipcRenderer.invoke("task:uncomplete", id),
  move: (id, dest) => ipcRenderer.invoke("task:move", id, dest),
  edit: (id, patch) => ipcRenderer.invoke("task:edit", id, patch),
  setFocus: (id, on, replace) => ipcRenderer.invoke("task:focus", id, on, replace),
  createProject: (name, goal) => ipcRenderer.invoke("project:create", name, goal),
  followUp: (id, text) => ipcRenderer.invoke("task:followUp", id, text),
  setOrder: (key, ids) => ipcRenderer.invoke("order:set", key, ids),
  capture: (text) => ipcRenderer.invoke("capture:add", text),
  previewCapture: (text) => ipcRenderer.invoke("capture:preview", text),
  openTask: (id) => ipcRenderer.invoke("open:task", id),
  openDailyNote: () => ipcRenderer.invoke("open:dailyNote"),
  togglePill: () => ipcRenderer.invoke("pill:toggle"),
  openMatrix: () => ipcRenderer.invoke("matrix:open"),
  hideWindow: () => ipcRenderer.send("window:hide"),
  onCaptureReset: (cb) => {
    const listener = () => cb();
    ipcRenderer.on("capture:reset", listener);
    return () => ipcRenderer.removeListener("capture:reset", listener);
  },
};

contextBridge.exposeInMainWorld("taskApp", api);
