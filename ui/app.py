"""Web chat UI for Avi 1.0 (Gradio).

Run from the project root:

    pip install gradio
    python ui/app.py

Opens a local browser chat backed by the same Avi assistant as the CLI.
"""

from __future__ import annotations

import sys
from pathlib import Path

# Allow running as a script from the project root without installation.
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from avi import Avi  # noqa: E402


def main() -> None:
    try:
        import gradio as gr
    except ImportError:
        print("Gradio is not installed. Run: pip install gradio")
        sys.exit(1)

    assistant = Avi()

    def respond(message, history):
        # Gradio keeps its own visible history; Avi keeps the model-side
        # conversation, so we just stream the new turn.
        partial = ""
        for chunk in assistant.stream(message):
            partial += chunk
            yield partial

    demo = gr.ChatInterface(
        fn=respond,
        title=assistant.name,
        description=f"Created by {assistant.creator} · powered by "
        f"{assistant.config.identity.model_name}",
    )
    demo.launch()


if __name__ == "__main__":
    main()
