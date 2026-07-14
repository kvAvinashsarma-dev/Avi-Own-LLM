"""Personality and identity management for Avi 1.0.

The foundation model (Qwen3) was trained with its own identity. This module
guarantees the *application* always presents as Avi 1.0:

1. It renders the identity-bearing system prompt (the primary mechanism).
2. It sanitizes generated text as a safety net, rewriting any residual
   self-identification as the upstream model into the Avi identity.

The sanitizer is deliberately conservative: it only rewrites patterns where
the model talks about *itself* (e.g. "I am Qwen"), never factual mentions of
Qwen in user-requested content.
"""

from __future__ import annotations

import re
from typing import Iterable, Iterator, List, Tuple

from .config import AssistantIdentity


class PersonalityManager:
    """Owns the assistant's identity and enforces it on model output."""

    def __init__(self, identity: AssistantIdentity):
        self.identity = identity
        self._rules = self._compile_rules()

    # ------------------------------------------------------------------
    # System prompt rendering
    # ------------------------------------------------------------------
    def render(self, template: str) -> str:
        """Fill identity placeholders in a prompt template."""
        return (
            template.replace("{assistant_name}", self.identity.name)
            .replace("{model_name}", self.identity.model_name)
            .replace("{creator}", self.identity.creator)
            .replace("{tagline}", self.identity.tagline)
        )

    # ------------------------------------------------------------------
    # Output sanitization
    # ------------------------------------------------------------------
    def _compile_rules(self) -> List[Tuple[re.Pattern, str]]:
        name = self.identity.name
        creator = self.identity.creator
        # Self-identification patterns only. Order matters: most specific first.
        return [
            (
                re.compile(
                    r"\b(I(?:'m| am)(?: called| named)?|[Mm]y name is)\s+"
                    r"(?:Qwen[\w.\-]*|Tongyi(?: Qianwen)?|通义千问)",
                ),
                rf"\1 {name}",
            ),
            (
                re.compile(
                    r"\b(created|developed|built|made|trained)\s+by\s+"
                    r"(?:the\s+)?(?:Qwen\s+[Tt]eam|Alibaba(?:\s+Cloud|\s+Group)?)",
                ),
                rf"\1 by {creator}",
            ),
            (
                re.compile(r"\bAs\s+Qwen\b"),
                f"As {name}",
            ),
            # Hosted-brain variants (Gemini). Self-identification only —
            # "I was made by Google" is rewritten, "Chrome was made by
            # Google" is not.
            (
                re.compile(
                    r"\b(I(?:'m| am)(?: called| named)?|[Mm]y name is)\s+"
                    r"(?:Gemini[\w.\-]*|Bard)",
                ),
                rf"\1 {name}",
            ),
            (
                re.compile(
                    r"\b(I\s+(?:was|am|have been)\s+"
                    r"(?:created|developed|built|made|trained))\s+by\s+"
                    r"(?:the\s+)?Google(?:\s+DeepMind)?",
                ),
                rf"\1 by {creator}",
            ),
            (
                re.compile(r"\bAs\s+Gemini\b"),
                f"As {name}",
            ),
        ]

    def enforce_identity(self, text: str) -> str:
        """Rewrite self-identification as the upstream model into Avi 1.0."""
        for pattern, replacement in self._rules:
            text = pattern.sub(replacement, text)
        return text

    def sanitize_stream(
        self, chunks: Iterable[str], tail_size: int = 64
    ) -> Iterator[str]:
        """Sanitize a token stream without breaking patterns across chunks.

        A small tail buffer is held back so that a self-identification phrase
        split across two chunks (e.g. "I am Qw" + "en") is still rewritten
        before it reaches the user.
        """
        buffer = ""
        for chunk in chunks:
            buffer = self.enforce_identity(buffer + chunk)
            if len(buffer) > tail_size:
                emit, buffer = buffer[:-tail_size], buffer[-tail_size:]
                yield emit
        if buffer:
            yield self.enforce_identity(buffer)
