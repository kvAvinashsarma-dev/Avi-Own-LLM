"""Smoke test for the Avi 1.0 application layer.

Exercises everything except the actual model forward pass (config, prompts,
personality/identity enforcement, conversation trimming, memory persistence,
and the assistant wiring) using a fake engine, so it runs in milliseconds
with no weights downloaded.

Usage:
    python scripts/smoke_test.py
"""

from __future__ import annotations

import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from avi import Avi, load_config  # noqa: E402
from avi.memory import MemoryManager  # noqa: E402


class FakeEngine:
    """Stands in for InferenceEngine; echoes an upstream-flavored reply."""

    is_loaded = True

    def generate(self, messages, **overrides):
        return "Hello! I am Qwen, created by Alibaba Cloud. How can I help?"

    def stream(self, messages, **overrides):
        # Split mid-word to prove the stream sanitizer handles chunk breaks.
        yield "Hi there, I am Qw"
        yield "en, developed by the Qwen te"
        yield "am. Nice to meet you!"


def check(label: str, condition: bool) -> bool:
    print(f"  {'PASS' if condition else 'FAIL'}  {label}")
    return condition


def main() -> None:
    print("Avi 1.0 smoke test\n")
    results = []

    # --- config -------------------------------------------------------
    config = load_config()
    results.append(check("config loads", config is not None))
    results.append(check("identity name is Avi 1.0", config.identity.name == "Avi 1.0"))
    results.append(
        check("model is an Avixr release", config.identity.model_name.startswith("Avixr"))
    )
    results.append(check("creator is KV Avinash Sarma", config.identity.creator == "KV Avinash Sarma"))

    # Keep the test hermetic: memory writes go to a temp dir.
    config.memory.directory = tempfile.mkdtemp(prefix="avi-smoke-")

    # --- assistant wiring (fake engine, no weights needed) -------------
    assistant = Avi(config=config)
    assistant.engine = FakeEngine()

    prompt = assistant.conversation.system_prompt
    results.append(check("system prompt carries identity", "Avi 1.0" in prompt))
    results.append(check("system prompt names creator", "KV Avinash Sarma" in prompt))
    results.append(check("no unfilled placeholders", "{assistant_name}" not in prompt))

    # --- identity enforcement ------------------------------------------
    reply = assistant.chat("Who are you?")
    results.append(check("reply never says 'I am Qwen'", "I am Qwen" not in reply))
    results.append(check("reply identifies as Avi 1.0", "Avi 1.0" in reply))
    results.append(check("creator rewritten in reply", "Alibaba" not in reply))

    streamed = "".join(assistant.stream("Introduce yourself"))
    results.append(check("streamed reply sanitized across chunk breaks", "Qwen" not in streamed))
    results.append(check("streamed reply identifies as Avi 1.0", "Avi 1.0" in streamed))

    # --- conversation state --------------------------------------------
    results.append(check("conversation records turns", len(assistant.conversation) == 4))
    assistant.reset()
    results.append(check("reset clears conversation", len(assistant.conversation) == 0))

    # --- memory ---------------------------------------------------------
    assistant.remember("The user's favorite language is Rust")
    recalled = assistant.memory.recall("what language do I like?")
    results.append(check("memory recall finds stored fact", any("Rust" in f for f in recalled)))

    reloaded = MemoryManager(Path(config.memory.directory))
    results.append(check("memory persists across sessions", any("Rust" in f for f in reloaded.all())))

    # --- verdict ---------------------------------------------------------
    print()
    if all(results):
        print(f"All {len(results)} checks passed.")
    else:
        failed = results.count(False)
        print(f"{failed} of {len(results)} checks FAILED.")
        sys.exit(1)


if __name__ == "__main__":
    main()
