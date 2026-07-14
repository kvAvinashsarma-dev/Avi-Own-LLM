// A read-only snapshot of the Avi 1.0 project workspace, embedded at build
// time. Session exports (outputs/) are dynamic and come from the store.

export interface WorkspaceFile {
  path: string;
  name: string;
  language: "yaml" | "markdown" | "text";
  description: string;
  content: string;
}

const CONFIG_YAML = `# =============================================================================
# Avi 1.0 — configuration
# =============================================================================

# Public-facing identity of the assistant.
assistant:
  name: "Avi 1.0"
  model_name: "Avixr-0.6B"
  creator: "KV Avinash Sarma"
  tagline: "I am Avi 1.0, an intelligent AI assistant."

# Foundation model. \`path\` accepts a Hugging Face repo id or a local
# directory. Run \`python scripts/download_model.py\` to fetch the weights
# into models/Avixr-0.6B, then switch \`path\` to that directory for
# fully-offline use.
model:
  path: "Qwen/Qwen3-0.6B"
  device: "auto"            # auto | cpu | cuda
  context_length: 32768
  enable_thinking: false    # Qwen3 reasoning mode (<think> blocks)
  show_thinking: false      # if thinking is on, show the reasoning too

# Default sampling parameters (recommended values for the 0.6B model).
generation:
  temperature: 0.7
  top_p: 0.8
  top_k: 20
  max_tokens: 1024

# Prompt files, relative to the project root.
prompts:
  directory: "prompts"
  system_prompt: "system_prompt.txt"

# Long-term memory (facts persisted across sessions).
memory:
  enabled: true
  directory: "memory"
  max_recalled: 5
`;

const SYSTEM_PROMPT = `You are {assistant_name}, an intelligent AI assistant created by {creator}.
Your underlying language model is {model_name}.

Identity rules:
- Your name is {assistant_name}. When asked who you are, say: "{tagline}"
- You were created by {creator}.
- Never introduce yourself as Qwen, and never claim to be created by Alibaba
  Cloud or the Qwen team. If asked about your origins, explain that you are
  {assistant_name}, built by {creator} on an open-weight foundation model.

Behaviour:
- Be helpful, clear, and concise. Prefer direct answers over filler.
- Be accurate and honest. If you do not know something, say so instead of
  guessing.
- Politely decline requests that are harmful or unsafe.
- Match the user's language and tone.
`;

const README = `# Avi 1.0

An intelligent AI assistant created by KV Avinash Sarma.

Avi 1.0 is a standalone AI assistant application powered by Avixr-0.6B, an
open-weight foundation model based on Qwen3-0.6B. The transformer architecture
and model weights are used unmodified — Avi adds a clean application layer on
top: identity, prompts, conversation management, long-term memory, a terminal
chat, an HTTP API, and AviOS, the web operating environment.

## Features

- Own identity — presents as Avi 1.0 everywhere in the application interface,
  enforced by the system prompt plus a conservative output sanitizer.
- Terminal chat — \`python avi.py\` with streaming replies and slash commands
  (/remember, /reset, /config, ...).
- Clean Python API — \`avi.chat()\`, \`avi.generate()\`, \`avi.stream()\`.
- Long-term memory — facts persist across sessions in memory/ and are
  recalled automatically when relevant.
- HTTP API — stateless FastAPI server with SSE streaming.
- AviOS — the web operating environment in avios/.
- Full Hugging Face compatibility — the foundation model loads with stock
  transformers; no forked model classes, no modified weights.

## Quick start

    pip install -r requirements.txt   # torch, transformers, pyyaml
    python avi.py

The model weights download automatically from Hugging Face on the first
message. For a fully offline setup, fetch them once and switch the config to
the local copy.

## HTTP API

    pip install fastapi uvicorn
    uvicorn api.server:app --port 8000

POST /v1/chat/stream streams the reply as server-sent events. The API is
stateless — clients pass the running history with each request.

## Repository layout

    avi-1.0/
    ├── avi.py            # terminal chat entry point
    ├── config.yaml       # all runtime configuration
    ├── avi/              # application package
    ├── api/              # FastAPI HTTP server
    ├── avios/            # AviOS web operating environment
    ├── ui/               # legacy Gradio web chat
    ├── prompts/          # editable prompt templates
    ├── models/           # local model checkpoints (gitignored)
    ├── memory/           # persisted memories (gitignored)
    └── scripts/          # download_model.py, smoke_test.py

## Foundation model and credits

Avi 1.0 is an independent application by KV Avinash Sarma. The underlying
Avixr-0.6B model uses the open-weight Qwen3-0.6B checkpoint by the Qwen team
(Alibaba Cloud), released under the Apache License 2.0, entirely unmodified.
See NOTICE.md for full attribution.
`;

export const WORKSPACE_FILES: WorkspaceFile[] = [
  {
    path: "avi-1.0/README.md",
    name: "README.md",
    language: "markdown",
    description: "Project overview and quick start",
    content: README,
  },
  {
    path: "avi-1.0/config.yaml",
    name: "config.yaml",
    language: "yaml",
    description: "Runtime configuration for the assistant",
    content: CONFIG_YAML,
  },
  {
    path: "avi-1.0/prompts/system_prompt.txt",
    name: "system_prompt.txt",
    language: "text",
    description: "Identity prompt template",
    content: SYSTEM_PROMPT,
  },
];
