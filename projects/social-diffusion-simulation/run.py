#!/usr/bin/env python3
"""Nemotron social-media diffusion simulation — end-to-end runner.

Population : NVIDIA Nemotron-Personas (all locales, streamed & sampled)
Network    : homophily-biased scale-free graph
Seeding    : a "selected few" individuals are given the information
Spread     : attribute-driven Independent Cascade / Linear Threshold / SIR

Example:
    python run.py --per-locale 400 --seeds 10 --strategy influencers \\
                  --model independent_cascade --tags technology,gaming,music \\
                  --age-center 24
"""
from __future__ import annotations

import argparse
import json
import os

import numpy as np

from nemotron_sim.config import (
    ALL_LOCALES, SimConfig, DataConfig, NetworkConfig, MessageConfig,
    DiffusionConfig, SeedConfig,
)
from nemotron_sim.data import load_population
from nemotron_sim.features import build_features, message_affinity
from nemotron_sim.network import build_network
from nemotron_sim.seeding import select_seeds
from nemotron_sim.diffusion import run_diffusion
from nemotron_sim.metrics import compute_metrics, print_report
from nemotron_sim.viz import make_all_plots


def build_config(args) -> SimConfig:
    locales = ALL_LOCALES if args.locales == "all" else args.locales.split(",")
    return SimConfig(
        seed=args.seed,
        data=DataConfig(
            locales=locales,
            per_locale=args.per_locale,
            use_cache=not args.no_cache,
            shuffle_buffer=args.shuffle_buffer,
        ),
        network=NetworkConfig(m=args.m, homophily=args.homophily),
        message=MessageConfig(
            name=args.message_name,
            interest_tags=args.tags.split(","),
            age_center=args.age_center,
            age_spread=args.age_spread,
            intrinsic_appeal=args.appeal,
        ),
        diffusion=DiffusionConfig(
            model=args.model,
            base_transmissibility=args.base_p,
            max_rounds=args.max_rounds,
            recovery_prob=args.recovery,
        ),
        seeding=SeedConfig(
            k=args.seeds,
            strategy=args.strategy,
            target_age_range=tuple(int(x) for x in args.target_age.split("-")),
            target_locales=(args.target_locales.split(",") if args.target_locales else None),
        ),
        outputs_dir=args.outputs,
    )


def main():
    ap = argparse.ArgumentParser(description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--locales", default="all",
                    help="'all' or comma list, e.g. USA,Korea,Japan")
    ap.add_argument("--per-locale", type=int, default=400)
    ap.add_argument("--no-cache", action="store_true")
    ap.add_argument("--shuffle-buffer", type=int, default=0)
    ap.add_argument("--seed", type=int, default=42)

    ap.add_argument("--m", type=int, default=6, help="edges per new node")
    ap.add_argument("--homophily", type=float, default=0.75)

    ap.add_argument("--model", default="independent_cascade",
                    choices=["independent_cascade", "linear_threshold", "sir"])
    ap.add_argument("--base-p", type=float, default=0.15)
    ap.add_argument("--max-rounds", type=int, default=40)
    ap.add_argument("--recovery", type=float, default=0.20)

    ap.add_argument("--seeds", type=int, default=10)
    ap.add_argument("--strategy", default="influencers",
                    choices=["influencers", "hubs", "random", "targeted", "central"])
    ap.add_argument("--target-age", default="18-30")
    ap.add_argument("--target-locales", default="")

    ap.add_argument("--message-name", default="generic-post")
    ap.add_argument("--tags", default="technology,music,sports,food")
    ap.add_argument("--age-center", type=float, default=28.0)
    ap.add_argument("--age-spread", type=float, default=18.0)
    ap.add_argument("--appeal", type=float, default=1.0)

    ap.add_argument("--outputs", default="outputs")
    ap.add_argument("--no-plots", action="store_true")
    args = ap.parse_args()

    cfg = build_config(args)
    os.makedirs(cfg.outputs_dir, exist_ok=True)
    rng = np.random.default_rng(cfg.seed)

    # 1. Population -----------------------------------------------------------
    df = load_population(cfg.data)
    print(f"[sim] population: {len(df):,} agents across {df['locale'].nunique()} locales")

    # 2. Features -------------------------------------------------------------
    feats = build_features(df, cfg.network, rng)
    affinity = message_affinity(feats, cfg.message, cfg.network)
    print(f"[sim] message '{cfg.message.name}' mean affinity={affinity.mean():.3f}, "
          f"mean susceptibility={feats.susceptibility.mean():.3f}")

    # 3. Social network -------------------------------------------------------
    print("[sim] building homophily + scale-free network ...")
    adjacency, weights = build_network(feats, cfg.network, rng)

    # 4. Seed the selected few ------------------------------------------------
    seeds = select_seeds(df, adjacency, feats, affinity, cfg.seeding, rng)
    print(f"[sim] seeded {len(seeds)} individuals via '{cfg.seeding.strategy}' strategy")
    print("      seed locales:",
          df.iloc[seeds]["locale"].value_counts().to_dict())

    # 5. Diffusion ------------------------------------------------------------
    print(f"[sim] running {cfg.diffusion.model} diffusion ...")
    result = run_diffusion(adjacency, weights, feats, affinity, seeds,
                           cfg.diffusion, rng)

    # 6. Metrics + outputs ----------------------------------------------------
    metrics = compute_metrics(df, adjacency, result)
    cfg_summary = (f" model={cfg.diffusion.model}  base_p={cfg.diffusion.base_transmissibility}"
                   f"  homophily={cfg.network.homophily}  strategy={cfg.seeding.strategy}")
    print_report(metrics, cfg_summary)

    with open(os.path.join(cfg.outputs_dir, "metrics.json"), "w") as f:
        json.dump(metrics, f, indent=2)
    cfg.to_json(os.path.join(cfg.outputs_dir, "config.json"))

    # Per-agent trace for downstream analysis.
    trace = df[["agent_id", "locale", "age", "sex", "education_level", "occupation"]].copy()
    trace["is_seed"] = False
    trace.loc[trace["agent_id"].isin(seeds), "is_seed"] = True
    trace["adopted"] = result.adopted
    trace["adopted_round"] = result.adopted_round
    trace.to_csv(os.path.join(cfg.outputs_dir, "agent_trace.csv"), index=False)

    if not args.no_plots:
        print("[sim] rendering plots ...")
        paths = make_all_plots(df, adjacency, result, cfg.outputs_dir, seed=cfg.seed)
        for p in paths:
            print("       wrote", p)

    print(f"[sim] done. outputs in ./{cfg.outputs_dir}/")


if __name__ == "__main__":
    main()
