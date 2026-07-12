"""Avi 1.0 — an intelligent AI assistant created by KV Avinash Sarma.

Built on the open-weight Qwen3 foundation model (Avixr-0.6B), with the
transformer architecture and weights left untouched for full Hugging Face
compatibility.

Quick start::

    import avi

    print(avi.chat("Hello, who are you?"))

    for chunk in avi.stream("Tell me a joke"):
        print(chunk, end="", flush=True)

    print(avi.generate("Summarize: ..."))  # stateless one-shot

Or instantiate explicitly for custom configuration::

    from avi import Avi, load_config

    assistant = Avi(config_path="config.yaml")
"""

from typing import Iterator, Optional

from .assistant import Avi
from .config import AviConfig, load_config

__all__ = ["Avi", "AviConfig", "load_config", "chat", "generate", "stream", "get_assistant"]

__version__ = "1.0.0"

# Lazily-created default assistant backing the module-level API.
_default: Optional[Avi] = None


def get_assistant() -> Avi:
    """Return the shared default :class:`Avi` instance (created on demand)."""
    global _default
    if _default is None:
        _default = Avi()
    return _default


def chat(message: str, **overrides) -> str:
    """Multi-turn chat with the shared assistant."""
    return get_assistant().chat(message, **overrides)


def generate(prompt: str, **overrides) -> str:
    """Stateless one-shot generation with the shared assistant."""
    return get_assistant().generate(prompt, **overrides)


def stream(message: str, **overrides) -> Iterator[str]:
    """Streaming multi-turn chat with the shared assistant."""
    return get_assistant().stream(message, **overrides)
