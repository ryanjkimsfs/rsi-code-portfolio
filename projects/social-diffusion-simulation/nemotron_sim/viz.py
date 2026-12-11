"""Matplotlib visualisations of a diffusion run."""
from __future__ import annotations

import os

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import matplotlib.font_manager as _fm
import numpy as np
import pandas as pd

# Prefer a font that can render CJK + Latin so non-English locale labels
# (Korean education levels, Japanese regions, ...) don't turn into tofu boxes.
_installed = {f.name for f in _fm.fontManager.ttflist}
for _f in ("Arial Unicode MS", "Apple SD Gothic Neo", "Hiragino Sans",
           "Heiti TC", "STHeiti", "DejaVu Sans"):
    if _f in _installed:
        plt.rcParams["font.family"] = _f
        break
plt.rcParams["axes.unicode_minus"] = False

from .diffusion import DiffusionResult
from .network import degree_array

_ADOPT = "#4f8cff"
_SEED = "#ff5c72"
_SUS = "#d7dbe0"


def plot_adoption_curve(result: DiffusionResult, path: str) -> None:
    rounds = np.arange(len(result.cumulative))
    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(12, 4.2))

    ax1.plot(rounds, result.cumulative, color=_ADOPT, lw=2.2, marker="o", ms=3)
    ax1.fill_between(rounds, result.cumulative, color=_ADOPT, alpha=0.15)
    ax1.set_title("Cumulative reach")
    ax1.set_xlabel("round"); ax1.set_ylabel("agents reached")
    ax1.grid(alpha=0.25)

    ax2.bar(rounds, result.new_per_round, color=_ADOPT, alpha=0.85)
    ax2.set_title("New adopters per round (the 'cascade')")
    ax2.set_xlabel("round"); ax2.set_ylabel("new adopters")
    ax2.grid(alpha=0.25, axis="y")

    fig.suptitle(f"Information spread — {result.model}", fontweight="bold")
    fig.tight_layout()
    fig.savefig(path, dpi=130)
    plt.close(fig)


def plot_demographics(df: pd.DataFrame, result: DiffusionResult, path: str) -> None:
    work = df.copy()
    work["adopted"] = result.adopted

    def rate(col):
        return (work.groupby(col)["adopted"].mean() * 100).sort_values()

    fig, axes = plt.subplots(1, 3, figsize=(15, 4.6))
    for ax, col, title in [
        (axes[0], "locale", "By locale"),
        (axes[1], "education_level", "By education"),
        (axes[2], "sex", "By sex"),
    ]:
        r = rate(col)
        ax.barh(range(len(r)), r.values, color=_ADOPT)
        ax.set_yticks(range(len(r)))
        ax.set_yticklabels([str(x)[:18] for x in r.index], fontsize=8)
        ax.set_title(title); ax.set_xlabel("adoption %")
        ax.grid(alpha=0.25, axis="x")

    fig.suptitle("Who did the information reach?", fontweight="bold")
    fig.tight_layout()
    fig.savefig(path, dpi=130)
    plt.close(fig)


def plot_age_curve(df: pd.DataFrame, result: DiffusionResult, path: str) -> None:
    work = df.copy()
    work["adopted"] = result.adopted
    bins = np.arange(0, 100, 5)
    work["ab"] = pd.cut(work["age"], bins)
    rate = work.groupby("ab", observed=True)["adopted"].mean() * 100
    centers = [iv.mid for iv in rate.index]

    fig, ax = plt.subplots(figsize=(8, 4.4))
    ax.plot(centers, rate.values, color=_ADOPT, lw=2.2, marker="o", ms=4)
    ax.fill_between(centers, rate.values, color=_ADOPT, alpha=0.15)
    ax.set_title("Adoption rate vs age", fontweight="bold")
    ax.set_xlabel("age"); ax.set_ylabel("adoption %")
    ax.grid(alpha=0.25)
    fig.tight_layout()
    fig.savefig(path, dpi=130)
    plt.close(fig)


def plot_network(adjacency, result: DiffusionResult, path: str, max_nodes: int = 1200,
                 seed: int = 0) -> None:
    """Spring-layout snapshot coloured by final state (sampled for legibility)."""
    import networkx as nx

    n = len(adjacency)
    rng = np.random.default_rng(seed)
    if n > max_nodes:
        # Keep all seeds + a degree-biased sample so hubs stay visible.
        deg = degree_array(adjacency).astype(float)
        p = deg / deg.sum()
        keep = set(int(s) for s in result.seeds)
        extra = rng.choice(n, size=max_nodes, replace=False, p=p)
        keep.update(int(x) for x in extra)
        nodes = sorted(keep)
    else:
        nodes = list(range(n))
    nodeset = set(nodes)

    G = nx.Graph()
    G.add_nodes_from(nodes)
    for u in nodes:
        for v in adjacency[u]:
            v = int(v)
            if v in nodeset and u < v:
                G.add_edge(u, v)

    pos = nx.spring_layout(G, seed=seed, k=1.0 / np.sqrt(max(len(G), 1)), iterations=40)
    seeds = set(int(s) for s in result.seeds)
    colors, sizes = [], []
    for u in G.nodes():
        if u in seeds:
            colors.append(_SEED); sizes.append(60)
        elif result.adopted[u]:
            colors.append(_ADOPT); sizes.append(14)
        else:
            colors.append(_SUS); sizes.append(6)

    fig, ax = plt.subplots(figsize=(9, 9))
    nx.draw_networkx_edges(G, pos, alpha=0.06, width=0.4, ax=ax)
    nx.draw_networkx_nodes(G, pos, node_color=colors, node_size=sizes,
                           linewidths=0, ax=ax)
    ax.set_title(f"Network snapshot — red=seed, blue=reached, grey=untouched\n"
                 f"({len(G)} of {n} agents shown)", fontweight="bold")
    ax.axis("off")
    fig.tight_layout()
    fig.savefig(path, dpi=130)
    plt.close(fig)


def make_all_plots(df: pd.DataFrame, adjacency, result: DiffusionResult,
                   outdir: str, seed: int = 0) -> list[str]:
    os.makedirs(outdir, exist_ok=True)
    paths = {
        "adoption_curve.png": lambda p: plot_adoption_curve(result, p),
        "demographics.png": lambda p: plot_demographics(df, result, p),
        "age_curve.png": lambda p: plot_age_curve(df, result, p),
        "network.png": lambda p: plot_network(adjacency, result, p, seed=seed),
    }
    written = []
    for name, fn in paths.items():
        full = os.path.join(outdir, name)
        fn(full)
        written.append(full)
    return written
