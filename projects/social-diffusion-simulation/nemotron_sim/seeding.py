"""Choose the "selected few" who are initially given the information."""
from __future__ import annotations

import numpy as np
import pandas as pd

from .config import SeedConfig
from .features import AgentFeatures
from .network import degree_array


def select_seeds(
    df: pd.DataFrame,
    adjacency,
    feats: AgentFeatures,
    affinity: np.ndarray,
    cfg: SeedConfig,
    rng: np.random.Generator,
) -> np.ndarray:
    """Return the array of seed agent ids according to the chosen strategy."""
    n = len(df)
    k = min(cfg.k, n)
    deg = degree_array(adjacency)

    if cfg.strategy == "random":
        return rng.choice(n, size=k, replace=False)

    if cfg.strategy == "hubs":
        return np.argsort(-deg)[:k]

    if cfg.strategy == "influencers":
        # High reach *and* high personal propensity to actually post it.
        score = deg * (0.5 + feats.susceptibility) * (0.5 + affinity)
        return np.argsort(-score)[:k]

    if cfg.strategy == "central":
        # Approximate centrality: hub score weighted by neighbours' degrees
        # (a cheap 1-step personalised PageRank flavour).
        score = np.array(
            [deg[u] + deg[adjacency[u]].sum() if len(adjacency[u]) else deg[u]
             for u in range(n)],
            dtype=np.float64,
        )
        return np.argsort(-score)[:k]

    if cfg.strategy == "targeted":
        lo, hi = cfg.target_age_range
        mask = (df["age"].to_numpy() >= lo) & (df["age"].to_numpy() <= hi)
        if cfg.target_locales:
            mask &= df["locale"].isin(cfg.target_locales).to_numpy()
        pool = np.where(mask)[0]
        if pool.size == 0:
            pool = np.arange(n)
        score = deg[pool] * (0.5 + affinity[pool])
        return pool[np.argsort(-score)[:k]]

    raise ValueError(f"unknown seed strategy: {cfg.strategy}")
