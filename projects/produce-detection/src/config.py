"""Tiny helpers to load YAML configs and `.env` secrets.

Kept dependency-light on purpose: YAML via pyyaml, and a hand-rolled `.env`
reader so the repo imports even without python-dotenv installed.
"""

from __future__ import annotations

import os
from pathlib import Path
from typing import Any, Dict

import yaml

# Repository root = two levels up from this file (src/config.py -> repo/).
ROOT = Path(__file__).resolve().parent.parent


def load_yaml(path: str | Path) -> Dict[str, Any]:
    """Load a YAML file, resolving relative paths against the repo root."""
    p = Path(path)
    if not p.is_absolute():
        p = ROOT / p
    with open(p, "r", encoding="utf-8") as fh:
        return yaml.safe_load(fh)


def load_dotenv(path: str | Path = ".env") -> None:
    """Read simple KEY=VALUE lines from `.env` into os.environ.

    Existing environment variables win, so real exported values are not
    clobbered. Missing file is a no-op.
    """
    p = Path(path)
    if not p.is_absolute():
        p = ROOT / p
    if not p.exists():
        return
    for line in p.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        key, value = key.strip(), value.strip().strip('"').strip("'")
        os.environ.setdefault(key, value)


def resolve_path(path: str | Path) -> Path:
    """Absolute path, relative to the repo root when not already absolute."""
    p = Path(path)
    return p if p.is_absolute() else ROOT / p
