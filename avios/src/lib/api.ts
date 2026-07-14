import { getState, logRequest, pushLatencySample, setState } from "./store";

export interface HealthInfo {
  status: string;
  assistant: string;
  model: string;
  creator: string;
}

export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}

function base(): string {
  return getState().settings.endpoint.replace(/\/+$/, "");
}

async function timedFetch(
  method: string,
  path: string,
  init: RequestInit = {},
  timeoutMs = 4000
): Promise<{ res: Response; ms: number }> {
  const controller = new AbortController();
  const timer = timeoutMs > 0 ? setTimeout(() => controller.abort(), timeoutMs) : null;
  const t0 = performance.now();
  try {
    const res = await fetch(`${base()}${path}`, {
      ...init,
      method,
      signal: init.signal ?? controller.signal,
    });
    const ms = performance.now() - t0;
    logRequest({ ts: Date.now(), method, path, status: res.status, ms });
    return { res, ms };
  } catch (err) {
    const ms = performance.now() - t0;
    logRequest({ ts: Date.now(), method, path, status: null, ms });
    throw err;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** Probe the engine and update the shared engine state. */
export async function probeEngine(): Promise<HealthInfo | null> {
  try {
    const { res, ms } = await timedFetch("GET", "/health");
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const info = (await res.json()) as HealthInfo;
    pushLatencySample({ ts: Date.now(), ms });
    setState({
      engine: {
        status: "connected",
        latencyMs: ms,
        assistant: info.assistant,
        model: info.model,
        creator: info.creator,
        lastChecked: Date.now(),
      },
    });
    return info;
  } catch {
    pushLatencySample({ ts: Date.now(), ms: null });
    setState((s) => ({
      engine: { ...s.engine, status: "offline", latencyMs: undefined, lastChecked: Date.now() },
    }));
    return null;
  }
}

export interface StreamResult {
  text: string;
  chunks: number;
  ms: number;
}

/**
 * POST /v1/chat/stream and consume the SSE reply.
 * Calls `onDelta` with the accumulated text after each event.
 */
export async function chatStream(
  message: string,
  history: ChatTurn[],
  onDelta: (accumulated: string) => void
): Promise<StreamResult> {
  const { settings } = getState();
  const t0 = performance.now();
  const { res } = await timedFetch(
    "POST",
    "/v1/chat/stream",
    {
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message,
        history,
        temperature: settings.temperature,
        top_p: settings.topP,
        max_tokens: settings.maxTokens,
      }),
    },
    0 // no timeout: generation on CPU can be slow
  );
  if (!res.ok || !res.body) throw new Error(`Engine returned HTTP ${res.status}`);

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let text = "";
  let chunks = 0;

  const handleEvent = (raw: string): boolean => {
    const line = raw.trim();
    if (!line.startsWith("data:")) return false;
    const data = line.slice(5).trim();
    if (data === "[DONE]") return true;
    try {
      const parsed = JSON.parse(data) as { delta?: string };
      if (parsed.delta) {
        text += parsed.delta;
        chunks += 1;
        onDelta(text);
      }
    } catch {
      // Ignore malformed events; the stream terminator still ends the run.
    }
    return false;
  };

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let sep = buffer.indexOf("\n\n");
    while (sep >= 0) {
      const event = buffer.slice(0, sep);
      buffer = buffer.slice(sep + 2);
      if (handleEvent(event)) {
        return { text, chunks, ms: performance.now() - t0 };
      }
      sep = buffer.indexOf("\n\n");
    }
  }
  return { text, chunks, ms: performance.now() - t0 };
}
