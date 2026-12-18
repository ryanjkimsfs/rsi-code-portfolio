# Privacy Priced in Participants

**KSEF 2026 · Traditional market data cooperatives**

How many shops need to pool sales histories before a private forecast beats a shop forecasting alone? The simulation varies the number of participants, the privacy budget and the unit of protection. It uses synthetic weekly sales across a common test market.

At 123 participating stores and ε = 5, the archived run gives an RMSE of **0.612** when protecting one store-week and **0.719** when protecting a store’s full history. The solo model scores **0.658**. Lower error is better. The choice of what to protect changes whether pooling helps at this scale.

[Experiment tables](tables.md) · [Paper comparison](COMPARISON.md) · [Machine-readable results](results.json) · [Simulation](simulation.py)

![Forecast error across privacy budgets for two privacy units](figures/fig1_rmse_vs_eps.png)

## Reproduce the study

Use Python 3.12 from this directory. The short run uses fewer replications. Both commands rebuild the tables and figures in separate output folders, leaving the reference run intact.

```sh
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python reproduce.py --quick
python reproduce.py
```

For a subset, use `python simulation.py --only E1 E7 --out subset.json`. Full-run timings depend on the host. The reference files and paper use different random realizations.

## Files

| File | What it does |
|---|---|
| `simulation.py` | Generates the synthetic market family, runs E1 to E13 and writes every number to `results.json` |
| `make_tables.py` | Writes the tables of the paper and the supplement from `results.json` to `tables.md` |
| `make_figures.py` | Draws Figures 1 to 5 from `results.json` into `figures/` |
| `results.json`, `tables.md`, `figures/` | Output of one full run of this package |
| `pyproject.toml` | Settings of Ruff (https://github.com/astral-sh/ruff, version 0.16.9), used to lint and format the three scripts: `ruff check .` and `ruff format .` |
| `COMPARISON.md` | Values printed in the paper next to the values of this run |

## What is implemented

- **Generator** (Section 5, Appendix B). Weekly log sales = store level + twelve-month profile +
  holiday lifts (Seollal 0.6, Chuseok 0.8) + AR(1) demand deviation (phi = 0.6, shock s.d. 0.25,
  market share rho = 0.5) + measurement noise (s.d. 0.12). Median weekly sales 3.3 million won.
  A public market index is published with one week of delay.
- **Mechanism** (Section 3). Records are standardized (mu = ln 3.3, scale 0.5), the store's own
  training mean is removed, records are clipped at c = 3, and each store sends M_i = sum z z^T
  (d = 19 features: four lags, twelve month indicators, two holiday indicators, lagged index).
  The aggregator releases M + E with symmetric Gaussian noise of scale sigma = Delta * s_delta(eps),
  Delta = c^2 (one store-week) or T c^2 (one store), delta = 1e-5, calibrated with the analytic
  Gaussian mechanism (Balle and Wang, 2018). The estimator is ridge with lambda = lambda0 + kappa
  sigma sqrt(d), kappa = 3.
- **Closed form** (Proposition 1): shrinkage bias plus first-order noise variance, computed from
  non-private statistics.
- **Design**. Paired nested coalitions: one 5,000-store market per seed, a random ordering, the
  coalition of size N is the first N stores, every coalition is evaluated on the same test set
  (the following 52 weeks of all stores).

| Key | Experiment | Replication |
|---|---|---|
| E1 | Accuracy against eps at both granularities, N = 123 | 20 markets x 40 noise draws |
| E2 | Excess on the (N, eps) grid; history length T in {52, 104, 156, 208} | 24 seeds; 6 seeds |
| E3 | Minimum viable coalition N*(eps, gamma) | from E2 |
| E4 | Coalition value, per-member peak, stability | 24 seeds |
| E5 | Shapley: exact against Monte Carlo (50 permutations) | 5 markets |
| E6 | One poisoning store at the clipping bound | 10 markets |
| E7 | Difference attack across two releases | 30 markets |
| E8 | Misspecified generator; gradient-boosted reference | 5 markets |
| E9 | Clipping constant c in {1.5, 2, 3, 4} | 10 markets |
| E10 | r* across 81 generator configurations; 12 realizations of the baseline | 3 markets each |
| E11 | Per-record against market-total accuracy | 8 seeds x 4 draws |
| E12 | Same-week, lagged, or no public index | 12 seeds x 10 draws |
| E13 | Regularization constant kappa in {1, 1.5, 2, 3, 4} | 6 markets x 6 draws |

## Settings fixed in this package

The paper fixes the generator up to a few details that it does not print. This package sets them
as follows; they are constants at the top of `simulation.py`.

- Month profile: twelve values in log points between -0.10 and +0.18, centred on zero.
- Holiday weeks: weeks 5 and 6 of the year (Seollal), weeks 38 and 39 (Chuseok).
- Public index: the market-wide shock in units of its standard deviation, plus noise of s.d. 0.05.
  With this unit the clipping constant c = 3 clips 11% of records, as in the paper.
- Poisoning matrix (E6): T c^2 v v^T with v = (e_lag1 + e_y)/sqrt(2).
- Misspecified generator (E8): Student-t(3) shocks and noise (scale 0.7), sector-specific holiday
  lifts (x1.4, x0.8, x0.6), a holiday-momentum interaction, tanh saturation of the demand deviation.
- E10 uses common random numbers: every configuration sees the same shocks.
- Seeds are fixed in the code, so a run is reproducible. They are not the seeds behind the
  numbers printed in the paper.

## Reading the results

[COMPARISON.md](COMPARISON.md) places the archived run next to the paper. Table S1 provides a deterministic calibration check. Compare the coalition thresholds across seeds in E10 before interpreting a single market’s result.
