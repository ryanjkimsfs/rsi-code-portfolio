"""Build a homophily-biased scale-free social graph over the personas.

Model: preferential attachment (Barabasi-Albert style) *modulated by attribute
similarity*. New nodes preferentially attach to high-degree hubs, but among the
degree-weighted candidates they favour similar personas (same locale/region,
close age, shared interests, similar education/occupation). This yields the two
empirical hallmarks of real social platforms simultaneously:

  * a heavy-tailed degree distribution (a few influencers, many peripheral users),
  * strong homophily / community structure.

Edge weight = tie strength = the pairwise similarity, later used to modulate
transmission probability.

Complexity is ~O(N * candidate_pool * interest_bins), i.e. near-linear in N, so
it scales to tens of thousands of agents without an O(N^2) similarity matrix.
"""
from __future__ import annotations

import numpy as np

from .config import NetworkConfig
from .features import AgentFeatures


def _similarity(i: int, cand: np.ndarray, feats: AgentFeatures, net: NetworkConfig) -> np.ndarray:
    """Similarity in [0,1] between agent ``i`` and each candidate index in ``cand``."""
    w = np.array([net.w_locale, net.w_region, net.w_age, net.w_education,
                  net.w_occupation, net.w_interests], dtype=np.float64)
    w = w / w.sum()

    same_locale = (feats.locale_code[cand] == feats.locale_code[i]).astype(np.float64)
    same_region = (feats.region_code[cand] == feats.region_code[i]).astype(np.float64)
    age_sim = np.exp(-np.abs(feats.age[cand] - feats.age[i]) / net.age_scale)
    edu_sim = (feats.edu_code[cand] == feats.edu_code[i]).astype(np.float64)
    same_occ = (feats.occ_code[cand] == feats.occ_code[i]).astype(np.float64)
    int_sim = feats.interests[cand] @ feats.interests[i]     # cosine (unit rows)
    int_sim = np.clip(int_sim, 0.0, 1.0)

    sim = (
        w[0] * same_locale + w[1] * same_region + w[2] * age_sim
        + w[3] * edu_sim + w[4] * same_occ + w[5] * int_sim
    )
    return np.clip(sim, 0.0, 1.0)


def build_network(feats: AgentFeatures, net: NetworkConfig, rng: np.random.Generator):
    """Return (adjacency, edge_weight) as CSR-like neighbour lists.

    adjacency[u] -> np.ndarray of neighbour ids
    weights[u]   -> np.ndarray of tie strengths aligned with adjacency[u]
    """
    n = len(feats.age)
    m = min(net.m, n - 1)
    order = rng.permutation(n)                 # growth order

    # Degree-proportional "repeated node list" — the classic BA sampling trick:
    # sampling uniformly from this list is equivalent to sampling proportional to
    # degree. We seed it with the initial clique so early nodes are reachable.
    repeated: list[int] = []
    neighbours: dict[int, set[int]] = {int(a): set() for a in order}
    weight_of: dict[tuple[int, int], float] = {}

    # Initial fully-connected seed clique of size m.
    seed_clique = order[: m + 1]
    for a in seed_clique:
        for b in seed_clique:
            if a == b:
                continue
            neighbours[int(a)].add(int(b))
        repeated.extend([int(a)] * m)
    for idx, a in enumerate(seed_clique):
        for b in seed_clique[idx + 1:]:
            s = float(_similarity(int(a), np.array([int(b)]), feats, net)[0])
            weight_of[(int(a), int(b))] = s
            weight_of[(int(b), int(a))] = s

    repeated_arr = np.array(repeated, dtype=np.int64)

    for a in order[m + 1:]:
        a = int(a)
        existing = repeated_arr if repeated_arr.size else seed_clique.astype(np.int64)

        # Draw a candidate pool: mostly degree-weighted (hubs), some uniform
        # (keeps the graph connected and adds exploration).
        pool_k = min(net.candidate_pool, existing.size)
        pref = existing[rng.integers(0, existing.size, size=pool_k)]
        n_uniform = max(4, pool_k // 4)
        unif = rng.integers(0, n, size=n_uniform)
        cand = np.unique(np.concatenate([pref, unif]))
        cand = cand[cand != a]
        if cand.size == 0:
            continue

        sim = _similarity(a, cand, feats, net)
        # Blend preferential attachment (implicit in candidate frequencies) with
        # explicit homophily. score = (1-h) uniform-ish + h * similarity.
        score = (1.0 - net.homophily) + net.homophily * sim
        score = score / score.sum()

        pick_n = min(m, cand.size)
        chosen = rng.choice(cand, size=pick_n, replace=False, p=score)

        new_reps: list[int] = []
        for c in chosen:
            c = int(c)
            if c in neighbours[a]:
                continue
            neighbours[a].add(c)
            neighbours[c].add(a)
            s = float(sim[np.where(cand == c)[0][0]])
            weight_of[(a, c)] = s
            weight_of[(c, a)] = s
            new_reps.append(c)
        # Update degree-proportional list: both endpoints gained an edge.
        repeated_arr = np.concatenate(
            [repeated_arr, np.array(new_reps + [a] * len(new_reps), dtype=np.int64)]
        )

    # Freeze into aligned numpy arrays for fast simulation.
    adjacency: list[np.ndarray] = [None] * n
    weights: list[np.ndarray] = [None] * n
    for u in range(n):
        nbrs = np.fromiter(neighbours[u], dtype=np.int64, count=len(neighbours[u]))
        w = np.fromiter(
            (weight_of.get((u, int(v)), 0.1) for v in nbrs),
            dtype=np.float32, count=len(nbrs),
        )
        adjacency[u] = nbrs
        weights[u] = w
    return adjacency, weights


def degree_array(adjacency) -> np.ndarray:
    return np.array([len(a) for a in adjacency], dtype=np.int64)
