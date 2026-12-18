"""make_figures.py: draw Figures 1 to 5 of the paper from results.json into figures/."""

import json
import os
import sys

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np

from simulation import C_CLIP, T_MAIN, s_delta

src = sys.argv[1] if len(sys.argv) > 1 else "results.json"
with open(src) as fh:
    R = json.load(fh)
os.makedirs("figures", exist_ok=True)
plt.rcParams.update(
    {
        "font.size": 9,
        "axes.spines.top": False,
        "axes.spines.right": False,
        "figure.dpi": 200,
        "savefig.bbox": "tight",
    }
)
BLUE, GREY = "#2f6db5", "#8a8a8a"


def save(name):
    plt.savefig(f"figures/{name}.png")
    plt.savefig(f"figures/{name}.pdf")
    plt.close()


# Figure 1: RMSE against epsilon at the two granularities
if "E1" in R:
    e = R["E1"]
    rows = e["rows"]
    x = np.arange(len(rows))
    fig, ax = plt.subplots(figsize=(4.2, 3.0))
    ax.plot(
        x,
        [r["rmse_sl"] for r in rows],
        "-o",
        color=BLUE,
        ms=4,
        label="store-level privacy (one store protected)",
    )
    ax.plot(
        x,
        [r["rmse_sw"] for r in rows],
        "-o",
        color=GREY,
        ms=4,
        label="store-week privacy (one store-week protected)",
    )
    for y, lab in (
        (e["rmse_mean"], "mean predictor"),
        (e["rmse_solo"], "solo"),
        (e["rmse_central"], "centralized"),
    ):
        ax.axhline(y, color="#bbbbbb", lw=0.8, ls="--")
        ax.text(len(rows) - 1, y, lab, ha="right", va="bottom", color="#777777", fontsize=7.5)
    ax.set_xticks(x)
    ax.set_xticklabels(["∞" if r["eps"] == "inf" else str(r["eps"]) for r in rows])
    ax.set_xlabel("privacy budget ε")
    ax.set_ylabel("test RMSE (standardized log sales)")
    ax.legend(frameon=False, fontsize=7.5, loc="upper center", bbox_to_anchor=(0.5, 1.2))
    save("fig1_rmse_vs_eps")

# Figure 2: relative excess against the per-row noise ratio r
if "E2" in R:
    e = R["E2"]
    fig, ax = plt.subplots(figsize=(4.2, 3.2))
    for lvl, col, lab in (("user", BLUE, "store-level, T = 104"), ("event", GREY, "store-week, T = 104")):
        c = [k for k in e["cells"] if k["level"] == lvl and k["rel_sim"] > 0]
        ax.scatter([k["r"] for k in c], [k["rel_sim"] for k in c], s=8, color=col, label=lab, zorder=3)
    c = sorted(e["cells"], key=lambda k: k["r"])
    c = [k for k in c if k["rel_pred"] > 0]
    r = np.array([k["r"] for k in c])
    p = np.array([k["rel_pred"] for k in c])
    grid = np.logspace(np.log10(r.min()), np.log10(r.max()), 40)
    sm = [
        np.exp(np.mean(np.log(p[np.abs(np.log(r / g)) < 0.25])))
        if (np.abs(np.log(r / g)) < 0.25).any()
        else np.nan
        for g in grid
    ]
    ax.plot(grid, sm, color="k", lw=1.2, label="closed form (Prop. 1)")
    for g, key in ((0.10, "rstar_sim_10"), (0.05, "rstar_sim_5")):
        if e[key] == e[key]:
            ax.axvline(e[key], color="#999999", lw=0.7, ls="--")
            ax.text(
                e[key],
                1.2e-3,
                f" r*({int(g * 100)}%) = {e[key]:.4f}",
                fontsize=7,
                color="#555555",
                rotation=90,
                va="bottom",
                ha="right",
            )
    ax.set_xscale("log")
    ax.set_yscale("log")
    ax.set_ylim(1e-3, 2)
    ax.set_xlabel("per-row noise ratio r = Δ s(ε)/(NT)")
    ax.set_ylabel("relative privacy excess")
    ax.legend(frameon=False, fontsize=7.5, loc="lower right")
    save("fig2_excess_vs_r")

# Figure 3: minimum viable coalition
if "E3" in R and "E2" in R:
    rstar = R["E2"]["rstar_sim_10"]
    fig, ax = plt.subplots(figsize=(4.2, 3.0))
    eps = np.logspace(-0.3, 2, 60)
    for lvl, col, lab, div in (("user", BLUE, "store-level", 1), ("event", GREY, "store-week", T_MAIN)):
        ax.plot(
            eps,
            [C_CLIP**2 * s_delta(x) / rstar / div for x in eps],
            color=col,
            lw=1.2,
            label=f"{lab}: c² s(ε)/r*",
        )
        pts = [(r["eps"], r["grid_10"]) for r in R["E3"]["rows"] if r["level"] == lvl and r["grid_10"]]
        ax.scatter([p[0] for p in pts], [p[1] for p in pts], color=col, s=14, zorder=3)
    for n, lab in ((123, "one market (123)"), (2000, "a district (2,000)"), (6000, "a region (6,000)")):
        ax.axhline(n, color="#cccccc", lw=0.7)
        ax.text(100, n, lab, ha="right", va="bottom", fontsize=7, color="#777777")
    ax.set_xscale("log")
    ax.set_yscale("log")
    ax.set_xlabel("privacy budget ε")
    ax.set_ylabel("minimum viable coalition N*(ε, 10%)")
    ax.legend(frameon=False, fontsize=7.5)
    save("fig3_min_coalition")

# Figure 4: coalition value
if "E4" in R:
    e = R["E4"]
    k = np.array(e["k"])
    fig, ax = plt.subplots(figsize=(4.2, 3.0))
    show = ["non-private", "event eps=5", "event eps=1", "user eps=100", "user eps=20", "user eps=5"]
    cols = plt.cm.viridis(np.linspace(0.05, 0.85, len(show)))
    for name, col in zip(show, cols, strict=True):
        v = np.array(e["curves"][name])
        ax.plot(
            k,
            v,
            color=col,
            lw=1.2,
            label=name.replace("eps=", "ε = ").replace("user", "store-level").replace("event", "store-week"),
        )
        j = int(np.argmax(v / k))
        ax.plot(k[j], v[j], "o", mfc="none", color=col, ms=6)
    ax.axhline(0, color="#999999", lw=0.6)
    ax.set_xscale("log")
    ax.set_xlabel("coalition size k")
    ax.set_ylabel("coalition value v(k)")
    ax.legend(frameon=False, fontsize=7)
    save("fig4_coalition_value")

# Figure 5: difference attack
if "E7" in R:
    cs = R["E7"]["cosine"]
    fig, ax = plt.subplots(figsize=(4.2, 2.8))
    for lvl, col, lab in (("event", GREY, "store-week privacy"), ("user", BLUE, "store-level privacy")):
        pts = sorted((float(k.split("=")[1]), v) for k, v in cs.items() if k.startswith(lvl))
        ax.plot([p[0] for p in pts], [p[1] for p in pts], "-o", color=col, ms=4, label=lab)
    ax.set_xscale("log")
    ax.set_ylim(-0.05, 1.05)
    ax.set_xlabel("privacy budget ε")
    ax.set_ylabel("cosine similarity, estimate vs truth")
    ax.legend(frameon=False, fontsize=7.5)
    save("fig5_difference_attack")

print("wrote figures/")
