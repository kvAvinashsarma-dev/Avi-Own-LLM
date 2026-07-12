"""Long-term memory for Avi 1.0.

Memories are user facts or preferences persisted across sessions as one JSON
object per line in ``memory/memories.jsonl``. Recall is a lightweight keyword
overlap score — deliberately dependency-free; swap in an embedding index here
if semantic recall is ever needed.
"""

from __future__ import annotations

import json
import re
import time
from pathlib import Path
from typing import Dict, List

_WORD = re.compile(r"[a-z0-9']+")


def _tokenize(text: str) -> set:
    return set(_WORD.findall(text.lower()))


class MemoryManager:
    """Persists facts across sessions and recalls the relevant ones."""

    FILENAME = "memories.jsonl"

    def __init__(self, directory: Path, enabled: bool = True, max_recalled: int = 5):
        self.enabled = enabled
        self.max_recalled = max_recalled
        self.directory = Path(directory)
        self.path = self.directory / self.FILENAME
        self._memories: List[Dict] = []
        if self.enabled:
            self._load()

    # ------------------------------------------------------------------
    # Persistence
    # ------------------------------------------------------------------
    def _load(self) -> None:
        if not self.path.exists():
            return
        with open(self.path, "r", encoding="utf-8") as fh:
            for line in fh:
                line = line.strip()
                if not line:
                    continue
                try:
                    self._memories.append(json.loads(line))
                except json.JSONDecodeError:
                    continue  # skip corrupt lines rather than crash

    def _append_to_disk(self, record: Dict) -> None:
        self.directory.mkdir(parents=True, exist_ok=True)
        with open(self.path, "a", encoding="utf-8") as fh:
            fh.write(json.dumps(record, ensure_ascii=False) + "\n")

    # ------------------------------------------------------------------
    # API
    # ------------------------------------------------------------------
    def remember(self, fact: str) -> None:
        """Store a fact permanently."""
        if not self.enabled or not fact.strip():
            return
        record = {"fact": fact.strip(), "created_at": time.time()}
        self._memories.append(record)
        self._append_to_disk(record)

    def recall(self, query: str) -> List[str]:
        """Return up to ``max_recalled`` facts relevant to ``query``."""
        if not self.enabled or not self._memories:
            return []
        query_words = _tokenize(query)
        if not query_words:
            return []

        scored = []
        for record in self._memories:
            overlap = len(query_words & _tokenize(record["fact"]))
            if overlap > 0:
                scored.append((overlap, record["fact"]))
        scored.sort(key=lambda pair: pair[0], reverse=True)
        return [fact for _, fact in scored[: self.max_recalled]]

    def format_for_prompt(self, query: str) -> str:
        """Render recalled facts as a system-prompt section (or '')."""
        facts = self.recall(query)
        if not facts:
            return ""
        lines = "\n".join(f"- {fact}" for fact in facts)
        return f"\n\nThings you remember about the user:\n{lines}"

    def all(self) -> List[str]:
        return [record["fact"] for record in self._memories]

    def forget_all(self) -> None:
        """Erase every stored memory (in RAM and on disk)."""
        self._memories.clear()
        if self.path.exists():
            self.path.unlink()
