"""Resolve open-vocabulary predicted labels to our ground-truth classes.

LVLMs say "green onions" / "scallion" / "spring onion"; the GT class is
`green_onion`. `configs/class_synonyms.yaml` lists the aliases; here we build a
reverse lookup and normalise a predicted word. Unknown words are returned as a
normalised form of themselves, so under class-aware scoring they correctly count
as false positives (a wrong name), never silently matching a GT box.
"""

from __future__ import annotations

from typing import Dict

from ..config import load_yaml


def _norm(s: str) -> str:
    return " ".join(str(s).lower().strip().split())


def load_synonyms(path: str = "configs/class_synonyms.yaml") -> Dict[str, str]:
    """Return {normalised_alias: gt_class}. Each GT class also maps to itself."""
    raw = load_yaml(path) or {}
    reverse: Dict[str, str] = {}
    for gt_class, aliases in raw.items():
        reverse[_norm(gt_class)] = gt_class
        for alias in (aliases or []):
            reverse[_norm(alias)] = gt_class
    return reverse


def resolve_label(predicted: str, reverse_map: Dict[str, str]) -> str:
    """Map a predicted word to a GT class, or a normalised unknown label."""
    key = _norm(predicted)
    return reverse_map.get(key, key)
