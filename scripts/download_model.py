"""Download the Avixr-0.6B foundation weights for offline use.

Avixr-0.6B uses the open-weight Qwen3-0.6B checkpoint (Apache-2.0),
unmodified, so the download comes straight from the official Hugging Face
repo. After downloading, point `model.path` in config.yaml at the local
directory (models/Avixr-0.6B) to run fully offline.

Usage:
    python scripts/download_model.py
    python scripts/download_model.py --repo Qwen/Qwen3-1.7B --dest models/Avixr-1.7B
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_REPO = "Qwen/Qwen3-0.6B"
DEFAULT_DEST = PROJECT_ROOT / "models" / "Avixr-0.6B"


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repo", default=DEFAULT_REPO, help="HF repo id of the base weights")
    parser.add_argument("--dest", default=str(DEFAULT_DEST), help="Local target directory")
    args = parser.parse_args()

    try:
        from huggingface_hub import snapshot_download
    except ImportError:
        print("huggingface_hub is not installed. Run: pip install huggingface_hub")
        sys.exit(1)

    dest = Path(args.dest)
    print(f"Downloading {args.repo} -> {dest} (about 1.5 GB, one-time)")
    snapshot_download(repo_id=args.repo, local_dir=str(dest))
    print("\nDone. To use the local copy, set in config.yaml:")
    print(f'  model:\n    path: "{dest.relative_to(PROJECT_ROOT).as_posix()}"')


if __name__ == "__main__":
    main()
