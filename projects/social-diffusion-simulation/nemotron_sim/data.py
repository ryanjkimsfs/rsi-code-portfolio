"""Load and normalise the Nemotron-Personas population.

Each locale dataset has a slightly different schema (location fields especially).
We stream a sample from each locale and project it onto one common schema so the
rest of the pipeline is locale-agnostic.
"""
from __future__ import annotations

import ast
import os
from typing import Any

import pandas as pd

from .config import DataConfig

# Candidate source columns for our normalised "region" (coarse) and "locality"
# (fine) location fields, in priority order. First match wins per locale.
_REGION_CANDIDATES = [
    "state", "province", "prefecture", "departement", "department",
    "region", "planning_area", "industry",
]
_LOCALITY_CANDIDATES = [
    "city", "municipality", "commune", "district", "area", "zone",
    "planning_area", "region",
]

# The columns we keep from every locale (when present).
_KEEP = [
    "uuid", "sex", "age", "marital_status", "education_level", "occupation",
    "persona", "cultural_background", "career_goals_and_ambitions",
    "hobbies_and_interests_list", "skills_and_expertise_list",
]


def _parse_list(value: Any) -> list[str]:
    """Persona *_list fields are stringified lists; parse them robustly."""
    if value is None:
        return []
    if isinstance(value, (list, tuple)):
        return [str(x).strip().lower() for x in value if str(x).strip()]
    s = str(value).strip()
    if not s or s in ("[]", "nan", "None"):
        return []
    for parser in (ast.literal_eval,):
        try:
            parsed = parser(s)
            if isinstance(parsed, (list, tuple)):
                return [str(x).strip().lower() for x in parsed if str(x).strip()]
        except (ValueError, SyntaxError):
            pass
    # Fall back to delimiter splitting.
    for sep in (";", ",", "|"):
        if sep in s:
            return [p.strip().lower().strip("[]'\"") for p in s.split(sep) if p.strip()]
    return [s.lower()]


def _first_present(row: dict, candidates: list[str]) -> str:
    for c in candidates:
        v = row.get(c)
        if v is not None and str(v).strip() and str(v) != "nan":
            return str(v).strip()
    return "unknown"


def _wanted_columns(available: list[str]) -> list[str]:
    """The source columns we need, restricted to those present in this locale."""
    base = [
        "uuid", "sex", "age", "marital_status", "education_level",
        "occupation", "persona", "hobbies_and_interests_list",
        "skills_and_expertise_list",
    ]
    loc = _REGION_CANDIDATES + _LOCALITY_CANDIDATES
    avail = set(available)
    return [c for c in dict.fromkeys(base + loc) if c in avail]


def _normalise_row(ex: dict, locale: str) -> dict:
    return {
        "uuid": ex.get("uuid"),
        "locale": locale,
        "sex": (ex.get("sex") or "unknown"),
        "age": int(ex.get("age") or 0),
        "marital_status": ex.get("marital_status") or "unknown",
        "education_level": ex.get("education_level") or "unknown",
        "occupation": ex.get("occupation") or "unknown",
        "region": _first_present(ex, _REGION_CANDIDATES),
        "locality": _first_present(ex, _LOCALITY_CANDIDATES),
        "hobbies": _parse_list(ex.get("hobbies_and_interests_list")),
        "skills": _parse_list(ex.get("skills_and_expertise_list")),
        "persona": (ex.get("persona") or "")[:400],
    }


def _stream_locale(locale: str, cfg: DataConfig) -> list[dict]:
    """Sample ``per_locale`` personas from one locale via efficient parquet reads.

    Reads only the first parquet file's leading row groups and only the columns
    we need, using HTTP range requests through the HF filesystem — so we transfer
    a few MB per locale instead of whole multi-hundred-MB shards.
    """
    import pyarrow.parquet as pq
    from huggingface_hub import HfFileSystem

    fs = HfFileSystem()
    repo = f"datasets/{cfg.hf_prefix}{locale}"
    files = sorted(fs.glob(f"{repo}/**/*.parquet"))
    if not files:
        raise FileNotFoundError(f"no parquet files found for {locale}")

    rows: list[dict] = []
    for fpath in files:
        with fs.open(fpath) as fh:
            pf = pq.ParquetFile(fh)
            cols = _wanted_columns(pf.schema_arrow.names)
            for rg in range(pf.num_row_groups):
                tbl = pf.read_row_group(rg, columns=cols)
                for ex in tbl.to_pylist():
                    rows.append(_normalise_row(ex, locale))
                    if len(rows) >= cfg.per_locale:
                        return rows
        if len(rows) >= cfg.per_locale:
            break
    return rows


def _locale_cache_path(cfg: DataConfig, locale: str) -> str:
    cache_dir = os.path.join(os.path.dirname(cfg.cache_path) or ".", "locales")
    return os.path.join(cache_dir, f"{locale}.parquet")


def _load_one_locale(cfg: DataConfig, locale: str, verbose: bool) -> pd.DataFrame:
    """Load one locale, from a per-locale cache when it holds enough rows.

    Per-locale caching makes runs resumable: a network blip on locale N does not
    throw away locales 1..N-1, and re-running only re-fetches what's missing.
    """
    cpath = _locale_cache_path(cfg, locale)
    if cfg.use_cache and os.path.exists(cpath):
        cached = pd.read_parquet(cpath)
        if len(cached) >= cfg.per_locale:
            if verbose:
                print(f"[data] {locale}: {cfg.per_locale} personas from cache")
            return cached.head(cfg.per_locale).copy()

    if verbose:
        print(f"[data] {locale}: downloading {cfg.per_locale} personas ...")
    rows = _stream_locale(locale, cfg)
    df = pd.DataFrame(rows)
    if cfg.use_cache and len(df):
        os.makedirs(os.path.dirname(cpath), exist_ok=True)
        df.to_parquet(cpath, index=False)
    return df


def load_population(cfg: DataConfig, verbose: bool = True) -> pd.DataFrame:
    """Return the normalised agent population, using local caches when available."""
    frames: list[pd.DataFrame] = []
    failed: list[str] = []
    for loc in cfg.locales:
        try:
            frames.append(_load_one_locale(cfg, loc, verbose))
        except Exception as e:  # keep going if one locale is unavailable
            failed.append(loc)
            print(f"[data] WARNING: could not load {loc}: {str(e)[:140]}")

    if failed:
        print(f"[data] NOTE: {len(failed)} locale(s) unavailable this run: {failed}")
        print("[data]       re-run to fetch them; already-cached locales are reused.")

    df = pd.concat(frames, ignore_index=True) if frames else pd.DataFrame()
    df = df.reset_index(drop=True)
    df["agent_id"] = range(len(df))

    # Also write a combined snapshot for convenience / downstream tools.
    if cfg.use_cache and len(df):
        os.makedirs(os.path.dirname(cfg.cache_path) or ".", exist_ok=True)
        df.to_parquet(cfg.cache_path, index=False)
    if verbose:
        print(f"[data] assembled {len(df):,} agents across {df['locale'].nunique()} locales")
    return df
