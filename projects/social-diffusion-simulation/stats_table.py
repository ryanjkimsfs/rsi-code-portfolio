#!/usr/bin/env python3
"""Compute a consolidated statistics table for the simulation and write it to
outputs/statistics.md (+ .csv). Reuses the cached population and results.json.
"""
from __future__ import annotations
import json
import numpy as np
import pandas as pd
import networkx as nx

from nemotron_sim.config import DataConfig, NetworkConfig, MessageConfig
from nemotron_sim.data import load_population
from nemotron_sim.features import build_features, message_affinity
from nemotron_sim.network import build_network, degree_array

PER_LOCALE, SEED = 300, 42
net = NetworkConfig(m=6, homophily=0.75)
msg = MessageConfig(interest_tags=["technology","music","sports","food","travel","gaming"],
                    age_center=27.0)

df = load_population(DataConfig(per_locale=PER_LOCALE))
rng = np.random.default_rng(SEED)
feats = build_features(df, net, rng)
aff = message_affinity(feats, msg, net)
adj, w = build_network(feats, net, np.random.default_rng(SEED))

# --- assemble a networkx graph for structural metrics ---
G = nx.Graph()
G.add_nodes_from(range(len(df)))
for u in range(len(df)):
    for v in adj[u]:
        if u < int(v):
            G.add_edge(u, int(v))

deg = degree_array(adj).astype(float)
def gini(x):
    x = np.sort(x); n = len(x); c = np.cumsum(x)
    return (n + 1 - 2 * np.sum(c) / c[-1]) / n

# locale assortativity (modularity-style homophily): P(same locale | edge)
loc = df["locale"].to_numpy()
same_loc = np.mean([loc[u] == loc[v] for u, v in G.edges()])
age = df["age"].to_numpy()
age_diff = np.mean([abs(age[u] - age[v]) for u, v in G.edges()])
comps = list(nx.connected_components(G))
lcc = max(comps, key=len)

pop_stats = {
    "Agents (N)": len(df),
    "Locales": df["locale"].nunique(),
    "Age mean / median / std": f"{age.mean():.1f} / {np.median(age):.0f} / {age.std():.1f}",
    "Female fraction": f"{np.mean(df['sex'].astype(str).str.lower().isin(['female','frau','feminino','femenino','femme','女','여자','nữ'])) * 100:.1f}%",
    "Mean interests / agent": f"{df['hobbies'].map(len).mean():.2f}",
    "Susceptibility mean / std": f"{feats.susceptibility.mean():.3f} / {feats.susceptibility.std():.3f}",
    "Message affinity mean / std": f"{aff.mean():.3f} / {aff.std():.3f}",
}
net_stats = {
    "Nodes / edges": f"{G.number_of_nodes():,} / {G.number_of_edges():,}",
    "Mean degree ⟨k⟩": f"{deg.mean():.2f}",
    "Median / max degree": f"{np.median(deg):.0f} / {int(deg.max())}",
    "Degree std": f"{deg.std():.2f}",
    "Degree Gini (inequality)": f"{gini(deg):.3f}",
    "Top-1% degree share": f"{deg[deg >= np.percentile(deg,99)].sum()/deg.sum()*100:.1f}%",
    "Avg clustering coeff.": f"{nx.average_clustering(G):.3f}",
    "Degree assortativity": f"{nx.degree_assortativity_coefficient(G):+.3f}",
    "Connected components": f"{len(comps)}",
    "Largest component": f"{len(lcc)/len(df)*100:.1f}% of nodes",
    "P(same-locale | edge)": f"{same_loc*100:.1f}%  (homophily)",
    "Mean age gap across ties": f"{age_diff:.1f} yr",
}

# --- pull sweep results ---
R = json.load(open("outputs/results.json"))

def sweep_rows(group, keycol):
    rows = []
    for k, v in group.items():
        rows.append([k, v["penetration_mean"], v.get("penetration_std", ""),
                     v["amplification_mean"], v["peak_round_mean"],
                     v.get("cross_locale_pct_mean", "")])
    return rows

# --- write markdown ---
def md_kv(title, d):
    s = [f"### {title}", "", "| Statistic | Value |", "|---|---|"]
    s += [f"| {k} | {v} |" for k, v in d.items()]
    return "\n".join(s) + "\n"

def md_table(title, header, rows, note=""):
    s = [f"### {title}", ""]
    if note: s += [f"*{note}*", ""]
    s += ["| " + " | ".join(header) + " |", "|" + "|".join(["---"]*len(header)) + "|"]
    for r in rows:
        s.append("| " + " | ".join(str(x) for x in r) + " |")
    return "\n".join(s) + "\n"

out = ["# Simulation Statistics",
       f"\n*Population from NVIDIA Nemotron-Personas (all 10 locales, {PER_LOCALE}/locale). "
       f"Baseline: homophily=0.75 scale-free graph, 12 influencer seeds, Independent Cascade, "
       f"base_p=0.15. Sweeps = mean of {R['meta']['replicates']} replicates. Master seed {SEED}.*\n"]

out.append(md_kv("A. Population & agent attributes", pop_stats))
out.append(md_kv("B. Social-network structure", net_stats))

out.append(md_table("C. Transmissibility sweep (Independent Cascade)",
    ["base_p", "Penetration %", "±std", "Amp/seed", "Peak round"],
    [[k, v["penetration_mean"], v["penetration_std"], v["amplification_mean"], v["peak_round_mean"]]
     for k, v in R["transmissibility"].items()],
    "The critical band sits near p ≈ 0.13."))

out.append(md_table("D. Seed-set size sweep (influencer seeding)",
    ["Seeds k", "Penetration %", "Amp/seed", "Peak round", "Cross-locale %"],
    [[k, v["penetration_mean"], v["amplification_mean"], v["peak_round_mean"], v["cross_locale_pct_mean"]]
     for k, v in R["seed_counts"].items()],
    "Reach is flat; amplification per seed collapses."))

out.append(md_table("E. Seeding-strategy comparison (k=12)",
    ["Strategy", "Penetration %", "±std", "Amp/seed", "Cross-locale %"],
    [[k, v["penetration_mean"], v["penetration_std"], v["amplification_mean"], v["cross_locale_pct_mean"]]
     for k, v in R["strategies"].items()],
    "Smart strategies tie on mean; random is lower and far more variable."))

out.append(md_table("F. Homophily sweep (network rebuilt each row)",
    ["Homophily", "Penetration %", "Cross-locale %"],
    [[k, v["penetration_mean"], v["cross_locale_pct_mean"]] for k, v in R["homophily"].items()]))

out.append(md_table("G. Diffusion-model comparison (k=12)",
    ["Model", "Penetration %", "Amp/seed", "Cross-locale %", "Peak round", "Settle round"],
    [[k, v["penetration_mean"], v["amplification_mean"], v["cross_locale_pct_mean"],
      v["peak_round_mean"], v["settle_mean"]] for k, v in R["models"].items()]))

# Per-locale baseline reach table
locs = R["meta"]["locales"]
ic = R["models"]["independent_cascade"]["locale_reach"]
lt = R["models"]["linear_threshold"]["locale_reach"]
sir = R["models"]["sir"]["locale_reach"]
loc_rows = [[l, ic[l], lt[l], sir[l]] for l in locs]
out.append(md_table("H. Reach by locale × model (%)",
    ["Locale", "Ind. Cascade", "Lin. Threshold", "SIR"], loc_rows))

md = "\n".join(out)
open("outputs/statistics.md", "w").write(md)

# CSV of the numeric sweeps
flat = []
for exp, group, key in [("transmissibility","transmissibility","base_p"),
                        ("seed_count","seed_counts","k"),
                        ("strategy","strategies","strategy"),
                        ("homophily","homophily","homophily"),
                        ("model","models","model")]:
    for k, v in R[group].items():
        flat.append({"experiment": exp, "level": k,
                     "penetration_pct": v["penetration_mean"],
                     "penetration_std": v.get("penetration_std",""),
                     "amp_per_seed": v["amplification_mean"],
                     "peak_round": v["peak_round_mean"],
                     "settle_round": v.get("settle_mean",""),
                     "cross_locale_pct": v.get("cross_locale_pct_mean","")})
pd.DataFrame(flat).to_csv("outputs/statistics.csv", index=False)

print(md)
print("\n[written] outputs/statistics.md and outputs/statistics.csv")
