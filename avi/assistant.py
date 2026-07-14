"""The Avi 1.0 assistant.

Composes configuration, prompts, personality, conversation state, long-term
memory, and the inference engine into one object with a clean public API:

    from avi import Avi

    assistant = Avi()
    assistant.chat("Hello!")            # multi-turn chat (remembers context)
    assistant.generate("Write a haiku") # stateless one-shot generation
    for chunk in assistant.stream("Tell me a story"):
        print(chunk, end="")            # streaming multi-turn chat
"""

from __future__ import annotations

from typing import Iterator, List, Optional

from .config import AviConfig, load_config
from .conversation import ConversationManager
from .engine import InferenceEngine
from .memory import MemoryManager
from .personality import PersonalityManager
from .prompts import PromptManager


class Avi:
    """Avi 1.0 — an intelligent AI assistant created by KV Avinash Sarma."""

    def __init__(self, config: Optional[AviConfig] = None, config_path: Optional[str] = None):
        self.config = config or load_config(config_path)

        self.personality = PersonalityManager(self.config.identity)
        self.prompt_manager = PromptManager(
            self.config.resolve_path(self.config.prompts.directory)
        )
        self.memory = MemoryManager(
            directory=self.config.resolve_path(self.config.memory.directory),
            enabled=self.config.memory.enabled,
            max_recalled=self.config.memory.max_recalled,
        )
        if self.config.engine.provider == "gemini":
            # Imported lazily so local-only installs don't need google-genai.
            from .remote_engine import RemoteEngine

            self.engine = RemoteEngine(self.config.engine, self.config.generation)
        else:
            self.engine = InferenceEngine(self.config.model, self.config.generation)

        # ~3.5 chars/token heuristic keeps prompts inside the context window
        # while leaving room for the generated reply.
        max_chars = int(self.config.model.context_length * 3.5 * 0.75)
        self.conversation = ConversationManager(
            system_prompt=self._base_system_prompt(), max_chars=max_chars
        )

    # ------------------------------------------------------------------
    # Prompt assembly
    # ------------------------------------------------------------------
    def _base_system_prompt(self) -> str:
        template = self.prompt_manager.get(self.config.prompts.system_prompt)
        return self.personality.render(template)

    def _system_prompt_for(self, user_message: str) -> str:
        """Base identity prompt plus any recalled memories for this turn."""
        return self._base_system_prompt() + self.memory.format_for_prompt(user_message)

    # ------------------------------------------------------------------
    # Public API
    # ------------------------------------------------------------------
    def chat(self, message: str, **overrides) -> str:
        """Send a message in the ongoing conversation and get the reply."""
        self.conversation.set_system_prompt(self._system_prompt_for(message))
        self.conversation.add_user(message)

        raw = self.engine.generate(self.conversation.to_chat_messages(), **overrides)
        reply = self.personality.enforce_identity(raw)

        self.conversation.add_assistant(reply)
        return reply

    def stream(self, message: str, **overrides) -> Iterator[str]:
        """Like :meth:`chat`, but yields the reply incrementally."""
        self.conversation.set_system_prompt(self._system_prompt_for(message))
        self.conversation.add_user(message)

        chunks = self.engine.stream(self.conversation.to_chat_messages(), **overrides)
        collected: List[str] = []
        for piece in self.personality.sanitize_stream(chunks):
            collected.append(piece)
            yield piece

        self.conversation.add_assistant("".join(collected).strip())

    def generate(self, prompt: str, system_prompt: Optional[str] = None, **overrides) -> str:
        """Stateless one-shot generation (does not touch the conversation)."""
        messages = [
            {"role": "system", "content": system_prompt or self._base_system_prompt()},
            {"role": "user", "content": prompt},
        ]
        return self.personality.enforce_identity(
            self.engine.generate(messages, **overrides)
        )

    # ------------------------------------------------------------------
    # Session helpers
    # ------------------------------------------------------------------
    def remember(self, fact: str) -> None:
        """Persist a fact about the user across sessions."""
        self.memory.remember(fact)

    def reset(self) -> None:
        """Clear the current conversation (long-term memory is kept)."""
        self.conversation.clear()

    @property
    def name(self) -> str:
        return self.config.identity.name

    @property
    def creator(self) -> str:
        return self.config.identity.creator
