import { useSyncExternalStore } from "react";
import type {
  ActivityEntry,
  AppState,
  LatencySample,
  MemoryEntry,
  Notice,
  NoticeKind,
  OutputFile,
  RequestLogEntry,
  Run,
  Settings,
  WorkspaceId,
} from "./types";
import { uid } from "./format";

const LS = {
  memory: "avios.memory.v1",
  activity: "avios.activity.v1",
  settings: "avios.settings.v1",
  outputs: "avios.outputs.v1",
};

const DEFAULT_SETTINGS: Settings = {
  endpoint: "/api",
  temperature: 0.7,
  topP: 0.8,
  maxTokens: 1024,
};

function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function persist(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage quota or privacy mode; the UI keeps working in-memory.
  }
}

let state: AppState = {
  workspace: "command",
  engine: { status: "checking" },
  runs: [],
  activity: load<ActivityEntry[]>(LS.activity, []),
  memory: load<MemoryEntry[]>(LS.memory, []),
  toasts: [],
  noticeLog: [],
  requestLog: [],
  latencyHistory: [],
  outputs: load<OutputFile[]>(LS.outputs, []),
  settings: { ...DEFAULT_SETTINGS, ...load<Partial<Settings>>(LS.settings, {}) },
  commandHistory: [],
  shortcutsOpen: false,
  noticesOpen: false,
  bootedAt: Date.now(),
};

const listeners = new Set<() => void>();

export function getState(): AppState {
  return state;
}

if (import.meta.env.DEV) {
  (window as unknown as Record<string, unknown>).__aviosGetState = getState;
}

export function setState(
  patch: Partial<AppState> | ((s: AppState) => Partial<AppState>)
): void {
  const next = typeof patch === "function" ? patch(state) : patch;
  state = { ...state, ...next };
  for (const l of listeners) l();
}

function subscribe(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useApp(): AppState {
  return useSyncExternalStore(subscribe, getState);
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

export function setWorkspace(workspace: WorkspaceId): void {
  setState({ workspace, noticesOpen: false });
}

export function appendRun(run: Run): void {
  setState((s) => ({ runs: [...s.runs, run] }));
}

export function updateRun(id: string, mutate: (run: Run) => Run): void {
  setState((s) => ({
    runs: s.runs.map((r) => (r.id === id ? mutate(r) : r)),
  }));
}

export function recordActivity(entry: ActivityEntry): void {
  setState((s) => {
    const activity = [entry, ...s.activity].slice(0, 200);
    persist(LS.activity, activity);
    return { activity };
  });
}

export function clearActivity(): void {
  persist(LS.activity, []);
  setState({ activity: [] });
}

export function addMemory(fact: string, source: MemoryEntry["source"]): MemoryEntry {
  const entry: MemoryEntry = { id: uid(), fact, createdAt: Date.now(), source };
  setState((s) => {
    const memory = [entry, ...s.memory];
    persist(LS.memory, memory);
    return { memory };
  });
  return entry;
}

export function removeMemory(id: string): void {
  setState((s) => {
    const memory = s.memory.filter((m) => m.id !== id);
    persist(LS.memory, memory);
    return { memory };
  });
}

export function clearMemory(): void {
  persist(LS.memory, []);
  setState({ memory: [] });
}

export function readMemoryBack(id: string): MemoryEntry | undefined {
  const stored = load<MemoryEntry[]>(LS.memory, []);
  return stored.find((m) => m.id === id);
}

export function notify(kind: NoticeKind, title: string, body?: string): void {
  const notice: Notice = { id: uid(), kind, title, body, createdAt: Date.now() };
  setState((s) => ({
    toasts: [...s.toasts, notice].slice(-4),
    noticeLog: [notice, ...s.noticeLog].slice(0, 50),
  }));
}

export function dismissToast(id: string): void {
  setState((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
}

export function logRequest(entry: Omit<RequestLogEntry, "id">): void {
  setState((s) => ({
    requestLog: [{ id: uid(), ...entry }, ...s.requestLog].slice(0, 100),
  }));
}

export function pushLatencySample(sample: LatencySample): void {
  setState((s) => ({
    latencyHistory: [...s.latencyHistory, sample].slice(-90),
  }));
}

export function saveSettings(patch: Partial<Settings>): void {
  setState((s) => {
    const settings = { ...s.settings, ...patch };
    persist(LS.settings, settings);
    return { settings };
  });
}

export function resetSettings(): void {
  persist(LS.settings, DEFAULT_SETTINGS);
  setState({ settings: { ...DEFAULT_SETTINGS } });
}

export function addOutputFile(name: string, content: string): OutputFile {
  const file: OutputFile = { id: uid(), name, createdAt: Date.now(), content };
  setState((s) => {
    const outputs = [file, ...s.outputs].slice(0, 40);
    persist(LS.outputs, outputs);
    return { outputs };
  });
  return file;
}

export function removeOutputFile(id: string): void {
  setState((s) => {
    const outputs = s.outputs.filter((f) => f.id !== id);
    persist(LS.outputs, outputs);
    return { outputs };
  });
}

export function pushCommandHistory(command: string): void {
  setState((s) => ({
    commandHistory: [command, ...s.commandHistory.filter((c) => c !== command)].slice(0, 50),
  }));
}
