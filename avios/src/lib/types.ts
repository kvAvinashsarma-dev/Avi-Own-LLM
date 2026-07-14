export type WorkspaceId =
  | "command"
  | "activity"
  | "files"
  | "memory"
  | "system"
  | "settings";

export type StepStatus = "pending" | "running" | "completed" | "failed" | "skipped";

export interface RunStep {
  id: string;
  label: string;
  tool: string;
  status: StepStatus;
  detail?: string;
  startedAt?: number;
  endedAt?: number;
}

export type RunStatus =
  | "planning"
  | "awaiting-approval"
  | "executing"
  | "completed"
  | "failed"
  | "denied";

export type RunKind =
  | "conversation"
  | "diagnostics"
  | "memory-write"
  | "memory-clear"
  | "session-reset"
  | "help";

export interface ReportRow {
  label: string;
  value: string;
  state?: "ok" | "warn" | "bad";
}

export type RunResult =
  | { type: "text"; text: string; streaming: boolean }
  | { type: "report"; summary: string; rows: ReportRow[] }
  | { type: "memory"; entry: MemoryEntry }
  | { type: "notice"; text: string }
  | { type: "help"; commands: { command: string; description: string }[] };

export interface RunApproval {
  summary: string;
  actions: string[];
  destructive: boolean;
  decidedAt?: number;
  approved?: boolean;
}

export interface Run {
  id: string;
  kind: RunKind;
  title: string;
  command: string;
  status: RunStatus;
  steps: RunStep[];
  approval?: RunApproval;
  result?: RunResult;
  error?: string;
  createdAt: number;
  endedAt?: number;
  meta?: { tokens?: number; tokensPerSec?: number; model?: string };
}

export interface ActivityEntry {
  id: string;
  ts: number;
  command: string;
  title: string;
  kind: RunKind;
  status: RunStatus;
  durationMs: number;
}

export interface MemoryEntry {
  id: string;
  fact: string;
  createdAt: number;
  source: "command" | "workspace";
}

export type NoticeKind = "info" | "success" | "warning" | "error";

export interface Notice {
  id: string;
  kind: NoticeKind;
  title: string;
  body?: string;
  createdAt: number;
}

export interface RequestLogEntry {
  id: string;
  ts: number;
  method: string;
  path: string;
  status: number | null; // null = network failure
  ms: number;
}

export type EngineStatus = "checking" | "connected" | "offline";

export interface EngineState {
  status: EngineStatus;
  latencyMs?: number;
  assistant?: string;
  model?: string;
  creator?: string;
  lastChecked?: number;
}

export interface LatencySample {
  ts: number;
  ms: number | null; // null = failed probe
}

export interface OutputFile {
  id: string;
  name: string;
  createdAt: number;
  content: string;
}

export interface Settings {
  endpoint: string;
  temperature: number;
  topP: number;
  maxTokens: number;
}

export interface AppState {
  workspace: WorkspaceId;
  engine: EngineState;
  runs: Run[];
  activity: ActivityEntry[];
  memory: MemoryEntry[];
  toasts: Notice[];
  noticeLog: Notice[];
  requestLog: RequestLogEntry[];
  latencyHistory: LatencySample[];
  outputs: OutputFile[];
  settings: Settings;
  commandHistory: string[];
  shortcutsOpen: boolean;
  noticesOpen: boolean;
  bootedAt: number;
}
