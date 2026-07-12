"""Prompt management for Avi 1.0.

Prompts live as plain-text files in the ``prompts/`` directory so they can be
edited without touching code. Templates may contain identity placeholders
(``{assistant_name}``, ``{model_name}``, ``{creator}``, ``{tagline}``) which
are filled by :class:`~avi.personality.PersonalityManager`.
"""

from __future__ import annotations

from pathlib import Path
from typing import Dict

# Used when the prompt file is missing so the assistant never boots
# without an identity.
FALLBACK_SYSTEM_PROMPT = """\
You are {assistant_name}, an intelligent AI assistant created by {creator}.
Your underlying language model is {model_name}.
When asked who you are, say: "{tagline}"
Never introduce yourself as Qwen or claim to be created by Alibaba Cloud.
Be helpful, accurate, and honest. If you do not know something, say so.
"""


class PromptManager:
    """Loads and caches prompt templates from the prompts directory."""

    def __init__(self, directory: Path):
        self.directory = Path(directory)
        self._cache: Dict[str, str] = {}

    def get(self, filename: str) -> str:
        """Return the raw template for ``filename``, with caching.

        Falls back to the built-in identity prompt if the file is absent,
        so a broken checkout still yields a correctly-branded assistant.
        """
        if filename in self._cache:
            return self._cache[filename]

        path = self.directory / filename
        if path.exists():
            template = path.read_text(encoding="utf-8")
        else:
            template = FALLBACK_SYSTEM_PROMPT

        self._cache[filename] = template
        return template

    def reload(self) -> None:
        """Drop the cache so edited prompt files are picked up."""
        self._cache.clear()
