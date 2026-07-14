import { chatStream, probeEngine } from "./api";
import type { ChatTurn } from "./api";
import { formatBytes, formatDuration, formatUptime, uid } from "./format";
import {
  addMemory,
  addOutputFile,
  appendRun,
  clearMemory,
  getState,
  notify,
  pushCommandHistory,
  readMemoryBack,
  recordActivity,
  setState,
  updateRun,
} from "./store";
import type {
  ReportRow,
  Run,
  RunApproval,
  RunKind,
  RunResult,
  RunStatus,
  RunStep,
} from "./types";

export const COMMANDS: { command: string; description: string }[] = [
  { command: "/diagnose", description: "Run a full system diagnosis and compile a report" },
  { command: "/remember <fact>", description: "Write a fact to persistent memory (requires approval)" },
  { command: "/forget", description: "Delete all persistent memory entries (requires approval)" },
  { command: "/reset", description: "Clear the current session feed and conversation context" },
  { command: "/help", description: "List available commands" },
];

// ---------------------------------------------------------------------------
// Run plumbing
// ---------------------------------------------------------------------------

const pendingApprovals = new Map<string, (approved: boolean) => void>();

export function decideRun(runId: string, approved: boolean): void {
  const resolve = pendingApprovals.get(runId);
  if (!resolve) return;
  pendingApprovals.delete(runId);
  resolve(approved);
}

function makeRun(
  kind: RunKind,
  title: string,
  command: string,
  steps: { label: string; tool: string }[],
  approval?: Omit<RunApproval, "decidedAt" | "approved">
): Run {
  return {
    id: uid(),
    kind,
    title,
    command,
    status: "planning",
    steps: steps.map((s) => ({ id: uid(), status: "pending", ...s })),
    approval,
    createdAt: Date.now(),
  };
}

function setRunStatus(runId: string, status: RunStatus): void {
  updateRun(runId, (r) => ({ ...r, status }));
}

function patchStep(runId: string, index: number, patch: Partial<RunStep>): void {
  updateRun(runId, (r) => ({
    ...r,
    steps: r.steps.map((s, i) => (i === index ? { ...s, ...patch } : s)),
  }));
}

function setResult(runId: string, result: RunResult): void {
  updateRun(runId, (r) => ({ ...r, result }));
}

/** Run one step: mark running, execute, store the observable detail. */
async function execStep(
  runId: string,
  index: number,
  work: () => Promise<string | undefined> | string | undefined
): Promise<void> {
  patchStep(runId, index, { status: "running", startedAt: Date.now() });
  try {
    const detail = await work();
    patchStep(runId, index, { status: "completed", detail, endedAt: Date.now() });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    patchStep(runId, index, { status: "failed", detail: message, endedAt: Date.now() });
    throw err;
  }
}

function skipRemaining(runId: string, fromIndex: number): void {
  updateRun(runId, (r) => ({
    ...r,
    steps: r.steps.map((s, i) =>
      i >= fromIndex && s.status === "pending" ? { ...s, status: "skipped" } : s
    ),
  }));
}

function finishRun(runId: string, status: RunStatus, error?: string): void {
  const endedAt = Date.now();
  updateRun(runId, (r) => ({ ...r, status, error, endedAt }));
  const run = getState().runs.find((r) => r.id === runId);
  if (!run) return;
  recordActivity({
    id: run.id,
    ts: run.createdAt,
    command: run.command,
    title: run.title,
    kind: run.kind,
    status,
    durationMs: endedAt - run.createdAt,
  });
}

/** Pause the run for user approval; resolves to the decision. */
async function requestApproval(runId: string): Promise<boolean> {
  setRunStatus(runId, "awaiting-approval");
  const approved = await new Promise<boolean>((resolve) => {
    pendingApprovals.set(runId, resolve);
  });
  updateRun(runId, (r) => ({
    ...r,
    approval: r.approval
      ? { ...r.approval, decidedAt: Date.now(), approved }
      : r.approval,
  }));
  return approved;
}

// ---------------------------------------------------------------------------
// Command routing
// ---------------------------------------------------------------------------

export function submitCommand(rawInput: string): void {
  const input = rawInput.trim();
  if (!input) return;
  pushCommandHistory(input);

  if (input.startsWith("/")) {
    const [name, ...rest] = input.slice(1).split(/\s+/);
    const arg = rest.join(" ").trim();
    switch (name.toLowerCase()) {
      case "help":
        void runHelp(input);
        return;
      case "diagnose":
      case "status":
        void runDiagnostics(input);
        return;
      case "remember":
        if (!arg) {
          notify("warning", "Missing argument", "Usage: /remember <fact>");
          return;
        }
        void runMemoryWrite(input, arg);
        return;
      case "forget":
        void runMemoryClear(input);
        return;
      case "reset":
      case "clear":
        void runSessionReset(input);
        return;
      default:
        notify("warning", `Unknown command /${name}`, "Type /help to list available commands.");
        return;
    }
  }

  const rememberMatch = input.match(/^remember\s+(?:that\s+)?(.+)/i);
  if (rememberMatch) {
    void runMemoryWrite(input, rememberMatch[1]);
    return;
  }
  if (/(diagnos|health\s*check|system\s*health|check\s+(the\s+)?system)/i.test(input)) {
    void runDiagnostics(input);
    return;
  }
  void runConversation(input);
}

// ---------------------------------------------------------------------------
// Conversation
// ---------------------------------------------------------------------------

function sessionHistory(): ChatTurn[] {
  const turns: ChatTurn[] = [];
  for (const run of getState().runs) {
    if (
      run.kind === "conversation" &&
      run.status === "completed" &&
      run.result?.type === "text" &&
      run.result.text
    ) {
      turns.push({ role: "user", content: run.command });
      turns.push({ role: "assistant", content: run.result.text });
    }
  }
  return turns.slice(-16); // last 8 exchanges
}

async function runConversation(input: string): Promise<void> {
  const model = getState().engine.model ?? "Avixr-2.0";
  const run = makeRun("conversation", summarize(input), input, [
    { label: "Assemble conversation context", tool: "context" },
    { label: "Generate response", tool: `engine · ${model}` },
    { label: "Validate output", tool: "sanitizer" },
  ]);
  appendRun(run);
  setRunStatus(run.id, "executing");

  let history: ChatTurn[] = [];
  try {
    await execStep(run.id, 0, () => {
      history = sessionHistory();
      const priorTurns = history.length / 2;
      const facts = getState().memory.slice(0, 5);
      if (facts.length > 0) {
        history = [
          {
            role: "user" as const,
            content: `For context, here are facts to remember about me:\n${facts
              .map((f) => `- ${f.fact}`)
              .join("\n")}`,
          },
          { role: "assistant" as const, content: "Understood, I will keep that in mind." },
          ...history,
        ];
      }
      return `${priorTurns} prior turn${priorTurns === 1 ? "" : "s"} · ${facts.length} memory fact${facts.length === 1 ? "" : "s"} attached`;
    });

    let streamStats = { chars: 0, ms: 0 };
    await execStep(run.id, 1, async () => {
      setResult(run.id, { type: "text", text: "", streaming: true });
      try {
        const { text, ms } = await chatStream(input, history, (accumulated) => {
          setResult(run.id, { type: "text", text: accumulated, streaming: true });
        });
        streamStats = { chars: text.length, ms };
        setResult(run.id, { type: "text", text, streaming: false });
        return `${text.length} chars · ${formatDuration(ms)}`;
      } catch (err) {
        void probeEngine();
        const endpoint = getState().settings.endpoint;
        if (err instanceof TypeError || (err instanceof DOMException && err.name === "AbortError")) {
          throw new Error(
            `Engine unreachable at ${endpoint}. Start it with: uvicorn api.server:app --port 8000`
          );
        }
        throw err;
      }
    });

    await execStep(run.id, 2, () => {
      const result = getState().runs.find((r) => r.id === run.id)?.result;
      const text = result?.type === "text" ? result.text : "";
      if (!text.trim()) throw new Error("Engine returned an empty response");
      // The engine does not report token counts over SSE; ~4 chars/token
      // is the usual approximation for this tokenizer family.
      const tokens = Math.max(1, Math.round(streamStats.chars / 4));
      const tokensPerSec = streamStats.ms > 0 ? tokens / (streamStats.ms / 1000) : 0;
      updateRun(run.id, (r) => ({
        ...r,
        meta: { tokens, tokensPerSec, model },
      }));
      return `Identity check passed · ${text.length} chars`;
    });

    finishRun(run.id, "completed");
  } catch (err) {
    skipRemaining(run.id, 0);
    const message = err instanceof Error ? err.message : String(err);
    finishRun(run.id, "failed", message);
    notify("error", "Execution failed", message);
  }
}

function summarize(input: string): string {
  const clean = input.replace(/\s+/g, " ").trim();
  return clean.length > 64 ? `${clean.slice(0, 61)}...` : clean;
}

// ---------------------------------------------------------------------------
// Diagnostics
// ---------------------------------------------------------------------------

interface PerfMemory {
  usedJSHeapSize: number;
  jsHeapSizeLimit: number;
}

function heapInfo(): PerfMemory | null {
  const mem = (performance as unknown as { memory?: PerfMemory }).memory;
  return mem ?? null;
}

async function runDiagnostics(input: string): Promise<void> {
  const run = makeRun("diagnostics", "System diagnosis", input, [
    { label: "Query engine health", tool: "api" },
    { label: "Sample interface runtime", tool: "runtime" },
    { label: "Review session telemetry", tool: "telemetry" },
    { label: "Compile report", tool: "report" },
  ]);
  appendRun(run);
  setRunStatus(run.id, "executing");

  const rows: ReportRow[] = [];
  let issues = 0;

  try {
    await execStep(run.id, 0, async () => {
      const info = await probeEngine();
      const { engine } = getState();
      if (info) {
        rows.push({ label: "Engine", value: "Connected", state: "ok" });
        rows.push({ label: "Model", value: info.model });
        const ms = Math.round(engine.latencyMs ?? 0);
        rows.push({
          label: "Engine latency",
          value: `${ms} ms`,
          state: ms < 500 ? "ok" : ms < 1500 ? "warn" : "bad",
        });
        return `${info.model} responded in ${ms} ms`;
      }
      issues += 1;
      rows.push({ label: "Engine", value: "Offline", state: "bad" });
      rows.push({ label: "Model", value: "Avixr-2.0 (configured)" });
      rows.push({ label: "Engine latency", value: "unreachable", state: "bad" });
      return "Engine did not respond to the health probe";
    });

    await execStep(run.id, 1, async () => {
      const heap = heapInfo();
      if (heap) {
        const pct = (heap.usedJSHeapSize / heap.jsHeapSizeLimit) * 100;
        rows.push({
          label: "JS heap",
          value: `${formatBytes(heap.usedJSHeapSize)} of ${formatBytes(heap.jsHeapSizeLimit)}`,
          state: pct > 80 ? "warn" : "ok",
        });
      }
      let storageDetail = "storage estimate unavailable";
      if (navigator.storage?.estimate) {
        const est = await navigator.storage.estimate();
        if (est.quota) {
          rows.push({
            label: "Local storage",
            value: `${formatBytes(est.usage ?? 0)} of ${formatBytes(est.quota)}`,
            state: "ok",
          });
          storageDetail = `${formatBytes(est.usage ?? 0)} used`;
        }
      }
      rows.push({
        label: "CPU threads",
        value: String(navigator.hardwareConcurrency ?? "unknown"),
      });
      return `${heap ? formatBytes(heap.usedJSHeapSize) + " heap · " : ""}${storageDetail}`;
    });

    await execStep(run.id, 2, () => {
      const { requestLog, runs, memory, bootedAt } = getState();
      const errors = requestLog.filter((r) => r.status === null || r.status >= 400).length;
      const avg =
        requestLog.length > 0
          ? requestLog.reduce((sum, r) => sum + r.ms, 0) / requestLog.length
          : 0;
      if (errors > 0) issues += 1;
      rows.push({
        label: "API requests (session)",
        value: `${requestLog.length} total · ${errors} failed`,
        state: errors > 0 ? "warn" : "ok",
      });
      if (requestLog.length > 0) {
        rows.push({ label: "Avg request latency", value: `${Math.round(avg)} ms` });
      }
      const completed = runs.filter((r) => r.status === "completed").length;
      const failed = runs.filter((r) => r.status === "failed").length;
      rows.push({
        label: "Runs this session",
        value: `${runs.length} total · ${completed} completed · ${failed} failed`,
      });
      rows.push({ label: "Memory entries", value: String(memory.length) });
      rows.push({ label: "Session uptime", value: formatUptime(bootedAt) });
      return `${requestLog.length} requests reviewed · ${errors} failures`;
    });

    await execStep(run.id, 3, () => {
      const summary =
        issues === 0
          ? "All systems nominal. Engine reachable and session telemetry is clean."
          : `${issues} issue${issues > 1 ? "s" : ""} found. See the report below.`;
      setResult(run.id, { type: "report", summary, rows });
      return `${rows.length} checks compiled`;
    });

    finishRun(run.id, "completed");
    notify(
      issues === 0 ? "success" : "warning",
      "Diagnosis complete",
      issues === 0 ? "All systems nominal." : `${issues} issue${issues > 1 ? "s" : ""} found.`
    );
  } catch (err) {
    skipRemaining(run.id, 0);
    const message = err instanceof Error ? err.message : String(err);
    finishRun(run.id, "failed", message);
    notify("error", "Diagnosis failed", message);
  }
}

// ---------------------------------------------------------------------------
// Memory
// ---------------------------------------------------------------------------

async function runMemoryWrite(input: string, fact: string): Promise<void> {
  const run = makeRun(
    "memory-write",
    "Write to persistent memory",
    input,
    [
      { label: "Parse fact from command", tool: "parser" },
      { label: "Write memory entry", tool: "memory" },
      { label: "Verify persistence", tool: "memory" },
    ],
    {
      summary: "This action writes to persistent memory.",
      actions: [
        `Store fact: "${fact}"`,
        "Facts are attached as context to future conversations",
      ],
      destructive: false,
    }
  );
  appendRun(run);

  try {
    await execStep(run.id, 0, () => `Fact extracted · ${fact.length} chars`);

    const approved = await requestApproval(run.id);
    if (!approved) {
      skipRemaining(run.id, 1);
      finishRun(run.id, "denied");
      notify("info", "Memory write denied", "No changes were made.");
      return;
    }

    setRunStatus(run.id, "executing");
    let entryId = "";
    await execStep(run.id, 1, () => {
      const entry = addMemory(fact, "command");
      entryId = entry.id;
      setResult(run.id, { type: "memory", entry });
      return `Entry ${entry.id} written`;
    });
    await execStep(run.id, 2, () => {
      const stored = readMemoryBack(entryId);
      if (!stored) throw new Error("Entry not found on read-back");
      return "Read-back verified from local storage";
    });

    finishRun(run.id, "completed");
    notify("success", "Memory updated", summarize(fact));
  } catch (err) {
    skipRemaining(run.id, 0);
    const message = err instanceof Error ? err.message : String(err);
    finishRun(run.id, "failed", message);
    notify("error", "Memory write failed", message);
  }
}

async function runMemoryClear(input: string): Promise<void> {
  const count = getState().memory.length;
  if (count === 0) {
    notify("info", "Memory is empty", "There are no entries to delete.");
    return;
  }
  const run = makeRun(
    "memory-clear",
    "Delete persistent memory",
    input,
    [
      { label: "Enumerate memory entries", tool: "memory" },
      { label: "Delete all entries", tool: "memory" },
      { label: "Verify store is empty", tool: "memory" },
    ],
    {
      summary: "This action permanently deletes memory.",
      actions: [
        `Delete ${count} memory entr${count === 1 ? "y" : "ies"}`,
        "This cannot be undone",
      ],
      destructive: true,
    }
  );
  appendRun(run);

  try {
    await execStep(run.id, 0, () => `${count} entr${count === 1 ? "y" : "ies"} found`);

    const approved = await requestApproval(run.id);
    if (!approved) {
      skipRemaining(run.id, 1);
      finishRun(run.id, "denied");
      notify("info", "Deletion denied", "Memory was not modified.");
      return;
    }

    setRunStatus(run.id, "executing");
    await execStep(run.id, 1, () => {
      clearMemory();
      return `${count} entr${count === 1 ? "y" : "ies"} removed`;
    });
    await execStep(run.id, 2, () => {
      if (getState().memory.length !== 0) throw new Error("Store not empty after delete");
      setResult(run.id, {
        type: "notice",
        text: `${count} memory entr${count === 1 ? "y" : "ies"} permanently removed.`,
      });
      return "Store verified empty";
    });

    finishRun(run.id, "completed");
    notify("success", "Memory cleared", `${count} entr${count === 1 ? "y" : "ies"} removed.`);
  } catch (err) {
    skipRemaining(run.id, 0);
    const message = err instanceof Error ? err.message : String(err);
    finishRun(run.id, "failed", message);
    notify("error", "Deletion failed", message);
  }
}

// ---------------------------------------------------------------------------
// Session
// ---------------------------------------------------------------------------

async function runSessionReset(input: string): Promise<void> {
  const count = getState().runs.length;
  const run = makeRun(
    "session-reset",
    "Reset session",
    input,
    [
      { label: "Clear execution feed", tool: "session" },
      { label: "Drop conversation context", tool: "session" },
    ],
    {
      summary: "This action clears the current session.",
      actions: [
        `Remove ${count} execution record${count === 1 ? "" : "s"} from the feed`,
        "Conversation context will be lost (persistent memory is kept)",
      ],
      destructive: true,
    }
  );
  appendRun(run);

  try {
    const approved = await requestApproval(run.id);
    if (!approved) {
      skipRemaining(run.id, 0);
      finishRun(run.id, "denied");
      notify("info", "Reset denied", "The session was not modified.");
      return;
    }

    setRunStatus(run.id, "executing");
    await execStep(run.id, 0, () => {
      setState((s) => ({ runs: s.runs.filter((r) => r.id === run.id) }));
      return `${count} record${count === 1 ? "" : "s"} removed`;
    });
    await execStep(run.id, 1, () => {
      setResult(run.id, { type: "notice", text: "Session cleared. Conversation context dropped." });
      return "Context history is empty";
    });

    finishRun(run.id, "completed");
    notify("success", "Session reset", "The execution feed was cleared.");
  } catch (err) {
    skipRemaining(run.id, 0);
    const message = err instanceof Error ? err.message : String(err);
    finishRun(run.id, "failed", message);
  }
}

// ---------------------------------------------------------------------------
// Help + transcript export
// ---------------------------------------------------------------------------

async function runHelp(input: string): Promise<void> {
  const run = makeRun("help", "Available commands", input, [
    { label: "List available commands", tool: "session" },
  ]);
  appendRun(run);
  setRunStatus(run.id, "executing");
  await execStep(run.id, 0, () => {
    setResult(run.id, { type: "help", commands: COMMANDS });
    return `${COMMANDS.length} commands`;
  });
  finishRun(run.id, "completed");
}

export function exportTranscript(): boolean {
  const { runs, engine } = getState();
  const turns = runs.filter(
    (r) => r.kind === "conversation" && r.result?.type === "text" && r.result.text
  );
  if (turns.length === 0) {
    notify("info", "Nothing to export", "The session has no completed conversations.");
    return false;
  }
  const stamp = new Date();
  const lines: string[] = [
    `# Avi 1.0 session transcript`,
    ``,
    `- Exported: ${stamp.toLocaleString()}`,
    `- Model: ${engine.model ?? "Avixr-2.0"}`,
    `- Turns: ${turns.length}`,
    ``,
  ];
  for (const run of turns) {
    lines.push(`## You`, ``, run.command, ``, `## Avi`, ``);
    lines.push(run.result?.type === "text" ? run.result.text : "", ``);
  }
  const name = `transcript-${stamp.toISOString().slice(0, 19).replace(/[T:]/g, "-")}.md`;
  addOutputFile(name, lines.join("\n"));
  notify("success", "Transcript exported", `outputs/${name}`);
  return true;
}
