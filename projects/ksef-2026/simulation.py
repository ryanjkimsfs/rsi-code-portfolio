"""
simulation.py

Simulation code for
"Privacy Priced in Participants: Scale, Stability, and the Cost of Store-Level
Privacy in a Data Cooperative for Traditional Markets".

Generates the synthetic market family of Section 5, runs experiments E1 to E13
(Table 3) and writes every number to results.json. Tables and figures are
drawn from that file by make_tables.py and make_figures.py.

Usage
    python simulation.py            # full run, replication counts of Table 3
    python simulation.py --quick    # reduced replication, for a smoke test
    python simulation.py --only E1 E2

Requirements: numpy, scipy, scikit-learn (E8 only).
"""

import argparse
import functools
import itertools
import json
import math
import time

import numpy as np
from scipy.optimize import brentq
from scipy.stats import norm, spearmanr

# --------------------------------------------------------------------------
# Constants of the main paper
# --------------------------------------------------------------------------
# ===== 논문에서고정해 둔숫자들 =====
# 여기 숫자를 바꾸면 결과가 싹 다 바뀜. 왠만하면 건드리지말 것
# D_LAGS: 지난 몇 주 매출을 볼 건지 (4주)   C_CLIP: 레코드크기 상한 c
# DELTA: DP의 δ   KAPPA: 릿지 세기 조절 κ   T_MAIN: 학습에쓰는 주 수 (2년)
D_LAGS = 4
C_CLIP = 3.0  # clipping constant c
DELTA = 1e-5  # delta of (epsilon, delta)-DP
KAPPA = 3.0  # regularization constant
LAMBDA0 = 1e-3  # negligible ridge of the non-private reference
T_MAIN = 104  # training weeks
T_TEST = 52  # test weeks
MU = math.log(3.3)  # public standardization constants
SCALE = 0.5

# Generator defaults (Appendix B, Table 12)
# ===== 가짜시장을 만드는 레시피 (부록 B, Table 12) =====
# 진짜 점포 매출데이터는 세상에 없어서 직접 만들어 씀
# phi: 지난주분위기가이번주까지얼마나이어지나   rho: 시장 전체가 같이 출렁이는 비중
# noise_sd: 장부를 대충 적어서 생기는 오차라고 생각하면 됨
GEN = dict(
    phi=0.6,  # persistence of the demand deviation
    rho=0.5,  # share of the market-wide shock
    shock_sd=0.25,  # s.d. of the weekly shock
    store_sd=0.3,  # store-level dispersion (log)
    sector_offsets=(-0.10, 0.05, 0.20),
    noise_sd=0.12,  # measurement noise (log)
    index_noise_sd=0.05,  # noise of the public index
    seollal=0.6,
    chuseok=0.8,  # holiday lifts (log points)
)
# Twelve-month seasonal profile in log points, within -10% to +20% of the mean.
MONTH_PROFILE = np.array([-0.04, -0.10, -0.02, 0.02, 0.06, 0.00, -0.08, -0.06, 0.04, 0.08, 0.03, 0.18])
MONTH_PROFILE = MONTH_PROFILE - MONTH_PROFILE.mean()
SEOLLAL_WEEKS = (5, 6)  # week-of-year of the two Seollal weeks
CHUSEOK_WEEKS = (38, 39)  # week-of-year of the two Chuseok weeks
BURN = 52  # burn-in weeks (one calendar year)


# --------------------------------------------------------------------------
# Analytic Gaussian mechanism (Balle and Wang, 2018, Theorem 8)
# --------------------------------------------------------------------------
# 잡음세기의 기본 단위를 구함. 민감도 1짜리질문에 잡음을 얼마나넣어야 (ε, δ)-DP가 돼는지
# 옛날 공식(classical)은 ε이 1보다 크면 잡음을덜 넣어 버려서 여기선정확한 버전(analytic)을씀
def s_delta(eps, delta=DELTA):
    """Smallest noise scale per unit of sensitivity giving (eps, delta)-DP."""
    if not np.isfinite(eps):
        return 0.0

    return _s_delta(float(eps), float(delta))


# 같은 ε을수백 번 물어보니까 한 번 계산한 건기억해 둠 (캐시)
# 방정식을 손으로 못풀어서 brentq한테근을 찾아 달라고 시킴
@functools.cache
def _s_delta(eps, delta):
    def f(s):
        return norm.cdf(0.5 / s - eps * s) - math.exp(eps + norm.logcdf(-0.5 / s - eps * s)) - delta

    return brentq(f, 1e-4, 1e4, xtol=1e-12)


# 교과서에 나오는옛날공식. 비교용으로만 씀 (Table S1)
def classical_scale(eps, delta=DELTA):
    return math.sqrt(2 * math.log(1.25 / delta)) / eps


# 옛날 공식대로잡음을넣으면 실제로는 ε이 얼마짜리보호인지 거꾸로 계산
# ε = 100이라고 믿었는데 사실 300이었다는 희안한 결과가 여기서 나옴
def true_eps_of_scale(s, delta=DELTA):
    """epsilon actually delivered by a unit-sensitivity Gaussian scale s."""

    def f(eps):
        return norm.cdf(0.5 / s - eps * s) - math.exp(eps + norm.logcdf(-0.5 / s - eps * s)) - delta

    return brentq(f, 1e-6, 5e3)


# 잡음을 얼마나세게 넣을지 정하는 곳. 여기가 찐핵심임
# level="event": 가게의 '한 주'만숨김 -> 민감도 c²
# level="user" : 가게를 통채로 숨김 -> 민감도 T·c² (T배더 빡셈 ㄷㄷ)
# eps가 작을수록 프라이버시는 든든해지는데 잡음도 같이 커짐. 공짜는 없음
def sigma_of(eps, level, T, c=C_CLIP):
    """Noise s.d. of the release. level: 'user' (one store) or 'event' (one store-week)."""
    sens = c * c * (T if level == "user" else 1)
    return sens * s_delta(eps)


# --------------------------------------------------------------------------
# Synthetic market
# --------------------------------------------------------------------------
# 시장 하나의정보를 담아두는 빈 상자. 속성은 make_market에서 채움
class Market:
    """One synthetic market: per-store clipped statistics and test moments."""

    pass


# 가게 N곳의 주간매출(로그)을 지어내는 함수
# 매출 = 가게 체급 + 월별 계절 + 명절 특수 + 수요 출렁임 + 장부 오차
# 수요출렁임은 지난주 값을 phi만큼 물려받고, 시장 공통 충격 u와 가게 개별 충격 v가 더해짐
# variant가 linear가 아니면 일부러말안 듣는시장을 만듦 (E8에서 모형을괴롭히는 용도)
def simulate_log_sales(N, n_weeks, rng, gen, variant="linear"):
    """Weekly log sales (N x n_weeks), the public index (n_weeks) and calendars."""
    g = gen
    week = np.arange(n_weeks)
    woy = week % 52
    month = (woy * 12) // 52
    seol = np.isin(woy, SEOLLAL_WEEKS).astype(float)
    chus = np.isin(woy, CHUSEOK_WEEKS).astype(float)
    sector = rng.integers(0, len(g["sector_offsets"]), size=N)
    alpha = MU + np.asarray(g["sector_offsets"])[sector] + g["store_sd"] * rng.standard_normal(N)
    # median of exp(alpha) stays at 3.3 because the sector offsets are centred below
    alpha = alpha - np.mean(g["sector_offsets"])

    u = g["shock_sd"] * rng.standard_normal(n_weeks)
    if variant == "linear":
        v = g["shock_sd"] * rng.standard_normal((N, n_weeks))
        eta = g["noise_sd"] * rng.standard_normal((N, n_weeks))
    else:  # heavy tails: Student-t(3) shocks and measurement noise
        t3 = lambda size: rng.standard_t(3, size=size) * 0.7
        v = g["shock_sd"] * t3((N, n_weeks))
        eta = g["noise_sd"] * t3((N, n_weeks))
    d = np.zeros((N, n_weeks))
    sr, s1 = math.sqrt(g["rho"]), math.sqrt(1 - g["rho"])
    d[:, 0] = (sr * u[0] + s1 * v[:, 0]) / math.sqrt(1 - g["phi"] ** 2)
    for t in range(1, n_weeks):
        d[:, t] = g["phi"] * d[:, t - 1] + sr * u[t] + s1 * v[:, t]

    hol = g["seollal"] * seol + g["chuseok"] * chus
    if variant == "linear":
        logs = alpha[:, None] + MONTH_PROFILE[month][None, :] + hol[None, :] + d + eta
    else:
        # sector-specific holiday lifts, holiday-momentum interaction, saturating demand
        lift = np.array([1.4, 0.8, 0.6])[sector][:, None]
        d_prev = np.concatenate([np.zeros((N, 1)), d[:, :-1]], axis=1)
        inter = 0.8 * hol[None, :] * np.tanh(d_prev / 0.3)
        d_sat = np.tanh(d)
        logs = alpha[:, None] + MONTH_PROFILE[month][None, :] + lift * hol[None, :] + inter + d_sat + eta
    # public market index: the market-wide shock in units of its s.d., plus publication noise
    index = u / g["shock_sd"] + g["index_noise_sd"] * rng.standard_normal(n_weeks)
    return logs, index, month, seol, chus, sector


# 예측에 쓸 재료(feature)를 한줄씩 차림: 지난 4주 매출, 몇 월인지, 명절인지, 지난주 시장지수
# 이번 주 지수가 아니라지난주지수를 쓰는이유: 이번 주 건 아직 발표가 안났으니까
def build_features(y, index, month, seol, chus, t0, t1, index_mode="lagged", months=True):
    """Feature tensor for target weeks t0..t1-1. y is N x n_weeks (standardized, level removed)."""
    N = y.shape[0]
    tt = np.arange(t0, t1)
    cols = [y[:, tt - k] for k in range(1, D_LAGS + 1)]
    X = [np.stack(cols, axis=2)]
    if months:
        X.append(np.broadcast_to(np.eye(12)[month[tt]][None, :, :], (N, len(tt), 12)))
    X.append(np.broadcast_to(np.stack([seol[tt], chus[tt]], axis=1)[None, :, :], (N, len(tt), 2)))
    if index_mode == "lagged":
        X.append(np.broadcast_to(index[tt - 1][None, :, None], (N, len(tt), 1)))
    elif index_mode == "same":
        X.append(np.broadcast_to(index[tt][None, :, None], (N, len(tt), 1)))
    return np.concatenate(X, axis=2), y[:, tt]


# 레코드 한줄이너무 크면 길이를 c로 눌러 버림 (클리핑)
# 한 줄이 낼수있는 영향력에 상한을 걸어야 잡음 크기를정할 수 있음
# 튀는애 한 명때문에 다 같이 잡음 폭탄맞는걸 막는 역활
# 두 번째 반환값은 눌린 레코드의 비율 (c = 3이면 약 11%)
def clip_rows(Z, c):
    nrm = np.linalg.norm(Z, axis=2, keepdims=True)
    f = np.minimum(1.0, c / np.maximum(nrm, 1e-12))
    return Z * f, float((nrm > c).mean())


# 시장 하나를 처음부터 끝까지 만드는 함수. 순서는 이럼
# 1) 매출 생성 -> 2) 표준화 -> 3) 가게마다 자기 평균 빼기 -> 4) feature 만들기 -> 5) 클리핑 -> 6) 가게별 통계 M_i 계산
# 3번이 중요함: 가게의 매출 '수준'은 가게밖으로 절대 안나감. 같이배우는 건움직임패턴뿐
# M_i는 (d+1)×(d+1) 표하나. 가게가 조합에 보내는 건 이 표가 전부고매출 원본은안 보냄
# test용통계(Sigma, cxy, yy)는 채점용이라 클리핑도잡음도안 넣음
def make_market(
    N,
    seed,
    T=T_MAIN,
    gen=None,
    c=C_CLIP,
    variant="linear",
    index_mode="lagged",
    months=True,
    T_hist=None,
    noisy_store_factor=None,
    keep_raw=False,
):
    """Generate one market.

    T       training weeks used by every store (the last T weeks before the test year)
    T_hist  weeks of history generated (>= T); markets with the same seed and T_hist share
            an identical test window whatever T is.
    """
    g = dict(GEN)
    if gen:
        g.update(gen)
    T_hist = T_hist or T
    rng = np.random.default_rng(seed)
    n_weeks = BURN + T_hist + T_TEST
    logs, index, month, seol, chus, sector = simulate_log_sales(N, n_weeks, rng, g, variant)
    if noisy_store_factor:  # E5: store 0 gets k times the measurement noise of its peers
        logs[0] += math.sqrt(noisy_store_factor**2 - 1) * g["noise_sd"] * rng.standard_normal(n_weeks)
    y_raw = (logs - MU) / SCALE
    t_test = BURN + T_hist
    t_train = t_test - T
    level = y_raw[:, t_train:t_test].mean(axis=1, keepdims=True)  # the store's own training mean
    y = y_raw - level  # never leaves the store

    Xtr, ytr = build_features(y, index, month, seol, chus, t_train, t_test, index_mode, months)
    Xte, yte = build_features(y, index, month, seol, chus, t_test, t_test + T_TEST, index_mode, months)
    Ztr = np.concatenate([Xtr, ytr[:, :, None]], axis=2)
    Ztr, clipped = clip_rows(Ztr, c)
    M = np.matmul(Ztr.transpose(0, 2, 1), Ztr)  # N x (d+1) x (d+1)

    m = Market()
    m.N, m.T, m.d, m.c = N, T, Xtr.shape[2], c
    m.M = M
    m.clipped = clipped
    Zte = np.concatenate([Xte, yte[:, :, None]], axis=2)
    Mte = np.matmul(Zte.transpose(0, 2, 1), Zte).sum(axis=0) / (N * T_TEST)
    m.Sigma, m.cxy, m.yy = Mte[:-1, :-1], Mte[:-1, -1], Mte[-1, -1]
    m.mse_mean = float((yte**2).mean())  # mean predictor (level removed)
    m.Xte, m.yte = Xte, yte
    m.sector = sector
    if keep_raw:
        m.Xtr, m.ytr = Xtr, ytr
    return m


# --------------------------------------------------------------------------
# Estimators
# --------------------------------------------------------------------------
# 계수 w의 시험 점수(MSE). 예측을 일일히 다시 돌리지 않고 미리 구해 둔통계로 한 방에 계산
def mse_of(w, m):
    return float(w @ m.Sigma @ w - 2 * w @ m.cxy + m.yy)


# 평범한 릿지 회귀. lam이 아주 작으면 그냥최소제곱이랑 같음
def ridge(Mtot, lam):
    d = Mtot.shape[0] - 1
    return np.linalg.solve(Mtot[:d, :d] + lam * np.eye(d), Mtot[:d, d])


# 대칭 모양의 잡음 표를 만듦. 대각선 위쪽만 뽑고 아래쪽은 복붙
# M이 대칭이라반쪽만공개하면 되고, 그래서잡음도 반쪽만 있으면 됨
def sym_noise(dim, sigma, rng):
    E = rng.standard_normal((dim, dim))
    E = np.triu(E) + np.triu(E, 1).T
    return sigma * E


# 가게들이보낸 통계합계(Mtot)에 잡음을뿌린 다음회귀를 푸는함수
# 순서: 1) 합계에 잡음 추가 -> 2) 릿지로 안정화 -> 3) 계수 구하기
# 잡음을 넣으면표가 맛이가서역행렬이 터질수 있음. 그래서 λ를 더해 줌
# 잡음이 클수록 λ도 같이 커짐. kappa = 3이면 않 터지는 게 보장됨
# 대신계수가 0 쪽으로 쪼그라듬 (논문의 shrinkage bias, 비용의 대부분이 이거)
def private_fit(Mtot, sigma, rng, kappa=KAPPA):
    """Sufficient-statistics perturbation with noise-scaled ridge."""
    d = Mtot.shape[0] - 1
    if sigma == 0:
        return ridge(Mtot, LAMBDA0)
    Mt = Mtot + sym_noise(d + 1, sigma, rng)
    lam = LAMBDA0 + kappa * sigma * math.sqrt(d)
    return np.linalg.solve(Mt[:d, :d] + lam * np.eye(d), Mt[:d, d])


# 명제 1을그대로 코드로 옮긴 것. 시뮬레이션을 안돌리고도 프라이버시 비용을미리맞힘
# 비용 = 편향(계수가 쪼그라들어 생기는 손해) + 분산(잡음이 흔들어서 생기는 손해)
# 이 값이시뮬레이션이랑얼마나 맞는지가논문의 검증 포인트
def closed_form(Mtot, sigma, m, kappa=KAPPA):
    """Proposition 1: (bias, variance, total) of the privacy excess."""
    d = Mtot.shape[0] - 1
    A, b = Mtot[:d, :d], Mtot[:d, d]
    w0 = np.linalg.solve(A + LAMBDA0 * np.eye(d), b)
    if sigma == 0:
        return 0.0, 0.0, 0.0
    lam = LAMBDA0 + kappa * sigma * math.sqrt(d)
    Ai = np.linalg.inv(A + lam * np.eye(d))
    wl = Ai @ b
    bias = mse_of(wl, m) - mse_of(w0, m)
    S = Ai @ m.Sigma @ Ai
    var = sigma**2 * ((1 + wl @ wl) * np.trace(S) + wl @ S @ wl)
    return float(bias), float(var), float(bias + var)


# 가게를무작위로줄세운 다음 앞에서부터 N곳을연합으로 삼음
# 작은연합은항상 큰 연합안에 들어있음. 그래서 크기끼리 비교가공평함 (paired nested design)
# 누적합을 쓰면통계를매번 다시더할 필요가없음
def nested_stats(m, sizes, rng):
    """Pooled statistics of nested coalitions: the first N stores of a random ordering."""
    order = rng.permutation(m.N)
    csum = np.cumsum(m.M[order], axis=0)
    return {n: csum[n - 1] for n in sizes}


# 비용 곡선이 허용치 gamma를 넘는 지점 r*를 찾음
# 점들이좀삐뚤빼뚤해서 먼저단조 증가 곡선으로 다듬고(PAVA) 그다음 사이를 보간함
def crossing(r, g, gamma):
    """Largest r at which the pooled curve g(r) stays within gamma (isotonic in log r)."""
    r, g = np.asarray(r, float), np.asarray(g, float)
    o = np.argsort(r)
    r, g = r[o], g[o]
    # pool adjacent violators -> non-decreasing curve
    vals, wts, lo, hi = [], [], [], []
    for ri, gi in zip(r, g, strict=True):
        vals.append(gi)
        wts.append(1.0)
        lo.append(ri)
        hi.append(ri)
        while len(vals) > 1 and vals[-2] > vals[-1]:
            v = (vals[-2] * wts[-2] + vals[-1] * wts[-1]) / (wts[-2] + wts[-1])
            w = wts[-2] + wts[-1]
            l = lo[-2]
            h = hi[-1]
            for lst in (vals, wts, lo, hi):
                lst.pop()
                lst.pop()
            vals.append(v)
            wts.append(w)
            lo.append(l)
            hi.append(h)
    xs = np.array([math.sqrt(a * b) for a, b in zip(lo, hi, strict=True)])
    ys = np.array(vals)
    if ys[0] > gamma:
        return float("nan")
    if ys[-1] <= gamma:
        return float(xs[-1])
    k = int(np.argmax(ys > gamma))
    x0, x1, y0, y1 = xs[k - 1], xs[k], ys[k - 1], ys[k]
    return float(math.exp(math.log(x0) + (gamma - y0) / (y1 - y0) * (math.log(x1) - math.log(x0))))


# 위랑 같은 r*를 이번엔 닫힌형식으로 구함. sigma를 촘촘히 바꿔가며 훑는 방식
def closed_form_rstar(Mtot, n, m, gamma, kappa=KAPPA):
    """r*(gamma) from Proposition 1 by scanning sigma on the non-private statistics."""
    w0 = ridge(Mtot, LAMBDA0)
    base = mse_of(w0, m)
    grid = np.logspace(-5, 0, 241)
    rel = np.array([closed_form(Mtot, r * n, m, kappa)[2] / base for r in grid])
    ok = rel <= gamma
    if not ok[0]:
        return float("nan")
    k = int(np.argmin(ok)) if not ok.all() else len(grid) - 1
    if ok.all():
        return float(grid[-1])
    x0, x1, y0, y1 = grid[k - 1], grid[k], rel[k - 1], rel[k]
    return float(math.exp(math.log(x0) + (gamma - y0) / (y1 - y0) * (math.log(x1) - math.log(x0))))


# --------------------------------------------------------------------------
# Experiments
# --------------------------------------------------------------------------
EPS_USER = [1, 2, 5, 10, 20, 50, 100]
EPS_EVENT = [1, 5, 20]
N_GRID = [1, 2, 3, 5, 10, 20, 30, 50, 75, 100, 150, 200, 300, 500, 750, 1000, 1500, 2000, 3000, 5000]


# [E1] 시장하나(가게 123곳)에서 ε을바꿔 가며정확도가 어떻게변하나
# 두 가지 보호 단위를 나란히 봄. 평균예측, 혼자 학습, 다 같이 학습(비공개 없음)이 비교 기준
# 편향과 분산을 따로떼서 보는 것까지가 Table 4
def e1(cfg):
    """Accuracy against epsilon at both granularities, N = 123 (one market)."""
    eps_grid = [0.5, 1, 2, 5, 10, 20, 50, 100, float("inf")]
    n_mk, n_draw = cfg["e1_markets"], cfg["e1_draws"]
    acc = {lvl: {e: dict(mse=[], bias=[], var=[], pvar=[]) for e in eps_grid} for lvl in ("event", "user")}
    base = dict(mean=[], solo=[], central=[])
    for s in range(n_mk):
        m = make_market(123, 1000 + s, keep_raw=True)
        rng = np.random.default_rng(50_000 + s)
        Mtot = m.M.sum(axis=0)
        w0 = ridge(Mtot, LAMBDA0)
        mse0 = mse_of(w0, m)
        base["mean"].append(m.mse_mean)
        base["central"].append(mse0)
        solo = []
        for i in range(m.N):
            wi = ridge(m.M[i], LAMBDA0)
            solo.append(float(((m.Xte[i] @ wi - m.yte[i]) ** 2).mean()))
        base["solo"].append(float(np.mean(solo)))
        for lvl in ("event", "user"):
            for e in eps_grid:
                sig = sigma_of(e, lvl, m.T)
                ws = np.array([private_fit(Mtot, sig, rng) for _ in range(n_draw if sig > 0 else 1)])
                mses = np.array([mse_of(w, m) for w in ws])
                wbar = ws.mean(axis=0)
                a = acc[lvl][e]
                a["mse"].append(mses.mean())
                a["bias"].append(mse_of(wbar, m) - mse0)  # shrinkage bias
                a["var"].append(mses.mean() - mse_of(wbar, m))  # noise variance
                a["pvar"].append(closed_form(Mtot, sig, m)[1])
    out = dict(
        N=123,
        T=T_MAIN,
        markets=n_mk,
        draws=n_draw,
        rmse_mean=float(np.sqrt(np.mean(base["mean"]))),
        rmse_solo=float(np.sqrt(np.mean(base["solo"]))),
        rmse_central=float(np.sqrt(np.mean(base["central"]))),
        rows=[],
    )
    for e in eps_grid:
        row = dict(eps=("inf" if not np.isfinite(e) else e))
        for lvl, tag in (("event", "sw"), ("user", "sl")):
            a = acc[lvl][e]
            row["rmse_" + tag] = float(np.sqrt(np.mean(a["mse"])))
            row["bias_" + tag] = float(np.mean(a["bias"]))
            row["var_" + tag] = float(np.mean(a["var"]))
            row["prop1_var_" + tag] = float(np.mean(a["pvar"]))
            hw = 1.96 * np.std(np.sqrt(a["mse"]), ddof=1) / math.sqrt(len(a["mse"]))
            row["hw_" + tag] = float(hw)
        out["rows"].append(row)
    return out


# [E2] 메인 실험. 가게 5,000곳짜리 시장에서 연합 크기 N과 ε을 격자로 다 돌림
# 결과를 r = 잡음/(N·T) 하나로 줄 세우면점들이 곡선 하나에올라탐. 이게 '숫자하나가 비용을정한다'는 주장
# 시드 24개를 평균 냄. 한두개로는 운빨이너무큼
def e2_main(cfg):
    """Paired nested coalitions on a 5,000-store market: simulated excess and Prop. 1."""
    nmax, seeds = cfg["e2_nmax"], cfg["e2_seeds"]
    sizes = [n for n in N_GRID if n <= nmax]
    regimes = [("user", e) for e in EPS_USER] + [("event", e) for e in EPS_EVENT]
    sim = {(lvl, e, n): [] for lvl, e in regimes for n in sizes}
    pred = {k: [] for k in sim}
    npm = {n: [] for n in sizes}
    mean_pred = []
    for s in range(seeds):
        m = make_market(nmax, 2000 + s)
        rng = np.random.default_rng(60_000 + s)
        stats = nested_stats(m, sizes, rng)
        mean_pred.append(m.mse_mean)
        for n in sizes:
            base = mse_of(ridge(stats[n], LAMBDA0), m)
            npm[n].append(base)
            for lvl, e in regimes:
                sig = sigma_of(e, lvl, m.T)
                sim[(lvl, e, n)].append(mse_of(private_fit(stats[n], sig, rng), m) - base)
                pred[(lvl, e, n)].append(closed_form(stats[n], sig, m)[2])
    cells = []
    for lvl, e, n in sim:
        r = C_CLIP**2 * s_delta(e) / (n * (T_MAIN if lvl == "event" else 1))
        cells.append(
            dict(
                level=lvl,
                eps=e,
                N=n,
                r=r,
                np_mse=float(np.mean(npm[n])),
                sim=float(np.mean(sim[(lvl, e, n)])),
                pred=float(np.mean(pred[(lvl, e, n)])),
                rel_sim=float(np.mean(np.array(sim[(lvl, e, n)]) / np.array(npm[n]))),
                rel_pred=float(np.mean(np.array(pred[(lvl, e, n)]) / np.array(npm[n]))),
            )
        )
    out = dict(Nmax=nmax, seeds=seeds, T=T_MAIN, mse_mean=float(np.mean(mean_pred)), cells=cells)
    rs = [c["r"] for c in cells]
    for gname, gamma in (("10", 0.10), ("5", 0.05)):
        out["rstar_sim_" + gname] = crossing(rs, [c["rel_sim"] for c in cells], gamma)
        out["rstar_pred_" + gname] = crossing(rs, [c["rel_pred"] for c in cells], gamma)
        for lvl in ("user", "event"):
            sub = [c for c in cells if c["level"] == lvl]
            out[f"rstar_sim_{gname}_{lvl}"] = crossing(
                [c["r"] for c in sub], [c["rel_sim"] for c in sub], gamma
            )
    big = [c for c in cells if c["sim"] > 0.01]
    gaps = [abs(c["sim"] - c["pred"]) / c["sim"] for c in big]
    out["agreement"] = dict(
        cells=len(big),
        within10=int(np.sum(np.array(gaps) <= 0.10)),
        median_gap=float(np.median(gaps)),
        max_gap=float(np.max(gaps)),
    )
    return out


# [E2 보충] 학습 기간 T를 1년, 2년, 3년, 4년으로 바꿔 봄
# 가게단위보호는 기간을늘려도비용이 금새 줄지 않는다는 걸확인
# 1년만 쓰면 계절 패턴을제대로 못배워서 따로 놂
def e2_history(cfg):
    """Effect of history length: markets with 208 training weeks cut to the last T weeks."""
    nmax, seeds = cfg["hist_nmax"], cfg["hist_seeds"]
    sizes = [n for n in (5, 20, 50, 100, 200, 500, 1000, 2000) if n <= nmax]
    regimes = [("user", 5), ("user", 20), ("user", 100), ("event", 5), ("event", 1)]
    rows = []
    for months in (True, False):
        for T in (52, 104, 156, 208):
            sim = {(lvl, e, n): [] for lvl, e in regimes for n in sizes}
            pred = {k: [] for k in sim}
            npm = {n: [] for n in sizes}
            for s in range(seeds):
                m = make_market(nmax, 3000 + s, T=T, T_hist=208, months=months)
                rng = np.random.default_rng(70_000 + s)  # same ordering for every T
                stats = nested_stats(m, sizes, rng)
                for n in sizes:
                    base = mse_of(ridge(stats[n], LAMBDA0), m)
                    npm[n].append(base)
                    for lvl, e in regimes:
                        sig = sigma_of(e, lvl, T)
                        sim[(lvl, e, n)].append(mse_of(private_fit(stats[n], sig, rng), m) - base)
                        pred[(lvl, e, n)].append(closed_form(stats[n], sig, m)[2])
            for n in sizes:
                rows.append(dict(d=19 if months else 7, T=T, N=n, regime="np", value=float(np.mean(npm[n]))))
                for lvl, e in regimes:
                    rows.append(
                        dict(
                            d=19 if months else 7,
                            T=T,
                            N=n,
                            regime=f"{lvl} eps={e}",
                            sim=float(np.mean(sim[(lvl, e, n)])),
                            pred=float(np.mean(pred[(lvl, e, n)])),
                        )
                    )
    return dict(Nmax=nmax, seeds=seeds, rows=rows)


# [E3] 최소몇 곳이 모여야하나 (N*)
# 공식: N* = c² · s(ε) / r*
# 가게 단위 보호는 한 주 단위 보호보다 T배많은 가게가필요함
def e3(res_e2):
    """Minimum viable coalition N*(eps, gamma) on the simulation grid and from the formula."""
    cells = res_e2["cells"]
    sizes = sorted({c["N"] for c in cells})
    rows = []
    for lvl, eps_list in (("user", EPS_USER), ("event", EPS_EVENT)):
        for e in eps_list:
            row = dict(level=lvl, eps=e)
            for gname, gamma in (("10", 0.10), ("5", 0.05)):
                rel = {c["N"]: c["rel_sim"] for c in cells if c["level"] == lvl and c["eps"] == e}
                nstar = None
                for n in sizes:  # smallest N beyond which the excess stays within gamma
                    if all(rel[k] <= gamma for k in sizes if k >= n):
                        nstar = n
                        break
                rstar = res_e2["rstar_sim_" + gname]
                formula = C_CLIP**2 * s_delta(e) / rstar / (T_MAIN if lvl == "event" else 1)
                row["grid_" + gname] = nstar
                row["formula_" + gname] = float(formula)
            rows.append(row)
    out = dict(rows=rows)
    for gname in ("10", "5"):
        pts = [(r["eps"], r["grid_" + gname]) for r in rows if r["level"] == "user" and r["grid_" + gname]]
        if len(pts) >= 3:
            out["slope_" + gname] = float(
                np.polyfit(np.log([p[0] for p in pts]), np.log([p[1] for p in pts]), 1)[0]
            )
    out["slope_s_delta"] = float(np.polyfit(np.log(EPS_USER), np.log([s_delta(e) for e in EPS_USER]), 1)[0])
    return out


# [E4] 연합의가치 v(k)와 1인당 몫 v(k)/k
# 프라이버시가 없으면 혼자가 제일 이득이라 연합이안 뭉쳐짐
# 잡음이 생기면 작은 연합은 쓸모가없어져서 어느정도 모여야 값이 나옴 (임계 규모)
def e4(cfg, res_e3):
    """Coalition value v(k), per-member peak k_hat and stability (closed-form value curve)."""
    nmax, seeds = cfg["e2_nmax"], cfg["e4_seeds"]
    ks = sorted(
        set(
            list(range(1, 31))
            + [35, 40, 50, 60, 75, 100, 125, 150, 200, 250, 300, 400, 500, 750, 1000, 1500, 2000, 3000, 5000]
        )
    )
    ks = [k for k in ks if k <= nmax]
    regimes = [("np", None)] + [("event", e) for e in (20, 5, 1)] + [("user", e) for e in (100, 20, 5, 1)]
    val = {reg: np.zeros(len(ks)) for reg in regimes}
    for s in range(seeds):
        m = make_market(nmax, 2000 + s)
        rng = np.random.default_rng(60_000 + s)
        stats = nested_stats(m, ks, rng)
        for j, k in enumerate(ks):
            base = mse_of(ridge(stats[k], LAMBDA0), m)
            for reg in regimes:
                exc = 0.0 if reg[0] == "np" else closed_form(stats[k], sigma_of(reg[1], reg[0], m.T), m)[2]
                val[reg][j] += (m.mse_mean - base - exc) / seeds
    nstar = {(r["level"], r["eps"]): r for r in res_e3["rows"]}
    rows = []
    for reg in regimes:
        v = val[reg]
        per = v / np.array(ks)
        j = int(np.argmax(per))
        row = dict(
            regime="non-private" if reg[0] == "np" else f"{reg[0]} eps={reg[1]}",
            k_hat=ks[j],
            v_khat=float(v[j]),
        )
        if reg[0] == "np":
            row.update(nstar10=1, nstar5=1, v_nstar10=float(v[0]))
        else:
            r3 = nstar[reg]
            row.update(nstar10=r3["grid_10"], nstar5=r3["grid_5"])
            row["v_nstar10"] = float(v[ks.index(r3["grid_10"])]) if r3["grid_10"] in ks else None
        rows.append(row)
    curves = {
        ("non-private" if reg[0] == "np" else f"{reg[0]} eps={reg[1]}"): val[reg].tolist() for reg in regimes
    }
    return dict(k=ks, rows=rows, curves=curves)


# Shapley 값을 정석대로 계산. 가능한 연합을 전부 따져서가게가 늘면 계산량이 폭발함 (2의 N제곱)
def shapley_exact(Ms, vfun):
    n = len(Ms)
    cache = {}
    for mask in range(1 << n):
        idx = [i for i in range(n) if mask >> i & 1]
        cache[mask] = vfun(sum(Ms[i] for i in idx)) if idx else 0.0
    phi = np.zeros(n)
    fact = [math.factorial(k) for k in range(n + 1)]
    for mask in range(1 << n):
        sz = bin(mask).count("1")
        for i in range(n):
            if not mask >> i & 1:
                phi[i] += fact[sz] * fact[n - sz - 1] / fact[n] * (cache[mask | 1 << i] - cache[mask])
    return phi


# Shapley 값을 대충빠르게 계산. 줄서는 순서를 무작위로 50번 뽑아서 평균
def shapley_mc(Ms, vfun, perms, rng):
    n = len(Ms)
    phi = np.zeros(n)
    for _ in range(perms):
        order = rng.permutation(n)
        tot = np.zeros_like(Ms[0])
        prev = 0.0
        for i in order:
            tot = tot + Ms[i]
            cur = vfun(tot)
            phi[i] += cur - prev
            prev = cur
    return phi / perms


# [E5] 정석 계산과빠른 계산이 얼마나 비슷한지, 시간은 얼마나 드는지
# 0번 가게는 일부러장부오차를 4배로 줌. 엉터리 데이터를 낸 가게가꼴찌 몫을 받는지보려고
def e5(cfg):
    """Shapley cost and fidelity; store 0 has four times the measurement noise."""
    rows = []
    for n in (4, 6, 8, 10, 12, 20, 50, 100):
        t_ex, t_mc, rho, rank = [], [], [], []
        for s in range(cfg["e5_markets"]):
            m = make_market(n, 4000 + 100 * n + s, noisy_store_factor=4.0)
            rng = np.random.default_rng(80_000 + s)
            vfun = lambda Mt, m=m: m.mse_mean - mse_of(ridge(Mt, LAMBDA0), m)
            Ms = list(m.M)
            t = time.perf_counter()
            mc = shapley_mc(Ms, vfun, 50, rng)
            t_mc.append(time.perf_counter() - t)
            if n <= 12:
                t = time.perf_counter()
                ex = shapley_exact(Ms, vfun)
                t_ex.append(time.perf_counter() - t)
                rho.append(float(spearmanr(ex, mc)[0]))
            # rank of the noisy store, 1 = most valuable, n = least
            rank.append(int(np.argsort(np.argsort(-mc))[0]) + 1)
        rows.append(
            dict(
                N=n,
                exact_s=float(np.median(t_ex)) if t_ex else None,
                mc_s=float(np.median(t_mc)),
                spearman=rho,
                spearman_median=float(np.median(rho)) if rho else None,
                rank=rank,
                rank_median=float(np.median(rank)),
            )
        )
    return dict(markets=cfg["e5_markets"], perms=50, rows=rows)


# [E6] 가게한곳이 작정하고가짜통계를 보내면얼마나 망가지나
# 허용된 최대치를한 방향에 몰아넣는 최악의 공격을 가정
# 가게가 많을수록한 곳의 영향은 1/N로 줄어듦
def e6(cfg):
    """One poisoning store replaces its statistics with the worst allowed matrix (lag-1 direction)."""
    rows = []
    for n in (20, 100, 500, 2000):
        acc = dict(shift=[], bdir=[], bworst=[], drmse=[])
        for s in range(cfg["e6_markets"]):
            m = make_market(n, 5000 + 10 * n + s)
            d = m.d
            Mtot = m.M.sum(axis=0)
            w = ridge(Mtot, LAMBDA0)
            budget = m.T * m.c**2
            v = np.zeros(d + 1)
            v[0] = 1.0
            v[d] = 1.0
            v /= np.linalg.norm(v)
            Madv = budget * np.outer(v, v)  # Frobenius norm = T c^2
            w2 = ridge(Mtot - m.M[0] + Madv, LAMBDA0)
            A = Mtot[:d, :d] + LAMBDA0 * np.eye(d)
            u = np.zeros(d)
            u[0] = 1.0
            acc["shift"].append(np.linalg.norm(w2 - w))
            acc["bdir"].append(budget * (1 + np.linalg.norm(w)) / (u @ A @ u))
            acc["bworst"].append(budget * (1 + np.linalg.norm(w)) / np.linalg.eigvalsh(A)[0])
            acc["drmse"].append(math.sqrt(mse_of(w2, m)) - math.sqrt(mse_of(w, m)))
        rows.append(dict(N=n, **{k: float(np.mean(v_)) for k, v_ in acc.items()}))
    return dict(rows=rows)


# [E7] 차분 공격. 가게 한 곳이들어오기 전과 후의 공개값을 빼서 그가게 통계를 엿보는 수법
# 한주 단위 보호는 이 공격에 거의 다 털림. 가게 단위 보호는 잘 버팀
def e7(cfg):
    """Difference attack: release with and without one store, subtract."""
    grid = [("event", e) for e in (1, 5, 20, 100)] + [("user", e) for e in (1, 5, 20, 100, 1000)]
    out = {f"{lvl} eps={e}": [] for lvl, e in grid}
    for s in range(cfg["e7_markets"]):
        m = make_market(20, 6000 + s)
        rng = np.random.default_rng(90_000 + s)
        Mtot = m.M.sum(axis=0)
        iu = np.triu_indices(m.d + 1)
        for lvl, e in grid:
            sig = sigma_of(e, lvl, m.T)
            rel_with = Mtot + sym_noise(m.d + 1, sig, rng)
            rel_without = (Mtot - m.M[0]) + sym_noise(m.d + 1, sig, rng)
            est, tru = (rel_with - rel_without)[iu], m.M[0][iu]
            out[f"{lvl} eps={e}"].append(float(est @ tru / (np.linalg.norm(est) * np.linalg.norm(tru))))
    return dict(N=20, markets=cfg["e7_markets"], cosine={k: float(np.mean(v)) for k, v in out.items()})


# [E8] 시장이 모형의 가정대로 안 움직여도 괜찮은지 확인
# 더 복잡한 모형(gradient boosting)이 선형모형보다 낳지 않다는 것도여기서 봄
def e8(cfg):
    """Misspecification and the cost of linearity (N = 200)."""
    from sklearn.ensemble import HistGradientBoostingRegressor

    out = {}
    for variant in ("linear", "heavy"):
        lin, gbt, ratio = [], [], []
        for s in range(cfg["e8_markets"]):
            m = make_market(200, 7000 + s, variant=variant, keep_raw=True)
            rng = np.random.default_rng(95_000 + s)
            Mtot = m.M.sum(axis=0)
            w0 = ridge(Mtot, LAMBDA0)
            lin.append(mse_of(w0, m))
            gb = HistGradientBoostingRegressor(
                max_iter=200, learning_rate=0.05, max_leaf_nodes=15, random_state=s
            )
            gb.fit(m.Xtr.reshape(-1, m.d), m.ytr.reshape(-1))
            gbt.append(float(((gb.predict(m.Xte.reshape(-1, m.d)) - m.yte.reshape(-1)) ** 2).mean()))
            for e in (5, 20):
                sig = sigma_of(e, "user", m.T)
                ws = np.array([private_fit(Mtot, sig, rng) for _ in range(40)])
                mses = np.array([mse_of(w, m) for w in ws])
                simvar = mses.mean() - mse_of(ws.mean(axis=0), m)
                ratio.append(simvar / closed_form(Mtot, sig, m)[1])
        out[variant] = dict(
            rmse_linear=float(np.sqrt(np.mean(lin))),
            rmse_gbt=float(np.sqrt(np.mean(gbt))),
            var_ratio_min=float(np.min(ratio)),
            var_ratio_median=float(np.median(ratio)),
            var_ratio_max=float(np.max(ratio)),
        )
    return out


# [E9] 클리핑상한 c를바꿔봄
# c를 줄이면 잡음은줄지만눌리는 레코드가 늘어나서 결국 비슷비슷함
def e9(cfg):
    """The clipping constant as a design lever (N = 200, store-level privacy)."""
    rows = []
    for c in (1.5, 2.0, 3.0, 4.0):
        acc = dict(clip=[], np=[], e20=[], e5=[])
        for s in range(cfg["e9_markets"]):
            m = make_market(200, 7500 + s, c=c)
            rng = np.random.default_rng(96_000 + s)
            Mtot = m.M.sum(axis=0)
            acc["clip"].append(m.clipped)
            acc["np"].append(mse_of(ridge(Mtot, LAMBDA0), m))
            for e, key in ((20, "e20"), (5, "e5")):
                sig = sigma_of(e, "user", m.T, c)
                acc[key].append(np.mean([mse_of(private_fit(Mtot, sig, rng), m) for _ in range(20)]))
        rows.append(
            dict(
                c=c,
                clipped=float(np.mean(acc["clip"])),
                rmse_np=float(np.sqrt(np.mean(acc["np"]))),
                rmse_eps20=float(np.sqrt(np.mean(acc["e20"]))),
                rmse_eps5=float(np.sqrt(np.mean(acc["e5"]))),
            )
        )
    return dict(rows=rows)


# 시장 하나의 r*를두 가지 방법으로 구함: 닫힌형식, 시뮬레이션
def rstar_market(m, rng):
    """r*(10%), r*(5%) of one market: closed form and simulation (store-level eps in {5, 20, 100})."""
    sizes = [n for n in (30, 50, 75, 100, 150, 200, 300, 500, 750, 1000, 1500, 2000) if n <= m.N]
    stats = nested_stats(m, sizes, rng)
    Mfull = m.M.sum(axis=0)
    base_full = mse_of(ridge(Mfull, LAMBDA0), m)
    rs, rel = [], []
    for n in sizes:
        base = mse_of(ridge(stats[n], LAMBDA0), m)
        for e in (5, 20, 100):
            sig = sigma_of(e, "user", m.T)
            exc = np.mean([mse_of(private_fit(stats[n], sig, rng), m) for _ in range(4)]) - base
            rs.append(sig / (n * m.T))
            rel.append(exc / base)
    return dict(
        np_mse=base_full,
        cf10=closed_form_rstar(Mfull, m.N * m.T, m, 0.10),
        cf5=closed_form_rstar(Mfull, m.N * m.T, m, 0.05),
        sim10=crossing(rs, rel, 0.10),
        sim5=crossing(rs, rel, 0.05),
    )


# 기하평균. r*처럼 몇 배씩 차이 나는 값은 그냥 평균보다 이게 맞음
def gmean(x):
    x = np.array([v for v in x if v is not None and np.isfinite(v) and v > 0])
    return float(np.exp(np.log(x).mean())) if len(x) else float("nan")


# [E10] 시장 설정을 81가지로바꿔 가며 r*가 얼마나달라지나
# 설정의 갯수는 81이지만 가게 체급 차이는 평균을 빼면 사라져서 실제로 다른 건 27가지
# 모든 설정에 같은 난수를 써서 설정차이만보이게 함
def e10(cfg):
    """How much does r* vary across the family? 81 configurations and realizations of the baseline."""
    levels = dict(
        phi=(0.3, 0.6, 0.8), rho=(0.2, 0.5, 0.8), store_sd=(0.15, 0.3, 0.6), noise_sd=(0.06, 0.12, 0.24)
    )
    nmk, nst = cfg["e10_markets"], cfg["e10_n"]
    configs = []
    for phi, rho, sd, ns in itertools.product(*levels.values()):
        res = []
        for s in range(nmk):
            # common random numbers: every configuration sees the same shocks
            m = make_market(nst, 8000 + s, gen=dict(phi=phi, rho=rho, store_sd=sd, noise_sd=ns))
            res.append(rstar_market(m, np.random.default_rng(97_000 + s)))
        configs.append(
            dict(
                phi=phi,
                rho=rho,
                store_sd=sd,
                noise_sd=ns,
                np_mse=float(np.mean([r["np_mse"] for r in res])),
                **{k: gmean([r[k] for r in res]) for k in ("cf10", "cf5", "sim10", "sim5")},
            )
        )
    base = []
    for s in range(cfg["e10_baseline"]):
        m = make_market(nst, 8900 + s)
        base.append(rstar_market(m, np.random.default_rng(98_000 + s)))
    fin = lambda k: [c[k] for c in configs if np.isfinite(c[k])]
    summary = {
        k: dict(min=float(np.min(fin(k))), median=float(np.median(fin(k))), max=float(np.max(fin(k))))
        for k in ("sim10", "cf10", "sim5", "cf5")
    }
    ratio = [c["sim10"] / c["cf10"] for c in configs if np.isfinite(c["sim10"]) and np.isfinite(c["cf10"])]
    summary["ratio_sim_cf"] = dict(
        min=float(np.min(ratio)), median=float(np.median(ratio)), max=float(np.max(ratio))
    )
    effects = []
    for par, lv in levels.items():
        for v in lv:
            sub = [c for c in configs if c[par] == v]
            effects.append(
                dict(
                    parameter=par,
                    level=v,
                    sim10=float(np.nanmedian([c["sim10"] for c in sub])),
                    cf10=float(np.nanmedian([c["cf10"] for c in sub])),
                    sim5=float(np.nanmedian([c["sim5"] for c in sub])),
                    np_mse=float(np.median([c["np_mse"] for c in sub])),
                )
            )
    return dict(configs=configs, baseline=base, summary=summary, main_effects=effects)


# [E11] 채점 기준을 바꿔 봄: 가게별예측오차 vs 시장 전체 합계의 오차
# 합계로 보면가게별실수는 서로 지워지는데잡음 탓에 생긴 실수는 안 지워짐. 그래서 상대 비용이 2배쯤 커짐
def e11(cfg):
    """Per-record against market-total accuracy for the same releases."""
    nmax = cfg["e11_n"]
    sizes = [n for n in (20, 100, 500, 2000) if n <= nmax]
    regimes = [("event", 5), ("user", 20), ("user", 5)]
    acc = {(reg, n): dict(rec=[], tot=[], rec0=[], tot0=[]) for reg in regimes for n in sizes}
    for s in range(cfg["e11_seeds"]):
        m = make_market(nmax, 9000 + s)
        rng = np.random.default_rng(99_000 + s)
        stats = nested_stats(m, sizes, rng)
        Xbar, ybar = m.Xte.mean(axis=0), m.yte.mean(axis=0)  # market total / N, per test week
        tot = lambda w, Xbar=Xbar, ybar=ybar: float(((Xbar @ w - ybar) ** 2).mean())
        for n in sizes:
            w0 = ridge(stats[n], LAMBDA0)
            for reg in regimes:
                sig = sigma_of(reg[1], reg[0], m.T)
                ws = [private_fit(stats[n], sig, rng) for _ in range(cfg["e11_draws"])]
                a = acc[(reg, n)]
                a["rec0"].append(mse_of(w0, m))
                a["tot0"].append(tot(w0))
                a["rec"].append(np.mean([mse_of(w, m) for w in ws]))
                a["tot"].append(np.mean([tot(w) for w in ws]))
    rows = []
    for (reg, n), a in acc.items():
        rec0, tot0 = np.mean(a["rec0"]), np.mean(a["tot0"])
        rr, rt = np.mean(a["rec"]) / rec0 - 1, np.mean(a["tot"]) / tot0 - 1
        rows.append(
            dict(
                regime=f"{reg[0]} eps={reg[1]}",
                N=n,
                np_rec=float(rec0),
                rel_rec=float(rr),
                np_tot=float(tot0),
                rel_tot=float(rt),
                ratio=float(rt / rr) if rr > 0.005 else None,
            )
        )
    return dict(Nmax=nmax, rows=rows)


# [E12] 시장지수를 이번주것, 지난주 것, 아예 없이 써봄
# 이번 주 지수를 쓰면 예측은좋아지는데프라이버시 댓가도 커짐
def e12(cfg):
    """Nowcast or forecast: same-week, lagged, or no public index."""
    regimes = [("event", 5), ("user", 20), ("user", 5)]
    rows = []
    for mode in ("lagged", "same", "none"):
        for n in (20, 200):
            base, rel = [], {reg: [] for reg in regimes}
            for s in range(cfg["e12_seeds"]):
                m = make_market(n, 9500 + s, index_mode=mode)
                rng = np.random.default_rng(99_500 + s)
                Mtot = m.M.sum(axis=0)
                b = mse_of(ridge(Mtot, LAMBDA0), m)
                base.append(b)
                for reg in regimes:
                    sig = sigma_of(reg[1], reg[0], m.T)
                    rel[reg].append(
                        np.mean([mse_of(private_fit(Mtot, sig, rng), m) for _ in range(cfg["e12_draws"])]) - b
                    )
            rows.append(
                dict(
                    index=mode,
                    N=n,
                    np_mse=float(np.mean(base)),
                    **{f"{reg[0]} eps={reg[1]}": float(np.mean(rel[reg]) / np.mean(base)) for reg in regimes},
                )
            )
    return dict(rows=rows)


# [E13] 릿지 세기 κ를 1에서 4까지 바꿔봄
# κ가 작으면가끔 계산이 터짐(diverges). 3은 전 구간에서안 터지는제일 작은값
def e13(cfg):
    """The regularization constant kappa at a fixed per-row noise ratio r."""
    kappas, rs = (1.0, 1.5, 2.0, 3.0, 4.0), (0.003, 0.009, 0.03, 0.1)
    rows = []
    mkts = [make_market(2000, 9800 + s) for s in range(cfg["e13_markets"])]
    for n in (50, 1000):
        for r in rs:
            row = dict(N=n, r=r)
            for k in kappas:
                per = []
                for s, m in enumerate(mkts):
                    rng = np.random.default_rng(99_800 + s)
                    st = nested_stats(m, [n], rng)[n]
                    base = mse_of(ridge(st, LAMBDA0), m)
                    sig = r * n * m.T
                    per.append(
                        np.mean([mse_of(private_fit(st, sig, rng, kappa=k), m) for _ in range(6)]) / base - 1
                    )
                med, worst = float(np.median(per)), float(np.max(per))
                row[f"kappa={k}"] = dict(median=med, worst=worst, diverges=bool(worst > 10))
            rows.append(row)
    return dict(rows=rows)


# Table S1을 만드는함수
def s1_table():
    rows = []
    for e in (0.5, 1, 2, 5, 10, 20, 50, 100):
        s, cl = s_delta(e), classical_scale(e)
        rows.append(
            dict(eps=e, s_delta=s, eps_s=e * s, classical=cl, true_eps_classical=true_eps_of_scale(cl))
        )
    return rows


# --------------------------------------------------------------------------
FULL = dict(
    e1_markets=20,
    e1_draws=40,
    e2_nmax=5000,
    e2_seeds=24,
    hist_nmax=2000,
    hist_seeds=6,
    e4_seeds=24,
    e5_markets=5,
    e6_markets=10,
    e7_markets=30,
    e8_markets=5,
    e9_markets=10,
    e10_markets=3,
    e10_baseline=12,
    e10_n=2000,
    e11_n=3000,
    e11_seeds=8,
    e11_draws=4,
    e12_seeds=12,
    e12_draws=10,
    e13_markets=6,
)
QUICK = dict(
    e1_markets=4,
    e1_draws=10,
    e2_nmax=1000,
    e2_seeds=3,
    hist_nmax=500,
    hist_seeds=2,
    e4_seeds=3,
    e5_markets=2,
    e6_markets=2,
    e7_markets=5,
    e8_markets=1,
    e9_markets=2,
    e10_markets=1,
    e10_baseline=3,
    e10_n=500,
    e11_n=500,
    e11_seeds=2,
    e11_draws=2,
    e12_seeds=3,
    e12_draws=4,
    e13_markets=2,
)


# 실행 입구. --quick을 붙이면 맛보기로 10초, 안 붙이면 논문과같은 횟수로 약 1분
# 결과는 전부 results.json 하나에저장되고 몇일 뒤에 다시돌려도 같은 숫자가 나옴 (시드고정)
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--quick", action="store_true")
    ap.add_argument("--only", nargs="*", default=None)
    ap.add_argument("--out", default="results.json")
    args = ap.parse_args()
    cfg = QUICK if args.quick else FULL
    want = lambda k: args.only is None or k in args.only
    res = dict(
        config=cfg,
        constants=dict(
            d=19,
            T=T_MAIN,
            c=C_CLIP,
            delta=DELTA,
            kappa=KAPPA,
            generator=GEN,
            month_profile=MONTH_PROFILE.tolist(),
        ),
    )
    t00 = time.time()

    def run(key, fn, *a):
        t = time.time()
        res[key] = fn(*a)
        print(f"{key:12s} {time.time() - t:6.1f}s", flush=True)

    res["S1_calibration"] = s1_table()
    if want("E1"):
        run("E1", e1, cfg)
    if want("E2") or want("E3") or want("E4"):
        run("E2", e2_main, cfg)
        run("E2_history", e2_history, cfg)
        run("E3", e3, res["E2"])
    if want("E4"):
        run("E4", e4, cfg, res["E3"])
    if want("E5"):
        run("E5", e5, cfg)
    if want("E6"):
        run("E6", e6, cfg)
    if want("E7"):
        run("E7", e7, cfg)
    if want("E8"):
        run("E8", e8, cfg)
    if want("E9"):
        run("E9", e9, cfg)
    if want("E10"):
        run("E10", e10, cfg)
    if want("E11"):
        run("E11", e11, cfg)
    if want("E12"):
        run("E12", e12, cfg)
    if want("E13"):
        run("E13", e13, cfg)
    res["runtime_s"] = time.time() - t00
    with open(args.out, "w") as f:
        json.dump(res, f, indent=1)
    print(f"total {res['runtime_s']:.0f}s -> {args.out}")


if __name__ == "__main__":
    main()
