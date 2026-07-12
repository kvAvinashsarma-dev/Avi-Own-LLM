"""Conversation management for Avi 1.0.

Tracks the multi-turn chat history in the ``{"role": ..., "content": ...}``
format expected by Hugging Face chat templates, keeps the system prompt
pinned at position zero, and trims old turns when the context budget is
exceeded.
"""

from __future__ import annotations

import time
from dataclasses import dataclass, field
from typing import Dict, List


@dataclass
class Message:
    """A single chat turn."""

    role: str  # "system" | "user" | "assistant"
    content: str
    timestamp: float = field(default_factory=time.time)

    def to_chat(self) -> Dict[str, str]:
        """Convert to the dict format used by tokenizer chat templates."""
        return {"role": self.role, "content": self.content}


class ConversationManager:
    """Holds the running conversation and enforces a context budget.

    ``max_chars`` approximates the context window in characters (roughly
    3-4 characters per token for English text). Trimming drops the oldest
    user/assistant pairs first; the system prompt is never dropped.
    """

    def __init__(self, system_prompt: str, max_chars: int = 48_000):
        self.max_chars = max_chars
        self._system = Message(role="system", content=system_prompt)
        self._turns: List[Message] = []

    # ------------------------------------------------------------------
    # Mutation
    # ------------------------------------------------------------------
    def set_system_prompt(self, content: str) -> None:
        self._system = Message(role="system", content=content)

    def add_user(self, content: str) -> None:
        self._turns.append(Message(role="user", content=content))
        self._trim()

    def add_assistant(self, content: str) -> None:
        self._turns.append(Message(role="assistant", content=content))
        self._trim()

    def clear(self) -> None:
        """Forget all turns but keep the system prompt."""
        self._turns.clear()

    # ------------------------------------------------------------------
    # Access
    # ------------------------------------------------------------------
    @property
    def system_prompt(self) -> str:
        return self._system.content

    @property
    def turns(self) -> List[Message]:
        return list(self._turns)

    def to_chat_messages(self) -> List[Dict[str, str]]:
        """Full message list (system + turns) for the chat template."""
        return [self._system.to_chat()] + [m.to_chat() for m in self._turns]

    def __len__(self) -> int:
        return len(self._turns)

    # ------------------------------------------------------------------
    # Trimming
    # ------------------------------------------------------------------
    def _total_chars(self) -> int:
        return len(self._system.content) + sum(len(m.content) for m in self._turns)

    def _trim(self) -> None:
        # Drop oldest turns two at a time (user+assistant) until we fit,
        # always keeping at least the most recent exchange.
        while self._total_chars() > self.max_chars and len(self._turns) > 2:
            del self._turns[:2]
