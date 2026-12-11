#!/usr/bin/env python3
"""Run a battery of experiments on the Nemotron persona population and dump
consolidated results (JSON + CSV) for the dashboard.

Each configuration is run with several stochastic replicates; we report the
mean and standard deviation of penetration and other outcomes. Variables are
isolated: the social network is held fixed while we vary the message/model/seed
levers, and only rebuilt when the network itself is the independent variable
(the homophily sweep).
"""
from __future__ import annotations

import json
import numpy as np
import pandas as pd

from nemotron_sim.config import (
    ALL_LOCALES, DataConfig, NetworkConfig, MessageConfig, DiffusionConfig, SeedConfig,
)
from nemotron_sim.data import load_population
from nemotron_sim.features import build_features, message_affinity
from nemotron_sim.network import build_network, degree_array
from nemotron_sim.seeding import select_seeds
from nemotron_sim.diffusion import run_diffusion

PER_LOCALE = 300
N_REPLICATES = 6
MASTER_SEED = 42

# --- fixed baseline levers -------------------------------------------------
BASE_MSG = MessageConfig(
    name="tech-lifestyle",
    interest_tags=["technology", "music", "sports", "food", "travel", "gaming"],
    age_center=27.0, age_spread=18.0,
)
BASE_NET = NetworkConfig(m=6, homophily=0.75)
BASE_DIFF = DiffusionConfig(model="independent_cascade", base_transmissibility=0.15)
BASE_SEED = SeedConfig(k=12, strategy="influencers")


def summarise(df, adjacency, weights, feats, affinity, seed_cfg, diff_cfg, base_rng_seed):
    """Run N replicates of one configuration, return aggregate stats."""
    n = len(df)
    pens, amps, peaks, settles, cross = [], [], [], [], []
    locale_reach = {loc: [] for loc in df["locale"].unique()}
    for r in range(N_REPLICATES):
        rng = np.random.default_rng(base_rng_seed + r)
        seeds = select_seeds(df, adjacency, feats, affinity, seed_cfg, rng)
        res = run_diffusion(adjacency, weights, feats, affinity,
                            seeds, diff_cfg, rng)
        total = int(res.adopted.sum())
        pens.append(100 * total / n)
        amps.append(total / max(len(seeds), 1))
        peaks.append(int(np.argmax(res.new_per_round)))
        settles.append(res.rounds)
        # fraction of adopters outside the seed locales (cross-community jump)
        seed_locs = set(df.iloc[seeds]["locale"])
        adopter_locs = df.loc[res.adopted, "locale"]
        cross.append(100 * (~adopter_locs.isin(seed_locs)).mean() if total else 0.0)
        for loc, sub in df.assign(ad=res.adopted).groupby("locale"):
            locale_reach[loc].append(100 * sub["ad"].mean())
    return {
        "penetration_mean": round(float(np.mean(pens)), 2),
        "penetration_std": round(float(np.std(pens)), 2),
        "amplification_mean": round(float(np.mean(amps)), 2),
        "peak_round_mean": round(float(np.mean(peaks)), 1),
        "settle_mean": round(float(np.mean(settles)), 1),
        "cross_locale_pct_mean": round(float(np.mean(cross)), 1),
        "locale_reach": {k: round(float(np.mean(v)), 1) for k, v in locale_reach.items()},
    }


def main():
    results = {"meta": {"per_locale": PER_LOCALE, "replicates": N_REPLICATES,
                        "locales": ALL_LOCALES}}

    print("[exp] loading population ...")
    df = load_population(DataConfig(locales=ALL_LOCALES, per_locale=PER_LOCALE))
    results["meta"]["population"] = len(df)

    rng0 = np.random.default_rng(MASTER_SEED)
    feats = build_features(df, BASE_NET, rng0)
    affinity = message_affinity(feats, BASE_MSG, BASE_NET)

    print("[exp] building baseline network ...")
    adjacency, weights = build_network(feats, BASE_NET, np.random.default_rng(MASTER_SEED))
    deg = degree_array(adjacency)
    results["meta"]["mean_degree"] = round(float(deg.mean()), 2)
    results["meta"]["max_degree"] = int(deg.max())

    # Experiment 1: diffusion model comparison ------------------------------
    print("[exp] 1/5 diffusion models ...")
    exp1 = {}
    for model in ["independent_cascade", "linear_threshold", "sir"]:
        dc = DiffusionConfig(model=model, base_transmissibility=0.15, recovery_prob=0.2)
        exp1[model] = summarise(df, adjacency, weights, feats, affinity, BASE_SEED, dc, 100)
    results["models"] = exp1

    # Experiment 2: seeding strategy comparison -----------------------------
    print("[exp] 2/5 seeding strategies ...")
    exp2 = {}
    for strat in ["influencers", "hubs", "central", "targeted", "random"]:
        sc = SeedConfig(k=12, strategy=strat, target_age_range=(18, 30))
        exp2[strat] = summarise(df, adjacency, weights, feats, affinity, sc, BASE_DIFF, 200)
    results["strategies"] = exp2

    # Experiment 3: transmissibility sweep (the tipping point) --------------
    print("[exp] 3/5 transmissibility sweep ...")
    exp3 = {}
    for bp in [0.02, 0.05, 0.08, 0.10, 0.12, 0.15, 0.20, 0.25, 0.30, 0.40]:
        dc = DiffusionConfig(model="independent_cascade", base_transmissibility=bp)
        s = summarise(df, adjacency, weights, feats, affinity, BASE_SEED, dc, 300)
        exp3[f"{bp:.2f}"] = s
    results["transmissibility"] = exp3

    # Experiment 4: seed-set size sweep -------------------------------------
    print("[exp] 4/5 seed-count sweep ...")
    exp4 = {}
    for k in [1, 2, 3, 5, 8, 12, 20, 35, 50]:
        sc = SeedConfig(k=k, strategy="influencers")
        exp4[str(k)] = summarise(df, adjacency, weights, feats, affinity, sc, BASE_DIFF, 400)
    results["seed_counts"] = exp4

    # Experiment 5: homophily sweep (rebuilds the network each time) --------
    print("[exp] 5/5 homophily sweep (rebuilds network) ...")
    exp5 = {}
    for h in [0.0, 0.25, 0.5, 0.75, 1.0]:
        nc = NetworkConfig(m=6, homophily=h)
        adj_h, w_h = build_network(feats, nc, np.random.default_rng(MASTER_SEED))
        exp5[f"{h:.2f}"] = summarise(df, adj_h, w_h, feats, affinity, BASE_SEED, BASE_DIFF, 500)
    results["homophily"] = exp5

    with open("outputs/results.json", "w") as f:
        json.dump(results, f, indent=2, ensure_ascii=False)

    # Flat CSV for spreadsheets.
    rows = []
    for exp_name, group in [("model", exp1), ("strategy", exp2),
                            ("base_p", exp3), ("seed_k", exp4), ("homophily", exp5)]:
        for key, val in group.items():
            rows.append({"experiment": exp_name, "level": key,
                         "penetration_mean": val["penetration_mean"],
                         "penetration_std": val["penetration_std"],
                         "amplification_mean": val["amplification_mean"],
                         "peak_round_mean": val["peak_round_mean"],
                         "cross_locale_pct_mean": val["cross_locale_pct_mean"]})
    pd.DataFrame(rows).to_csv("outputs/results_summary.csv", index=False)
    print("[exp] wrote outputs/results.json and outputs/results_summary.csv")
    print(json.dumps({k: results[k] for k in ["models", "strategies"]},
                     indent=1, ensure_ascii=False)[:1500])


if __name__ == "__main__":
    main()
