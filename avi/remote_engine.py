"""Hosted-model inference engine for Avi 1.0 (Google Gemini free tier).

Drop-in replacement for :class:`avi.engine.InferenceEngine` with the same
``generate`` / ``stream`` interface, so the assistant, CLI, HTTP API, and
AviOS all work unchanged. The Avi identity is still enforced upstream by the
system prompt and downstream by the personality sanitizer — the hosted model
is only the brain, never the face.

Authentication: reads the API key from the environment variable named in
``EngineConfig.api_key_env`` (default ``GEMINI_API_KEY``), falling back to a
``.env`` file at the project root. Get a free key at
https://aistudio.google.com/apikey — no billing required.
"""

from __future__ import annotations

import os
from typing import Dict, Iterator, List, Optional

from .config import PROJECT_ROOT, EngineConfig, GenerationConfig

ChatMessage = Dict[str, str]


def _read_dotenv(name: str) -> Optional[str]:
    """Minimal KEY=VALUE reader for the project-root .env (no dependency)."""
    env_path = PROJECT_ROOT / ".env"
    if not env_path.exists():
        return None
    try:
        for line in env_path.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, _, value = line.partition("=")
            if key.strip() == name:
                return value.strip().strip('"').strip("'") or None
    except OSError:
        return None
    return None


class RemoteEngine:
    """Runs generation on Google Gemini via the ``google-genai`` SDK."""

    def __init__(self, engine_config: EngineConfig, generation: GenerationConfig):
        self.engine_config = engine_config
        self.generation = generation
        self._client = None

    # ------------------------------------------------------------------
    # Setup
    # ------------------------------------------------------------------
    def _api_key(self) -> str:
        name = self.engine_config.api_key_env
        key = os.environ.get(name) or _read_dotenv(name)
        if not key:
            raise RuntimeError(
                f"No API key found. Set {name} in the environment or in "
                f"{PROJECT_ROOT / '.env'} (free key: https://aistudio.google.com/apikey)."
            )
        return key

    def _ensure_client(self):
        if self._client is None:
            from google import genai

            self._client = genai.Client(api_key=self._api_key())
        return self._client

    @property
    def is_loaded(self) -> bool:
        return self._client is not None

    # ------------------------------------------------------------------
    # Message conversion
    # ------------------------------------------------------------------
    def _split_messages(self, messages: List[ChatMessage]):
        """OpenAI-style messages -> (system_instruction, Gemini contents)."""
        from google.genai import types

        system_parts = [m["content"] for m in messages if m.get("role") == "system"]
        contents = [
            types.Content(
                role="user" if m["role"] == "user" else "model",
                parts=[types.Part.from_text(text=m["content"])],
            )
            for m in messages
            if m.get("role") in ("user", "assistant") and m.get("content")
        ]
        return ("\n\n".join(system_parts) or None), contents

    def _request_config(self, system: Optional[str], **overrides):
        from google.genai import types

        def pick(name: str, default):
            value = overrides.get(name)
            return default if value is None else value

        return types.GenerateContentConfig(
            system_instruction=system,
            temperature=pick("temperature", self.generation.temperature),
            top_p=pick("top_p", self.generation.top_p),
            max_output_tokens=pick("max_new_tokens", self.generation.max_tokens),
        )

    # ------------------------------------------------------------------
    # Generation (same interface as InferenceEngine)
    # ------------------------------------------------------------------
    def _models_to_try(self) -> List[str]:
        primary = self.engine_config.gemini_model
        fallback = self.engine_config.gemini_fallback_model
        return [primary] if primary == fallback or not fallback else [primary, fallback]

    def generate(self, messages: List[ChatMessage], **overrides) -> str:
        client = self._ensure_client()
        system, contents = self._split_messages(messages)
        config = self._request_config(system, **overrides)
        last_error: Optional[Exception] = None
        for model in self._models_to_try():
            try:
                response = client.models.generate_content(
                    model=model, contents=contents, config=config
                )
                return (response.text or "").strip()
            except Exception as err:  # fall through to the fallback model
                last_error = err
        raise RuntimeError(f"Gemini request failed: {last_error}") from last_error

    def stream(self, messages: List[ChatMessage], **overrides) -> Iterator[str]:
        client = self._ensure_client()
        system, contents = self._split_messages(messages)
        config = self._request_config(system, **overrides)
        last_error: Optional[Exception] = None
        for model in self._models_to_try():
            try:
                stream = client.models.generate_content_stream(
                    model=model, contents=contents, config=config
                )
                for chunk in stream:
                    if chunk.text:
                        yield chunk.text
                return
            except Exception as err:
                last_error = err
        raise RuntimeError(f"Gemini request failed: {last_error}") from last_error
