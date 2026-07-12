"""Terminal chat interface for Avi 1.0.

Run ``python avi.py`` from the project root (or ``avi`` once installed).
The model loads lazily on the first message, so the banner appears instantly.
"""

from __future__ import annotations

import argparse
import sys

from .assistant import Avi
from .config import load_config

BANNER_WIDTH = 25

HELP_TEXT = """\
Commands:
  /help              Show this help message
  /reset             Clear the current conversation
  /remember <fact>   Store a fact in long-term memory
  /memories          List everything Avi remembers
  /config            Show the active configuration
  /exit              Quit (also /quit, Ctrl+C, Ctrl+D)
Anything else is sent to Avi as a chat message.
"""


def _print_banner(assistant: Avi) -> None:
    print("=" * BANNER_WIDTH)
    print(assistant.name)
    print(f"Created by {assistant.creator}")
    print("=" * BANNER_WIDTH)
    print()


def _show_config(assistant: Avi) -> None:
    cfg = assistant.config
    print(f"  model path     : {cfg.model.path}")
    print(f"  context length : {cfg.model.context_length}")
    print(f"  temperature    : {cfg.generation.temperature}")
    print(f"  top_p          : {cfg.generation.top_p}")
    print(f"  max tokens     : {cfg.generation.max_tokens}")
    print(f"  thinking mode  : {cfg.model.enable_thinking}")
    print(f"  memory enabled : {cfg.memory.enabled}")


def _handle_command(assistant: Avi, line: str) -> bool:
    """Process a /command. Returns False when the loop should exit."""
    parts = line[1:].strip().split(maxsplit=1)
    command = parts[0].lower() if parts else ""
    argument = parts[1] if len(parts) > 1 else ""

    if command in ("exit", "quit", "q"):
        return False
    if command == "help":
        print(HELP_TEXT)
    elif command == "reset":
        assistant.reset()
        print("[conversation cleared]")
    elif command == "remember":
        if argument:
            assistant.remember(argument)
            print("[remembered]")
        else:
            print("Usage: /remember <fact>")
    elif command == "memories":
        facts = assistant.memory.all()
        if facts:
            for fact in facts:
                print(f"  - {fact}")
        else:
            print("[no memories stored yet]")
    elif command == "config":
        _show_config(assistant)
    else:
        print(f"Unknown command: /{command} (try /help)")
    return True


def _read_input() -> str:
    while True:
        try:
            line = input("You: ").strip()
        except (KeyboardInterrupt, EOFError):
            print("\nGoodbye!")
            sys.exit(0)
        if line:
            return line


def main(argv=None) -> None:
    parser = argparse.ArgumentParser(
        prog="avi",
        description="Avi 1.0 — terminal chat interface.",
    )
    parser.add_argument("-c", "--config", help="Path to config.yaml", default=None)
    parser.add_argument(
        "--no-stream",
        action="store_true",
        help="Print full replies instead of streaming tokens",
    )
    args = parser.parse_args(argv)

    assistant = Avi(config=load_config(args.config))
    _print_banner(assistant)
    print("Type /help for commands.\n")

    first_turn = True
    while True:
        line = _read_input()

        if line.startswith("/"):
            if not _handle_command(assistant, line):
                print("Goodbye!")
                return
            print()
            continue

        if first_turn and not assistant.engine.is_loaded:
            print(f"\n[loading {assistant.config.identity.model_name} - first message may take a moment]")
        first_turn = False

        print("\nAssistant: ", end="", flush=True)
        try:
            if args.no_stream:
                print(assistant.chat(line))
            else:
                for chunk in assistant.stream(line):
                    print(chunk, end="", flush=True)
                print()
        except KeyboardInterrupt:
            print("\n[generation interrupted]")
        print()


if __name__ == "__main__":
    main()
