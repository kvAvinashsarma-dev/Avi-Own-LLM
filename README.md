# Avi 1.0

**An intelligent AI assistant created by KV Avinash Sarma.**

> 🌐 **Talk to Avi now:** <https://avi-own-llm.vercel.app> — runs the model
> entirely in your browser via WebGPU; no server, no sign-up, ~500 MB one-time
> download cached for future visits. Use a recent desktop Chrome/Edge.

Avi 1.0 is a standalone AI assistant application powered by **Avixr-0.6B**, an
open-weight foundation model based on Qwen3-0.6B. The transformer architecture
and model weights are used unmodified — Avi adds a clean application layer on
top: identity, prompts, conversation management, long-term memory, a terminal
chat, an HTTP API, and a web UI.

```
=========================
Avi 1.0
Created by KV Avinash Sarma
=========================

You: who are you?

Assistant: I am Avi 1.0, an intelligent AI assistant.
```

## Features

- **Own identity** — presents as Avi 1.0 everywhere in the application
  interface, enforced by the system prompt plus a conservative output
  sanitizer as a safety net.
- **Pluggable brain** — `engine.provider` in `config.yaml` selects the
  inference engine: `gemini` (default) runs on the Google Gemini free-tier
  API (fast, strong; needs `GEMINI_API_KEY` in the environment or in `.env`
  at the project root — free key at https://aistudio.google.com/apikey),
  `local` runs the open-weight Qwen3-0.6B checkpoint fully offline. The Avi
  identity is enforced identically for both.
- **Terminal chat** — `python avi.py` with streaming replies and slash
  commands (`/remember`, `/reset`, `/config`, ...).
- **Clean Python API** — `avi.chat()`, `avi.generate()`, `avi.stream()`.
- **Long-term memory** — facts persist across sessions in `memory/` and are
  recalled automatically when relevant.
- **HTTP API** — stateless FastAPI server with SSE streaming.
- **AviOS** — a desktop-grade web operating environment for Avi: a command
  console that executes every request as a structured run (plan, actions,
  approval, verification, result), plus activity history, a file workspace,
  persistent memory, live system monitoring, and keyboard-driven navigation.
- **Web UI** — optional legacy Gradio chat interface.
- **Full Hugging Face compatibility** — the foundation model loads with stock
  `transformers`; no forked model classes, no modified weights.

## Quick start

```bash
pip install -r requirements.txt   # torch, transformers, pyyaml
python avi.py
```

The model weights download automatically from Hugging Face on the first
message. For a fully offline setup, fetch them once and switch the config to
the local copy:

```bash
pip install huggingface_hub
python scripts/download_model.py          # -> models/Avixr-0.6B (~1.5 GB)
# then in config.yaml:  model.path: "models/Avixr-0.6B"
```

## Python API

```python
import avi

# Multi-turn chat (keeps conversation context)
print(avi.chat("Hello! Who are you?"))

# Streaming chat
for chunk in avi.stream("Tell me a short story"):
    print(chunk, end="", flush=True)

# Stateless one-shot generation
print(avi.generate("Summarize the theory of relativity in one sentence."))
```

Or with an explicit instance:

```python
from avi import Avi

assistant = Avi(config_path="config.yaml")
assistant.remember("The user prefers concise answers.")
print(assistant.chat("What's a monad?"))
```

## Configuration (`config.yaml`)

| Section      | Key              | Default            | Meaning                              |
| ------------ | ---------------- | ------------------ | ------------------------------------ |
| `assistant`  | `name`           | `Avi 1.0`          | Public assistant name                |
|              | `model_name`     | `Avixr-0.6B`       | Public model name                    |
|              | `creator`        | `KV Avinash Sarma` | Creator credit                       |
| `model`      | `path`           | `Qwen/Qwen3-0.6B`  | HF repo id or local checkpoint dir   |
|              | `context_length` | `32768`            | Context window budget                |
|              | `enable_thinking`| `false`            | Qwen3 reasoning mode                 |
| `generation` | `temperature`    | `0.7`              | Sampling temperature (0 = greedy)    |
|              | `top_p`          | `0.8`              | Nucleus sampling                     |
|              | `max_tokens`     | `1024`             | Max new tokens per reply             |
| `prompts`    | `system_prompt`  | `system_prompt.txt`| Identity prompt in `prompts/`        |
| `memory`     | `enabled`        | `true`             | Long-term memory on/off              |

## HTTP API

```bash
pip install fastapi uvicorn
uvicorn api.server:app --port 8000
```

```bash
curl -X POST localhost:8000/v1/chat \
  -H "Content-Type: application/json" \
  -d '{"message": "Hello!"}'
```

`POST /v1/chat/stream` streams the reply as server-sent events. The API is
stateless — clients pass the running `history` with each request.

## AviOS (web operating environment)

**Live: <https://avios-liart.vercel.app>** — hosted build running on the
Gemini free tier via Vercel edge functions.

AviOS is the primary interface to Avi: a dark, OS-style workspace UI
(React + TypeScript + Vite) that talks to the HTTP API.

```bash
# Terminal 1 — the engine
uvicorn api.server:app --port 8000

# Terminal 2 — AviOS
cd avios
npm install
npm run dev        # http://localhost:5183 (proxies /api -> :8000)
```

Workspaces: **Command** (agent execution console with approval-gated runs),
**Activity** (persisted execution history), **Files** (project snapshot and
session exports), **Memory** (persistent facts attached to conversations),
**System** (engine health, latency, request log, runtime metrics), and
**Settings**. Press `Ctrl+K` for the command input, `Alt+1..6` to switch
workspaces, `Ctrl+/` for all shortcuts. AviOS degrades gracefully when the
engine is offline and reports it in the status bar.

## Web UI (legacy)

```bash
pip install gradio
python ui/app.py
```

## Repository layout

```
avi-1.0/
├── avi.py            # terminal chat entry point
├── config.yaml       # all runtime configuration
├── avi/              # application package
│   ├── config.py       # typed config loading
│   ├── personality.py  # identity + output sanitization
│   ├── prompts.py      # prompt file management
│   ├── conversation.py # multi-turn history + context trimming
│   ├── memory.py       # persistent long-term memory
│   ├── engine.py       # HF transformers inference (generate/stream)
│   ├── assistant.py    # the Avi class (chat/generate/stream)
│   └── cli.py          # terminal interface
├── api/              # FastAPI HTTP server
├── avios/            # AviOS web operating environment (React + Vite)
├── ui/               # legacy Gradio web chat
├── prompts/          # editable prompt templates
├── models/           # local model checkpoints (gitignored)
├── memory/           # persisted memories (gitignored)
├── datasets/         # fine-tuning / eval data staging
├── outputs/          # generated artifacts, transcripts, exports
├── scripts/          # download_model.py, smoke_test.py
├── docs/             # Avi docs + inherited foundation-model docs
├── examples/         # inherited upstream examples (rebranded)
└── eval/             # inherited upstream evaluation harness
```

## Verifying an install

```bash
python scripts/smoke_test.py
```

Runs the whole application layer (config, identity, conversation, memory,
sanitizer) against a fake engine — no model download needed.

## Foundation model & credits

Avi 1.0 is an independent application by **KV Avinash Sarma**. The underlying
**Avixr-0.6B** model uses the open-weight
[Qwen3-0.6B](https://huggingface.co/Qwen/Qwen3-0.6B) checkpoint by the Qwen
team (Alibaba Cloud), released under the **Apache License 2.0**, entirely
unmodified. See [NOTICE.md](NOTICE.md) for full attribution, the original
[Qwen3 README](docs/UPSTREAM_QWEN3_README.md), and the
[Qwen3 Technical Report](Qwen3_Technical_Report.pdf) for details on the
foundation model itself.
