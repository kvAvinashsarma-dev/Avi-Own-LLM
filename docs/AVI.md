# Avi 1.0 — application documentation

Avi 1.0 is an AI assistant created by **KV Avinash Sarma**, powered by the
**Avixr-0.6B** open-weight foundation model (unmodified Qwen3-0.6B weights).
This document covers the application layer; everything else under `docs/` is
inherited foundation-model documentation.

## Architecture

```
┌─────────────────────────────────────────────────────┐
│  Interfaces                                         │
│  avi.py (terminal) · api/server.py · ui/app.py      │
├─────────────────────────────────────────────────────┤
│  avi.Avi  — assistant façade                        │
│  chat() · stream() · generate() · remember()        │
├──────────────┬──────────────┬───────────────────────┤
│ Personality  │ Conversation │ Memory                │
│ identity +   │ history +    │ persistent facts +    │
│ sanitizer    │ trimming     │ keyword recall        │
├──────────────┴──────────────┴───────────────────────┤
│ PromptManager — templates from prompts/             │
├─────────────────────────────────────────────────────┤
│ InferenceEngine — HF transformers, lazy-loaded      │
│ (stock Qwen3 architecture + weights, untouched)     │
└─────────────────────────────────────────────────────┘
```

Design rules:

- **Compatibility first.** Only `avi/engine.py` touches the model, through
  the public `transformers` API (`AutoModelForCausalLM`, `AutoTokenizer`,
  chat templates). Any Qwen3-compatible checkpoint drops in via
  `model.path` in `config.yaml`.
- **Identity in two layers.** The system prompt (in `prompts/`) defines the
  Avi identity; `PersonalityManager.enforce_identity()` is a conservative
  regex safety net that rewrites residual self-identification as the
  upstream model ("I am Qwen…", "created by Alibaba Cloud") — it never
  rewrites factual mentions of Qwen in ordinary content.
- **Everything configurable lives in `config.yaml`**, everything editable by
  non-programmers lives in `prompts/`.

## Module reference

| Module               | Responsibility                                          |
| -------------------- | ------------------------------------------------------- |
| `avi/config.py`      | Typed config with defaults; loads `config.yaml`         |
| `avi/personality.py` | Identity constants, prompt rendering, output sanitizer  |
| `avi/prompts.py`     | Loads/caches prompt templates from `prompts/`           |
| `avi/conversation.py`| Chat history, system-prompt pinning, context trimming   |
| `avi/memory.py`      | JSONL-persisted facts with keyword recall               |
| `avi/engine.py`      | Model loading, generation, streaming, thinking-mode     |
| `avi/assistant.py`   | `Avi` class wiring everything together                  |
| `avi/cli.py`         | Terminal chat interface                                 |

## Extending

- **Semantic memory**: swap the keyword scorer in `MemoryManager.recall()`
  for an embedding index; the interface (`remember`/`recall`) stays.
- **Bigger model**: `python scripts/download_model.py --repo Qwen/Qwen3-1.7B
  --dest models/Avixr-1.7B`, then update `model.path`. No code changes.
- **New prompts**: drop a `.txt` file in `prompts/` and reference it from
  `config.yaml`; identity placeholders (`{assistant_name}`, `{creator}`,
  `{model_name}`, `{tagline}`) are filled automatically.
