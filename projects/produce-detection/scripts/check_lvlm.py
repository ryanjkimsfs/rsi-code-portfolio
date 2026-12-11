#!/usr/bin/env python3
"""Preflight for the LVLM rows: verify keys work and list the REAL model ids.

The names in the ideation doc (gpt-5.5, gemini-3.1-pro, gemma-4-31b-it, ...) are
targets — the exact id your provider serves may differ. Run this after pasting
keys into .env to (a) confirm each key is valid and (b) print the model ids you
can actually put in configs/models.yaml.

    python scripts/check_lvlm.py                 # check every provider with a key set
    python scripts/check_lvlm.py --grep gemma    # filter the listed ids

Providers checked (only if the relevant env var is set in .env):
    OPENAI_API_KEY            -> OpenAI  (GPT 5.5 / 5.4-mini)
    GOOGLE_API_KEY            -> Gemini + Gemma via Google AI Studio
    LOCAL_OPENAI_BASE_URL     -> any OpenAI-compatible host (OpenRouter / vLLM /
                                 Ollama / Together ...) for gpt-oss / Gemma
"""

from __future__ import annotations

import argparse
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

# Use certifi's CA bundle so SDK HTTPS calls don't trip on cert issues.
os.environ.setdefault("SSL_CERT_FILE", __import__("certifi").where())
os.environ.setdefault("REQUESTS_CA_BUNDLE", os.environ["SSL_CERT_FILE"])

from src.config import load_dotenv  # noqa: E402


def _show(title: str, ids, grep: str | None):
    if grep:
        ids = [i for i in ids if grep.lower() in i.lower()]
    print(f"\n=== {title}: {len(ids)} model(s) ===")
    for i in sorted(ids):
        print("  ", i)


def check_openai(grep):
    key = os.environ.get("OPENAI_API_KEY")
    if not key:
        print("\n[OpenAI]  OPENAI_API_KEY not set — skipping")
        return
    try:
        from openai import OpenAI
        ids = [m.id for m in OpenAI(api_key=key).models.list()]
        _show("OpenAI (put a GPT id in the gpt-5.5 / gpt-5.4-mini entries)", ids, grep)
    except Exception as e:
        print(f"\n[OpenAI]  ERROR: {type(e).__name__}: {e}")


def check_google(grep):
    key = os.environ.get("GOOGLE_API_KEY")
    if not key:
        print("\n[Google]  GOOGLE_API_KEY not set — skipping")
        return
    try:
        from google import genai
        ids = [m.name.replace("models/", "") for m in genai.Client(api_key=key).models.list()]
        _show("Google AI Studio (Gemini + Gemma ids)", ids, grep)
    except Exception as e:
        print(f"\n[Google]  ERROR: {type(e).__name__}: {e}")


def check_local(grep):
    base = os.environ.get("LOCAL_OPENAI_BASE_URL")
    if not base:
        print("\n[Local/Hosted]  LOCAL_OPENAI_BASE_URL not set — skipping")
        return
    try:
        from openai import OpenAI
        key = os.environ.get("LOCAL_OPENAI_API_KEY", "EMPTY")
        ids = [m.id for m in OpenAI(base_url=base, api_key=key).models.list()]
        _show(f"OpenAI-compatible host @ {base} (gpt-oss / Gemma ids)", ids, grep)
    except Exception as e:
        print(f"\n[Local/Hosted]  ERROR: {type(e).__name__}: {e}")


def main():
    ap = argparse.ArgumentParser(description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--grep", help="only show ids containing this substring")
    args = ap.parse_args()

    load_dotenv()
    print("Preflight — a valid key prints a model list; an error means fix the key/url.")
    check_openai(args.grep)
    check_google(args.grep)
    check_local(args.grep)
    print("\nNext: paste the exact ids you see into configs/models.yaml `model:` "
          "fields, then run scripts/run_detection.py.")


if __name__ == "__main__":
    main()
