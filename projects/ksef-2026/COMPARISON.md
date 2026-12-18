# Paper values against this run

Left: the value printed in the paper or its supplement. Right: `results.json` of this package (full run).

| Exp. | Quantity | Paper | This run |
|---|---|---|---|
| S1 | s_delta at eps = 1 / 20 / 100 | 3.731 / 0.290 / 0.095 | 3.731 / 0.290 / 0.095 |
| E1 | RMSE mean predictor / solo / centralized | 0.802 / 0.668 / 0.623 | 0.800 / 0.658 / 0.604 |
| E1 | RMSE store-week / store-level, eps = 1 | 0.631 / 0.774 | 0.632 / 0.777 |
| E1 | RMSE store-week / store-level, eps = 5 | 0.621 / 0.714 | 0.612 / 0.719 |
| E1 | RMSE store-week / store-level, eps = 20 | 0.621 / 0.675 | 0.606 / 0.682 |
| E1 | bias / variance, store-level eps = 5 | 0.112 / 0.010 | 0.137 / 0.015 |
| E2 | mean-predictor MSE; non-private MSE at N = 1 / 5000 | 0.638; 0.422 / 0.371 | 0.619; 0.438 / 0.370 |
| E2 | excess, store-level eps = 5, N = 100 / 500 / 2000 | 0.142 / 0.071 / 0.027 | 0.140 / 0.076 / 0.037 |
| E2 | excess, store-week eps = 1, N = 20 / 100 | 0.071 / 0.022 | 0.076 / 0.030 |
| E2 | cells with closed form within 10% | 120 of 154 | 150 of 159 |
| E3 | r*(10%) / r*(5%), pooled | 0.0053 / 0.0026 | 0.0046 / 0.0017 |
| E3 | closed-form r*(10%) / r*(5%) | 0.0056 / 0.0026 | 0.0043 / 0.0016 |
| E3 | log-log slope of N* (10% / 5%); slope of s_delta | -0.73 / -0.73; -0.78 | -0.76 / -0.73; -0.80 |
| E4 | k_hat, store-level eps = 100 / 20 / 5 / 1 | 3 / 10 / 30 / 150 | 4 / 12 / 35 / 150 |
| E4 | v(1) non-private | 0.216 | 0.181 |
| E6 | coefficient shift, N = 20 / 100 / 500 / 2000 | 0.511 / 0.162 / 0.036 / 0.009 | 0.538 / 0.159 / 0.036 / 0.009 |
| E6 | directional bound, N = 20 / 100 / 500 / 2000 | 2.60 / 0.50 / 0.099 / 0.024 | 2.68 / 0.534 / 0.105 / 0.0259 |
| E7 | cosine, store-week eps = 5 / 20 / 100 | 0.66 / 0.94 / 0.99 | 0.75 / 0.96 / 1.00 |
| E7 | cosine, store-level eps = 20 / 100 / 1000 | 0.05 / 0.10 / 0.30 | 0.04 / 0.11 / 0.37 |
| E8 | RMSE linear / boosting, linear generator | 0.610 / 0.635 | 0.601 / 0.638 |
| E8 | RMSE linear / boosting, misspecified generator | 0.659 / 0.661 | 0.686 / 0.702 |
| E9 | share clipped, c = 1.5 / 2 / 3 / 4 | 86% / 53% / 11% / 2% | 87% / 55% / 11% / 1% |
| E9 | RMSE at eps = 5, c = 2 / 3 / 4 | 0.688 / 0.695 / 0.710 | 0.678 / 0.687 / 0.703 |
| E10 | r*(10%) across 81 configurations, min / median / max (simulation) | 0.0025 / 0.0037 / 0.0062 | 0.0036 / 0.0088 / 0.0459 |
| E10 | ratio simulation / closed form, min / median / max | 0.97 / 1.08 / 1.16 | 0.94 / 1.05 / 1.15 |
| E11 | non-private MSE per record / market total | 0.385 / 0.180 | 0.353 / 0.149 |
| E11 | ratio total / per record, store-level eps = 5, N = 100 / 2000 | 2.0 / 2.5 | 2.0 / 2.3 |
| E12 | non-private MSE, lagged / same-week / no index, N = 20 | 0.373 / 0.238 / 0.382 | 0.376 / 0.224 / 0.385 |
| E12 | relative excess, store-level eps = 5, N = 20: lagged / same-week | 0.683 / 1.534 | 0.598 / 1.565 |
| E13 | relative excess at kappa = 3, N = 50, r = 0.003 / 0.009 / 0.03 / 0.1 | 0.069 / 0.148 / 0.264 / 0.435 | 0.079 / 0.147 / 0.252 / 0.418 |
| E13 | kappa = 1 at r >= 0.03; kappa = 1.5 at r = 0.1 | diverges; diverges | diverges; diverges |
