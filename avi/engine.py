"""Inference engine for Avi 1.0.

Thin wrapper around Hugging Face ``transformers``. This is the only module
that touches the foundation model, and it uses the stock Qwen3 weights and
architecture unmodified — full Hugging Face compatibility is preserved.
``model.path`` in config.yaml accepts any HF repo id or local checkpoint dir.

The model loads lazily on first generation so the CLI banner, config
inspection, and memory operations stay instant.
"""

from __future__ import annotations

import re
import threading
from pathlib import Path
from typing import Dict, Iterator, List, Optional

from .config import PROJECT_ROOT, GenerationConfig, ModelConfig

_THINK_BLOCK = re.compile(r"<think>.*?</think>\s*", re.DOTALL)
_THINK_CLOSE = "</think>"

# Hub id of the Avixr-0.6B base weights, used when a configured local
# checkpoint (models/...) has not been downloaded yet.
FALLBACK_HUB_REPO = "Qwen/Qwen3-0.6B"


class InferenceEngine:
    """Loads the foundation model and runs (streaming) generation."""

    def __init__(self, model_config: ModelConfig, generation: GenerationConfig):
        self.model_config = model_config
        self.generation = generation
        self._model = None
        self._tokenizer = None
        self._load_lock = threading.Lock()

    # ------------------------------------------------------------------
    # Lazy loading
    # ------------------------------------------------------------------
    @property
    def is_loaded(self) -> bool:
        return self._model is not None

    def _ensure_loaded(self) -> None:
        if self._model is not None:
            return
        with self._load_lock:
            if self._model is not None:  # lost the race, already loaded
                return
            self._load()

    def _resolve_model_path(self) -> str:
        """Resolve a local checkpoint dir against the project root.

        Lets config.yaml use ``models/Avixr-0.6B`` regardless of the caller's
        working directory. If a ``models/...`` path has not been downloaded
        yet (see scripts/download_model.py), fall back to the hub weights so
        a fresh clone runs out of the box; anything else that doesn't exist
        locally is treated as a Hugging Face repo id.
        """
        configured = self.model_config.path
        candidate = Path(configured)
        if candidate.is_absolute():
            return configured
        local = PROJECT_ROOT / candidate
        if local.exists():
            return str(local)
        if configured.replace("\\", "/").startswith("models/"):
            print(
                f"[avi] local checkpoint {configured!r} not found; "
                f"using hub weights {FALLBACK_HUB_REPO!r} "
                "(run scripts/download_model.py for an offline copy)"
            )
            return FALLBACK_HUB_REPO
        return configured

    def _load(self) -> None:
        # Imported here so that config/memory/CLI features work without
        # torch installed, and startup stays fast.
        from transformers import AutoModelForCausalLM, AutoTokenizer

        try:
            # Keep HF progress bars out of the chat transcript.
            from transformers.utils import logging as hf_logging

            hf_logging.disable_progress_bar()
        except Exception:
            pass

        path = self._resolve_model_path()
        self._tokenizer = AutoTokenizer.from_pretrained(path)

        kwargs: Dict = {"dtype": "auto"}
        if self.model_config.device == "auto":
            try:
                # device_map="auto" requires `accelerate`; fall back below.
                self._model = AutoModelForCausalLM.from_pretrained(
                    path, device_map="auto", **kwargs
                )
                self._model.eval()
                return
            except (ImportError, ValueError):
                pass

        self._model = AutoModelForCausalLM.from_pretrained(path, **kwargs)
        if self.model_config.device not in ("auto", "cpu"):
            self._model = self._model.to(self.model_config.device)
        self._model.eval()

    # ------------------------------------------------------------------
    # Prompt assembly
    # ------------------------------------------------------------------
    def _build_inputs(self, messages: List[Dict[str, str]]):
        text = self._tokenizer.apply_chat_template(
            messages,
            tokenize=False,
            add_generation_prompt=True,
            enable_thinking=self.model_config.enable_thinking,
        )
        return self._tokenizer([text], return_tensors="pt").to(self._model.device)

    def _sampling_kwargs(self, overrides: Optional[Dict] = None) -> Dict:
        params = {
            "temperature": self.generation.temperature,
            "top_p": self.generation.top_p,
            "top_k": self.generation.top_k,
            "max_new_tokens": self.generation.max_tokens,
        }
        if overrides:
            params.update({k: v for k, v in overrides.items() if v is not None})
        # temperature 0 means greedy decoding.
        if params["temperature"] and params["temperature"] > 0:
            params["do_sample"] = True
        else:
            params["do_sample"] = False
            params.pop("temperature")
            params.pop("top_p")
            params.pop("top_k")
        return params

    @staticmethod
    def strip_thinking(text: str) -> str:
        """Remove Qwen3 <think>...</think> reasoning blocks from output."""
        return _THINK_BLOCK.sub("", text).lstrip()

    # ------------------------------------------------------------------
    # Generation
    # ------------------------------------------------------------------
    def generate(self, messages: List[Dict[str, str]], **overrides) -> str:
        """Run a full (non-streaming) generation and return the text."""
        self._ensure_loaded()
        import torch

        inputs = self._build_inputs(messages)
        with torch.no_grad():
            output_ids = self._model.generate(
                **inputs, **self._sampling_kwargs(overrides)
            )
        new_tokens = output_ids[0][inputs["input_ids"].shape[1]:]
        text = self._tokenizer.decode(new_tokens, skip_special_tokens=True)
        if not self.model_config.show_thinking:
            text = self.strip_thinking(text)
        return text.strip()

    def stream(self, messages: List[Dict[str, str]], **overrides) -> Iterator[str]:
        """Yield generated text incrementally as it is produced."""
        self._ensure_loaded()
        from transformers import TextIteratorStreamer

        inputs = self._build_inputs(messages)
        streamer = TextIteratorStreamer(
            self._tokenizer,
            skip_prompt=True,
            skip_special_tokens=True,
            timeout=300.0,
        )
        thread = threading.Thread(
            target=self._model.generate,
            kwargs={**inputs, "streamer": streamer, **self._sampling_kwargs(overrides)},
            daemon=True,
        )
        thread.start()

        # When thinking mode is on but hidden, swallow chunks until the
        # closing </think> tag has fully streamed past.
        hide_thinking = (
            self.model_config.enable_thinking and not self.model_config.show_thinking
        )
        pending = ""
        for chunk in streamer:
            if hide_thinking:
                pending += chunk
                if _THINK_CLOSE in pending:
                    hide_thinking = False
                    remainder = pending.split(_THINK_CLOSE, 1)[1].lstrip("\n")
                    if remainder:
                        yield remainder
                continue
            yield chunk
        thread.join()
