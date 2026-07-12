"""HTTP API for Avi 1.0 (FastAPI).

A small, stateless chat API: clients send the running history with each
request, so the server holds no per-session state and scales horizontally.

Run from the project root:

    pip install fastapi uvicorn
    uvicorn api.server:app --host 0.0.0.0 --port 8000

Endpoints:
    GET  /health           liveness + identity info
    POST /v1/chat          {"message": "...", "history": [...]} -> reply
    POST /v1/chat/stream   same body, streams the reply as SSE
"""

from __future__ import annotations

import json
import sys
import threading
from pathlib import Path
from typing import Dict, List, Optional

from fastapi import FastAPI
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

# Allow `uvicorn api.server:app` from the project root without installation.
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from avi import Avi  # noqa: E402

app = FastAPI(
    title="Avi 1.0 API",
    description="HTTP interface to Avi 1.0, an intelligent AI assistant "
    "created by KV Avinash Sarma.",
    version="1.0.0",
)

_assistant = Avi()
# The underlying engine is not re-entrant; serialize generations.
_generate_lock = threading.Lock()


class ChatRequest(BaseModel):
    """A chat turn. `history` is the prior conversation, oldest first."""

    message: str = Field(..., min_length=1, description="The user's message")
    history: List[Dict[str, str]] = Field(
        default_factory=list,
        description='Prior turns: [{"role": "user"|"assistant", "content": "..."}]',
    )
    temperature: Optional[float] = None
    top_p: Optional[float] = None
    max_tokens: Optional[int] = None


class ChatResponse(BaseModel):
    reply: str
    model: str


def _build_messages(request: ChatRequest) -> List[Dict[str, str]]:
    """System prompt + client-provided history + the new user message."""
    system = _assistant._system_prompt_for(request.message)
    messages = [{"role": "system", "content": system}]
    messages += [
        {"role": turn["role"], "content": turn["content"]}
        for turn in request.history
        if turn.get("role") in ("user", "assistant") and turn.get("content")
    ]
    messages.append({"role": "user", "content": request.message})
    return messages


def _overrides(request: ChatRequest) -> Dict:
    return {
        "temperature": request.temperature,
        "top_p": request.top_p,
        "max_new_tokens": request.max_tokens,
    }


@app.get("/health")
def health() -> Dict[str, str]:
    return {
        "status": "ok",
        "assistant": _assistant.name,
        "model": _assistant.config.identity.model_name,
        "creator": _assistant.creator,
    }


@app.post("/v1/chat", response_model=ChatResponse)
def chat(request: ChatRequest) -> ChatResponse:
    with _generate_lock:
        raw = _assistant.engine.generate(
            _build_messages(request), **_overrides(request)
        )
    reply = _assistant.personality.enforce_identity(raw)
    return ChatResponse(reply=reply, model=_assistant.config.identity.model_name)


@app.post("/v1/chat/stream")
def chat_stream(request: ChatRequest) -> StreamingResponse:
    def event_source():
        with _generate_lock:
            chunks = _assistant.engine.stream(
                _build_messages(request), **_overrides(request)
            )
            for piece in _assistant.personality.sanitize_stream(chunks):
                yield f"data: {json.dumps({'delta': piece})}\n\n"
        yield "data: [DONE]\n\n"

    return StreamingResponse(event_source(), media_type="text/event-stream")
