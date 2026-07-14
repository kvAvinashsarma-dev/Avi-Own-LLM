"""Configuration management for Avi 1.0.

Loads ``config.yaml`` from the project root (or an explicit path) and exposes
it as a typed :class:`AviConfig` object. Every field has a sensible default so
the assistant can boot even without a config file.
"""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Dict, Optional

import yaml

# Project root = the directory containing the top-level `avi/` package.
PROJECT_ROOT = Path(__file__).resolve().parent.parent

DEFAULT_CONFIG_FILENAME = "config.yaml"


@dataclass
class AssistantIdentity:
    """Public-facing identity of the assistant (never Qwen in the interface)."""

    name: str = "Avi 1.0"
    model_name: str = "Avixr-0.6B"
    creator: str = "KV Avinash Sarma"
    tagline: str = "I am Avi 1.0, an intelligent AI assistant."


@dataclass
class ModelConfig:
    """Where the foundation weights live and how to run them.

    ``path`` may be a Hugging Face repo id (e.g. ``Qwen/Qwen3-0.6B``) or a
    local directory (e.g. ``models/Avixr-0.6B``). The weights themselves are
    untouched Qwen3 weights — only the application identity changes.
    """

    path: str = "Qwen/Qwen3-0.6B"
    device: str = "auto"  # "auto" | "cpu" | "cuda"
    context_length: int = 32768
    enable_thinking: bool = False
    show_thinking: bool = False


@dataclass
class EngineConfig:
    """Which brain powers Avi: the local HF model or a hosted free API.

    ``provider`` selects the inference engine:
      - ``"local"``  — run the open-weight checkpoint in ``ModelConfig`` on
        this machine (offline, slow on CPU).
      - ``"gemini"`` — Google Gemini via the free-tier API (fast, strong).
        Needs an API key in the env var named by ``api_key_env`` or in a
        ``.env`` file at the project root.
    """

    provider: str = "local"
    gemini_model: str = "gemini-3.5-flash"
    gemini_fallback_model: str = "gemini-2.5-flash"
    api_key_env: str = "GEMINI_API_KEY"


@dataclass
class GenerationConfig:
    """Default sampling parameters (per-call overrides are allowed)."""

    temperature: float = 0.7
    top_p: float = 0.8
    top_k: int = 20
    max_tokens: int = 1024


@dataclass
class PromptConfig:
    """Prompt file locations, relative to the project root."""

    directory: str = "prompts"
    system_prompt: str = "system_prompt.txt"


@dataclass
class MemoryConfig:
    """Long-term memory storage settings."""

    enabled: bool = True
    directory: str = "memory"
    max_recalled: int = 5


@dataclass
class AviConfig:
    """Top-level configuration for the Avi 1.0 assistant."""

    identity: AssistantIdentity = field(default_factory=AssistantIdentity)
    model: ModelConfig = field(default_factory=ModelConfig)
    engine: EngineConfig = field(default_factory=EngineConfig)
    generation: GenerationConfig = field(default_factory=GenerationConfig)
    prompts: PromptConfig = field(default_factory=PromptConfig)
    memory: MemoryConfig = field(default_factory=MemoryConfig)

    def resolve_path(self, relative: str) -> Path:
        """Resolve a config-relative path against the project root."""
        path = Path(relative)
        return path if path.is_absolute() else PROJECT_ROOT / path


def _section(data: Dict[str, Any], key: str) -> Dict[str, Any]:
    """Return a config section as a dict, tolerating missing/None sections."""
    value = data.get(key)
    return value if isinstance(value, dict) else {}


def _build(cls, data: Dict[str, Any]):
    """Instantiate a dataclass from a dict, ignoring unknown keys."""
    known = {f for f in cls.__dataclass_fields__}
    return cls(**{k: v for k, v in data.items() if k in known})


def load_config(path: Optional[str] = None) -> AviConfig:
    """Load configuration from YAML.

    Resolution order:
    1. Explicit ``path`` argument.
    2. ``AVI_CONFIG`` environment variable.
    3. ``config.yaml`` in the project root.
    4. Built-in defaults (no file needed).
    """
    candidate = path or os.environ.get("AVI_CONFIG") or str(
        PROJECT_ROOT / DEFAULT_CONFIG_FILENAME
    )
    config_path = Path(candidate)

    if not config_path.exists():
        return AviConfig()

    with open(config_path, "r", encoding="utf-8") as fh:
        raw = yaml.safe_load(fh) or {}

    return AviConfig(
        identity=_build(AssistantIdentity, _section(raw, "assistant")),
        model=_build(ModelConfig, _section(raw, "model")),
        engine=_build(EngineConfig, _section(raw, "engine")),
        generation=_build(GenerationConfig, _section(raw, "generation")),
        prompts=_build(PromptConfig, _section(raw, "prompts")),
        memory=_build(MemoryConfig, _section(raw, "memory")),
    )
