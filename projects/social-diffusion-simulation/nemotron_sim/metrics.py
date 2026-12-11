"""Summary metrics for a diffusion run."""
from __future__ import annotations

import numpy as np
import pandas as pd

from .diffusion import DiffusionResult
from .network import degree_array


def _age_bucket(age: int) -> str:
    for lo, hi in [(0, 17), (18, 24), (25, 34), (35, 44), (45, 54), (55, 64)]:
        if lo <= age <= hi:
            return f"{lo}-{hi}"
    return "65+"


def compute_metrics(df: pd.DataFrame, adjacency, result: DiffusionResult) -> dict:
    n = len(df)
    adopted = result.adopted
    total = int(adopted.sum())
    n_seeds = len(result.seeds)

    # Effective amplification: adopters produced per seed.
    amplification = total / max(n_seeds, 1)

    # Time to reach given penetration levels.
    cum = np.array(result.cumulative)
    def time_to(frac):
        target = frac * n
        idx = np.where(cum >= target)[0]
        return int(idx[0]) if idx.size else None

    deg = degree_array(adjacency)

    work = df.copy()
    work["adopted"] = adopted
    work["age_bucket"] = work["age"].map(_age_bucket)

    def breakdown(col):
        grp = work.groupby(col)["adopted"]
        out = (grp.mean() * 100).round(1).sort_values(ascending=False)
        return out.to_dict()

    return {
        "population": n,
        "seeds": n_seeds,
        "total_adopted": total,
        "penetration_pct": round(100 * total / n, 2),
        "amplification_per_seed": round(amplification, 2),
        "peak_new_adopters": int(max(result.new_per_round)),
        "peak_round": int(np.argmax(result.new_per_round)),
        "rounds_to_settle": result.rounds,
        "t_10pct": time_to(0.10),
        "t_25pct": time_to(0.25),
        "t_50pct": time_to(0.50),
        "mean_degree": round(float(deg.mean()), 2),
        "max_degree": int(deg.max()),
        "adoption_rate_by_locale_pct": breakdown("locale"),
        "adoption_rate_by_age_pct": breakdown("age_bucket"),
        "adoption_rate_by_education_pct": breakdown("education_level"),
    }


def print_report(metrics: dict, cfg_summary: str = "") -> None:
    print("\n" + "=" * 62)
    print(" NEMOTRON SOCIAL-DIFFUSION SIMULATION — REPORT")
    print("=" * 62)
    if cfg_summary:
        print(cfg_summary)
    print(f" Population ............ {metrics['population']:,} agents")
    print(f" Seeds (selected few) .. {metrics['seeds']}")
    print(f" Total reached ......... {metrics['total_adopted']:,} "
          f"({metrics['penetration_pct']}% penetration)")
    print(f" Amplification ......... {metrics['amplification_per_seed']}x per seed")
    print(f" Peak adoption ......... round {metrics['peak_round']} "
          f"(+{metrics['peak_new_adopters']:,} new)")
    print(f" Rounds to settle ...... {metrics['rounds_to_settle']}")
    t = lambda x: "n/a" if x is None else f"round {x}"
    print(f" Time to 10/25/50% ..... {t(metrics['t_10pct'])} / "
          f"{t(metrics['t_25pct'])} / {t(metrics['t_50pct'])}")
    print(f" Mean / max degree ..... {metrics['mean_degree']} / {metrics['max_degree']}")
    print("-" * 62)
    print(" Adoption rate by locale (%):")
    for k, v in metrics["adoption_rate_by_locale_pct"].items():
        print(f"    {k:<14} {v}")
    print(" Adoption rate by age bucket (%):")
    for k, v in metrics["adoption_rate_by_age_pct"].items():
        print(f"    {k:<14} {v}")
    print("=" * 62 + "\n")
