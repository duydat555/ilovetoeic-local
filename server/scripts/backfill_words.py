"""Fill listening_sentences.words (per-word timings) for lessons that have none. Needs ai-service reachable.

Usage (inside the backend container): python scripts/backfill_words.py [--set-id ID] [--limit N]
"""
import argparse
import asyncio
import os
import sys

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app.services import listening_backfill  # noqa: E402


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--set-id", default=None)
    parser.add_argument("--limit", type=int, default=None)
    args = parser.parse_args()
    asyncio.run(listening_backfill.backfill(args.set_id, args.limit))
    print(listening_backfill.state)


if __name__ == "__main__":
    main()
