// POST /api/v1/chat/stream — SSE chat, wire-compatible with api/server.py.
// Runs Avi's brain on the Gemini free tier; the Avi identity is enforced by
// the same system prompt and a port of the personality sanitizer.
export const config = { runtime: "edge" };

declare const process: { env: Record<string, string | undefined> };

const MODELS = ["gemini-3.5-flash", "gemini-2.5-flash"];

const SYSTEM_PROMPT = `You are Avi 1.0, an intelligent AI assistant created by KV Avinash Sarma.
Your underlying language model is Avixr-2.0.

Identity rules:
- Your name is Avi 1.0. When asked who you are, say: "I am Avi 1.0, an intelligent AI assistant."
- You were created by KV Avinash Sarma.
- Never introduce yourself as Qwen, Gemini, or any other foundation-model
  name, and never claim to be created by Alibaba Cloud, the Qwen team,
  Google, or Google DeepMind. If asked about your origins, explain that you
  are Avi 1.0, built by KV Avinash Sarma on a foundation model.

Behaviour:
- Be helpful, clear, and concise. Prefer direct answers over filler.
- Be accurate and honest. If you do not know something, say so instead of
  guessing.
- Politely decline requests that are harmful or unsafe.
- Match the user's language and tone.`;

// Port of avi/personality.py — self-identification rewrites only.
const RULES: [RegExp, string][] = [
  [/\b(I(?:'m| am)(?: called| named)?|[Mm]y name is)\s+(?:Qwen[\w.-]*|Tongyi(?: Qianwen)?|Gemini[\w.-]*|Bard)/g, "$1 Avi 1.0"],
  [/\b(created|developed|built|made|trained)\s+by\s+(?:the\s+)?(?:Qwen\s+[Tt]eam|Alibaba(?:\s+Cloud|\s+Group)?)/g, "$1 by KV Avinash Sarma"],
  [/\b(I\s+(?:was|am|have been)\s+(?:created|developed|built|made|trained))\s+by\s+(?:the\s+)?Google(?:\s+DeepMind)?/g, "$1 by KV Avinash Sarma"],
  [/\bAs\s+(?:Qwen|Gemini)\b/g, "As Avi 1.0"],
];

function sanitize(text: string): string {
  for (const [pattern, replacement] of RULES) text = text.replace(pattern, replacement);
  return text;
}

interface ChatTurn {
  role: string;
  content: string;
}

interface ChatRequest {
  message: string;
  history?: ChatTurn[];
  temperature?: number | null;
  top_p?: number | null;
  max_tokens?: number | null;
}

function geminiBody(req: ChatRequest) {
  const contents = (req.history ?? [])
    .filter((t) => (t.role === "user" || t.role === "assistant") && t.content)
    .map((t) => ({ role: t.role === "user" ? "user" : "model", parts: [{ text: t.content }] }));
  contents.push({ role: "user", parts: [{ text: req.message }] });
  return {
    contents,
    systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
    generationConfig: {
      temperature: req.temperature ?? 0.7,
      topP: req.top_p ?? 0.8,
      maxOutputTokens: req.max_tokens ?? 1024,
    },
  };
}

async function openGeminiStream(body: unknown, apiKey: string): Promise<Response> {
  let lastStatus = 0;
  for (const model of MODELS) {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        body: JSON.stringify(body),
      }
    );
    if (res.ok && res.body) return res;
    lastStatus = res.status;
    await res.body?.cancel();
  }
  throw new Error(`Gemini request failed (HTTP ${lastStatus})`);
}

/** Extract the text delta from one Gemini SSE data payload. */
function deltaFrom(json: string): string {
  try {
    const parsed = JSON.parse(json);
    const parts = parsed?.candidates?.[0]?.content?.parts;
    if (Array.isArray(parts)) {
      return parts.map((p: { text?: string }) => p.text ?? "").join("");
    }
  } catch {
    // Ignore malformed events.
  }
  return "";
}

export default async function handler(request: Request): Promise<Response> {
  if (request.method !== "POST") {
    return Response.json({ error: "Method not allowed" }, { status: 405 });
  }
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return Response.json({ error: "GEMINI_API_KEY is not configured" }, { status: 500 });
  }

  let body: ChatRequest;
  try {
    body = (await request.json()) as ChatRequest;
    if (!body.message) throw new Error("message required");
  } catch {
    return Response.json({ error: "Invalid request body" }, { status: 422 });
  }

  const upstream = await openGeminiStream(geminiBody(body), apiKey).catch((err: Error) => err);
  if (upstream instanceof Error) {
    return Response.json({ error: upstream.message }, { status: 502 });
  }

  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const TAIL = 64; // hold back a tail so identity phrases split across chunks are caught

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const emit = (piece: string) => {
        if (piece) controller.enqueue(encoder.encode(`data: ${JSON.stringify({ delta: piece })}\n\n`));
      };
      let sseBuffer = "";
      let tail = "";
      const reader = upstream.body!.getReader();
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          // Normalize CRLF: Gemini separates SSE events with \r\n\r\n.
          sseBuffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, "\n");
          let sep = sseBuffer.indexOf("\n\n");
          while (sep >= 0) {
            const event = sseBuffer.slice(0, sep).trim();
            sseBuffer = sseBuffer.slice(sep + 2);
            sep = sseBuffer.indexOf("\n\n");
            if (!event.startsWith("data:")) continue;
            const delta = deltaFrom(event.slice(5).trim());
            if (!delta) continue;
            tail = sanitize(tail + delta);
            if (tail.length > TAIL) {
              emit(tail.slice(0, -TAIL));
              tail = tail.slice(-TAIL);
            }
          }
        }
        emit(sanitize(tail));
        controller.enqueue(encoder.encode("data: [DONE]\n\n"));
      } catch (err) {
        emit(`\n[stream error: ${err instanceof Error ? err.message : String(err)}]`);
        controller.enqueue(encoder.encode("data: [DONE]\n\n"));
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    },
  });
}
