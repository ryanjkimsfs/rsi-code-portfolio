"""make_tables.py: write the tables of the paper and the supplement from results.json to tables.md."""

import json
import sys

src = sys.argv[1] if len(sys.argv) > 1 else "results.json"
with open(src) as fh:
    R = json.load(fh)
out = []
P = out.append


def table(head, rows):
    P("| " + " | ".join(head) + " |")
    P("|" + "---|" * len(head))
    for r in rows:
        P("| " + " | ".join(str(x) for x in r) + " |")
    P("")


f3 = lambda x: "—" if x is None else f"{x:.3f}"
f4 = lambda x: "—" if x is None or x != x else f"{x:.4f}"

P("# Tables from " + src + "\n")

P("## Table S1. Noise scale per unit of sensitivity (delta = 1e-5)\n")
table(
    ["eps", "s_delta", "eps * s_delta", "classical", "true eps of classical"],
    [
        [
            r["eps"],
            f3(r["s_delta"]),
            f"{r['eps_s']:.2f}",
            f3(r["classical"]),
            f"{r['true_eps_classical']:.2f}",
        ]
        for r in R["S1_calibration"]
    ],
)

if "E1" in R:
    e = R["E1"]
    P(
        f"## Table 4. E1 (N = {e['N']}, T = {e['T']}): mean predictor {e['rmse_mean']:.3f}, solo {e['rmse_solo']:.3f}, "
        f"centralized {e['rmse_central']:.3f}\n"
    )
    table(
        ["eps", "RMSE sw / sl", "bias / variance, sw", "bias / variance, sl", "Prop. 1 variance, sw / sl"],
        [
            [
                r["eps"],
                f"{r['rmse_sw']:.3f} / {r['rmse_sl']:.3f}",
                f"{r['bias_sw']:.3f} / {r['var_sw']:.3f}",
                f"{r['bias_sl']:.3f} / {r['var_sl']:.3f}",
                f"{r['prop1_var_sw']:.3f} / {r['prop1_var_sl']:.3f}",
            ]
            for r in e["rows"]
        ],
    )

if "E2" in R:
    e = R["E2"]
    P(
        f"## E2. Pooled thresholds: r*(10%) = {f4(e['rstar_sim_10'])} (closed form {f4(e['rstar_pred_10'])}), "
        f"r*(5%) = {f4(e['rstar_sim_5'])} (closed form {f4(e['rstar_pred_5'])}); mean-predictor MSE {e['mse_mean']:.3f}\n"
    )
    a = e["agreement"]
    P(
        f"Closed form within 10% of simulation in {a['within10']} of {a['cells']} cells with excess above 0.01; "
        f"median gap {a['median_gap']:.1%}, largest {a['max_gap']:.1%}.\n"
    )
    cells = {(c["level"], c["eps"], c["N"]): c for c in e["cells"]}
    sizes = sorted({c["N"] for c in e["cells"]})
    for title, cols in (
        ("Table S2. Store-level eps in {1, 2, 5, 10}", [("user", x) for x in (1, 2, 5, 10)]),
        (
            "Table S3. Store-level eps in {20, 50, 100}; store-week eps in {1, 5, 20}",
            [("user", x) for x in (20, 50, 100)] + [("event", x) for x in (1, 5, 20)],
        ),
    ):
        P(f"## {title}: simulated excess (closed form)\n")
        table(
            ["N", "np MSE"] + [f"{l} eps={x}" for l, x in cols],
            [
                [n, f3(cells[(cols[0][0], cols[0][1], n)]["np_mse"])]
                + [f"{cells[(l, x, n)]['sim']:.3f} ({cells[(l, x, n)]['pred']:.3f})" for l, x in cols]
                for n in sizes
            ],
        )

if "E2_history" in R:
    P("## Table S4. Privacy excess by history length: simulated (closed form)\n")
    rows = R["E2_history"]["rows"]
    key = {}
    for r in rows:
        key.setdefault((r["d"], r["regime"], r["N"]), {})[r["T"]] = r
    body = []
    for (d, reg, n), v in key.items():
        cell = lambda T, v=v, reg=reg: (
            f3(v[T]["value"]) if reg == "np" else f"{v[T]['sim']:.3f} ({v[T]['pred']:.3f})"
        )
        body.append(
            [f"d = {d}", "non-private MSE" if reg == "np" else reg, n]
            + [cell(T) for T in (52, 104, 156, 208)]
        )
    body.sort(key=lambda r: (-int(r[0][4:]), r[1] != "non-private MSE", r[1], r[2]))
    table(["forecaster", "regime", "N", "T = 52", "104", "156", "208"], body)

if "E3" in R:
    e = R["E3"]
    P("## Table 7. E3: minimum viable coalition on the grid (formula)\n")
    g = lambda r, k: "> grid" if r["grid_" + k] is None else r["grid_" + k]
    table(
        ["level", "eps", "gamma = 10%", "gamma = 5%"],
        [
            [
                r["level"],
                r["eps"],
                f"{g(r, '10')} ({r['formula_10']:,.0f})",
                f"{g(r, '5')} ({r['formula_5']:,.0f})",
            ]
            for r in e["rows"]
        ],
    )
    P(
        f"Log-log slope of N* against eps: {e.get('slope_10', float('nan')):.2f} (10%), "
        f"{e.get('slope_5', float('nan')):.2f} (5%); slope of log s_delta: {e['slope_s_delta']:.2f}.\n"
    )

if "E4" in R:
    P("## Table 8. E4: per-member peak and values\n")
    table(
        ["regime", "k_hat", "N*(10%)", "N*(5%)", "v(k_hat)", "v(N*(10%))"],
        [
            [
                r["regime"],
                r["k_hat"],
                r["nstar10"] or "> grid",
                r["nstar5"] or "> grid",
                f3(r["v_khat"]),
                f3(r["v_nstar10"]),
            ]
            for r in R["E4"]["rows"]
        ],
    )

if "E5" in R:
    P("## Table 9 / S11. E5: attribution cost and fidelity\n")
    table(
        [
            "N",
            "exact (s)",
            "Monte Carlo (s)",
            "Spearman rho by market",
            "rank of the 4x-noise store by market",
        ],
        [
            [
                r["N"],
                f3(r["exact_s"]),
                f3(r["mc_s"]),
                ", ".join(f"{x:.2f}" for x in r["spearman"]) or "—",
                ", ".join(str(x) for x in r["rank"]),
            ]
            for r in R["E5"]["rows"]
        ],
    )

if "E6" in R:
    P("## Table 10. E6: one poisoning store\n")
    table(
        ["N", "coefficient shift", "directional bound (joining)", "worst-case bound", "change in test RMSE"],
        [
            [r["N"], f3(r["shift"]), f3(r["bdir"]), f"{r['bworst']:.2f}", f"{r['drmse']:+.3f}"]
            for r in R["E6"]["rows"]
        ],
    )

if "E7" in R:
    P("## E7. Difference attack: cosine similarity\n")
    table(["regime", "cosine"], [[k, f"{v:.2f}"] for k, v in R["E7"]["cosine"].items()])

if "E8" in R:
    P("## E8. Misspecification (N = 200)\n")
    table(
        [
            "generator",
            "RMSE linear",
            "RMSE gradient boosting",
            "simulated / closed-form variance (min, median, max)",
        ],
        [
            [
                k,
                f3(v["rmse_linear"]),
                f3(v["rmse_gbt"]),
                f"{v['var_ratio_min']:.2f}, {v['var_ratio_median']:.2f}, {v['var_ratio_max']:.2f}",
            ]
            for k, v in R["E8"].items()
        ],
    )

if "E9" in R:
    P("## Table S10. E9: the clipping constant\n")
    table(
        ["c", "share clipped", "RMSE non-private", "RMSE store-level eps = 20", "RMSE store-level eps = 5"],
        [
            [r["c"], f"{r['clipped']:.0%}", f3(r["rmse_np"]), f3(r["rmse_eps20"]), f3(r["rmse_eps5"])]
            for r in R["E9"]["rows"]
        ],
    )

if "E10" in R:
    e = R["E10"]
    P("## E10. How much does r* vary?\n")
    table(
        ["quantity", "min", "median", "max"],
        [[k, f4(v["min"]), f4(v["median"]), f4(v["max"])] for k, v in e["summary"].items()],
    )
    P("## Table S5. Main effects\n")
    table(
        [
            "parameter",
            "level",
            "median r*(10%) sim",
            "median r*(10%) closed form",
            "median r*(5%) sim",
            "median np MSE",
        ],
        [
            [r["parameter"], r["level"], f4(r["sim10"]), f4(r["cf10"]), f4(r["sim5"]), f3(r["np_mse"])]
            for r in e["main_effects"]
        ],
    )
    P("## Table S6. Realizations of the baseline market\n")
    table(
        ["realization", "np MSE", "r*(10%) closed form", "r*(10%) sim", "r*(5%) closed form", "r*(5%) sim"],
        [
            [i + 1, f3(b["np_mse"]), f4(b["cf10"]), f4(b["sim10"]), f4(b["cf5"]), f4(b["sim5"])]
            for i, b in enumerate(e["baseline"])
        ],
    )

if "E11" in R:
    P("## Table S7. E11: per-record against market-total accuracy\n")
    table(
        [
            "regime",
            "N",
            "np MSE per record",
            "relative excess per record",
            "np MSE market total",
            "relative excess market total",
            "ratio",
        ],
        [
            [
                r["regime"],
                r["N"],
                f3(r["np_rec"]),
                f3(r["rel_rec"]),
                f3(r["np_tot"]),
                f3(r["rel_tot"]),
                "—" if r["ratio"] is None else f"{r['ratio']:.1f}",
            ]
            for r in R["E11"]["rows"]
        ],
    )

if "E12" in R:
    P("## Table S8. E12: public index variants (relative excess)\n")
    table(
        ["index", "N", "np MSE", "store-week eps = 5", "store-level eps = 20", "store-level eps = 5"],
        [
            [
                r["index"],
                r["N"],
                f3(r["np_mse"]),
                f3(r["event eps=5"]),
                f3(r["user eps=20"]),
                f3(r["user eps=5"]),
            ]
            for r in R["E12"]["rows"]
        ],
    )

if "E13" in R:
    P("## Table S9. E13: relative excess by kappa at fixed r, median (worst market)\n")
    ks = [k for k in R["E13"]["rows"][0] if k.startswith("kappa")]
    cell = lambda v: "diverges" if v["diverges"] else f"{v['median']:.3f} ({v['worst']:.2f})"
    table(["N", "r"] + ks, [[r["N"], r["r"]] + [cell(r[k]) for k in ks] for r in R["E13"]["rows"]])

with open("tables.md", "w") as fh:
    fh.write("\n".join(out))
print("wrote tables.md")
