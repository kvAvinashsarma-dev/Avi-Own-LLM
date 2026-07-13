/**
 * Avi 1.0 — browser chat powered by WebLLM (WebGPU).
 *
 * The Avixr-0.6B foundation weights (open-weight Qwen3-0.6B, unmodified)
 * are downloaded once, cached by the browser, and run fully client-side.
 * No server, no API keys — conversations never leave the visitor's device.
 */

import * as webllm from "https://esm.run/@mlc-ai/web-llm";

// ---------------------------------------------------------------------------
// Identity (mirrors avi/personality.py + prompts/system_prompt.txt)
// ---------------------------------------------------------------------------
const IDENTITY = {
  name: "Avi 1.0",
  modelName: "Avixr-0.6B",
  creator: "KV Avinash Sarma",
  tagline: "I am Avi 1.0, an intelligent AI assistant.",
};

const SYSTEM_PROMPT = `You are ${IDENTITY.name}, an intelligent AI assistant created by ${IDENTITY.creator}.
Your underlying language model is ${IDENTITY.modelName}.

Identity rules:
- Your name is ${IDENTITY.name}. When asked who you are, say: "${IDENTITY.tagline}"
- You were created by ${IDENTITY.creator}.
- Never introduce yourself as Qwen, and never claim to be created by Alibaba
  Cloud or the Qwen team. If asked about your origins, explain that you are
  ${IDENTITY.name}, built by ${IDENTITY.creator} on an open-weight foundation model.

Behaviour:
- Be helpful, clear, and concise. Prefer direct answers over filler.
- Be accurate and honest. If you do not know something, say so.
- Politely decline requests that are harmful or unsafe.
- Match the user's language and tone.`;

// Conservative self-identification rewrites (same rules as personality.py).
const IDENTITY_RULES = [
  [/\b(I(?:'m| am)(?: called| named)?|[Mm]y name is)\s+(?:Qwen[\w.\-]*|Tongyi(?: Qianwen)?|通义千问)/g, `$1 ${IDENTITY.name}`],
  [/\b(created|developed|built|made|trained)\s+by\s+(?:the\s+)?(?:Qwen\s+[Tt]eam|Alibaba(?:\s+Cloud|\s+Group)?)/g, `$1 by ${IDENTITY.creator}`],
  [/\bAs\s+Qwen\b/g, `As ${IDENTITY.name}`],
];

function enforceIdentity(text) {
  let out = text;
  for (const [pattern, replacement] of IDENTITY_RULES) out = out.replace(pattern, replacement);
  return out;
}

/** Remove Qwen3 <think>...</think> reasoning from display text. */
function visiblePart(text) {
  const cleaned = text.replace(/<think>[\s\S]*?<\/think>\s*/g, "");
  // While a <think> block is still open, show nothing yet.
  const openIdx = cleaned.indexOf("<think>");
  return openIdx === -1 ? cleaned : cleaned.slice(0, openIdx);
}

// ---------------------------------------------------------------------------
// DOM
// ---------------------------------------------------------------------------
const $ = (id) => document.getElementById(id);
const chatEl = $("chat"), inputEl = $("input"), sendEl = $("send");
const statusEl = $("status"), statusTextEl = $("status-text");
const loaderEl = $("loader"), barEl = $("bar-fill"), barPctEl = $("bar-pct");
const loaderTextEl = $("loader-text"), suggestionsEl = $("suggestions");
const tpsEl = $("hud-tps");

function addBubble(role, text = "") {
  const div = document.createElement("div");
  div.className = `msg ${role}`;
  div.textContent = text;
  chatEl.appendChild(div);
  chatEl.scrollTop = chatEl.scrollHeight;
  return div;
}

function setStatus(text, state = "loading") {
  statusTextEl.textContent = text;
  statusEl.classList.toggle("ready", state === "ready");
  statusEl.classList.toggle("error", state === "error");
}

// ---------------------------------------------------------------------------
// Model boot
// ---------------------------------------------------------------------------
const MODEL_PREFERENCES = [
  /^Qwen3-0\.6B-q4f16_1-MLC$/,       // exact Avixr base, 4-bit
  /^Qwen3-0\.6B.*MLC$/,              // any Qwen3-0.6B build
  /^Qwen2\.5-0\.5B-Instruct-q4f16_1-MLC$/, // small fallback for old WebLLM lists
];

function pickModel() {
  const ids = webllm.prebuiltAppConfig.model_list.map((m) => m.model_id);
  for (const pref of MODEL_PREFERENCES) {
    const hit = ids.find((id) => pref.test(id));
    if (hit) return hit;
  }
  return null;
}

let engine = null;
const history = [{ role: "system", content: SYSTEM_PROMPT }];

async function boot() {
  if (!navigator.gpu) {
    loaderEl.classList.add("hidden");
    $("unsupported").classList.remove("hidden");
    setStatus("NO WEBGPU", "error");
    return;
  }

  const modelId = pickModel();
  if (!modelId) {
    loaderTextEl.textContent = "no compatible model in WebLLM registry";
    setStatus("ERROR", "error");
    return;
  }
  console.log("[avi] loading model:", modelId);

  try {
    engine = await webllm.CreateMLCEngine(modelId, {
      initProgressCallback: (report) => {
        const pct = Math.round((report.progress || 0) * 100);
        barEl.style.width = `${pct}%`;
        barPctEl.textContent = `${pct}%`;
        loaderTextEl.textContent = (report.text || "loading…").toLowerCase();
        setStatus(pct < 100 ? `SYNC ${pct}%` : "COMPILING…");
      },
    });
  } catch (err) {
    console.error(err);
    loaderTextEl.textContent = `core failure: ${err.message || err}`;
    setStatus("ERROR", "error");
    return;
  }

  // Ready: swap loader for chat.
  loaderEl.classList.add("hidden");
  chatEl.classList.remove("hidden");
  suggestionsEl.classList.remove("hidden");
  inputEl.disabled = false;
  sendEl.disabled = false;
  inputEl.focus();
  setStatus("ONLINE", "ready");
  addBubble("avi", `${IDENTITY.tagline} Ask me anything — I run entirely in your browser.`);
}

// ---------------------------------------------------------------------------
// Chat loop
// ---------------------------------------------------------------------------
let generating = false;

async function send(text) {
  const message = text.trim();
  if (!message || generating || !engine) return;

  generating = true;
  sendEl.disabled = true;
  suggestionsEl.classList.add("hidden");
  inputEl.value = "";
  autosize();
  setStatus("GENERATING");

  addBubble("user", message);
  history.push({ role: "user", content: message });

  // Keep the context small: system prompt + the last 12 turns.
  const window_ = [history[0], ...history.slice(1).slice(-12)];

  const bubble = addBubble("avi", "");
  bubble.classList.add("cursor", "thinking");
  bubble.textContent = "processing…";

  let raw = "";
  let chunkCount = 0;
  const t0 = performance.now();
  try {
    const stream = await engine.chat.completions.create({
      messages: window_,
      stream: true,
      temperature: 0.7,
      top_p: 0.8,
      max_tokens: 512,
      extra_body: { enable_thinking: false },
    });
    for await (const chunk of stream) {
      const delta = chunk.choices[0]?.delta?.content || "";
      if (delta) chunkCount += 1;
      raw += delta;
      const shown = enforceIdentity(visiblePart(raw));
      if (shown) {
        bubble.classList.remove("thinking");
        bubble.textContent = shown;
        chatEl.scrollTop = chatEl.scrollHeight;
      }
    }
  } catch (err) {
    console.error(err);
    bubble.textContent = `Something went wrong: ${err.message || err}`;
  }

  // Rough decode speed for the HUD (each streamed chunk ≈ one token).
  const seconds = (performance.now() - t0) / 1000;
  if (chunkCount > 2 && seconds > 0.2) {
    tpsEl.textContent = `${(chunkCount / seconds).toFixed(1)} T/S`;
  }

  bubble.classList.remove("cursor", "thinking");
  const final = enforceIdentity(visiblePart(raw)).trim();
  if (final) bubble.textContent = final;
  history.push({ role: "assistant", content: final });

  generating = false;
  sendEl.disabled = false;
  setStatus("ONLINE", "ready");
  inputEl.focus();
}

// ---------------------------------------------------------------------------
// Composer wiring
// ---------------------------------------------------------------------------
function autosize() {
  inputEl.style.height = "auto";
  inputEl.style.height = `${Math.min(inputEl.scrollHeight, 140)}px`;
}

$("composer").addEventListener("submit", (e) => {
  e.preventDefault();
  send(inputEl.value);
});

inputEl.addEventListener("input", autosize);
inputEl.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    send(inputEl.value);
  }
});

suggestionsEl.addEventListener("click", (e) => {
  if (e.target.classList.contains("chip")) send(e.target.textContent);
});

boot();
