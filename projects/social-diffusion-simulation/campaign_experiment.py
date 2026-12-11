#!/usr/bin/env python3
"""Three-group social-campaign engagement experiment on Nemotron personas.

Between-subjects design. 300,000 personas are drawn from all 10 Nemotron-Personas
locales and randomly assigned to three groups of 100,000. Every persona is shown
the same underlying prompt --

    "You're scrolling through a media platform and you see a social awareness
     campaign, do you join in?"

-- but each GROUP sees it framed as a different campaign archetype:

    A · Viral Awareness Campaign            (ALS Ice Bucket Challenge)
    B · Influencer-Led Philanthropic Campaign (Team Trees / MrBeast)
    C · Decentralized Sociopolitical Movement (Black Lives Matter)

Each persona "answers" via an attribute-driven logistic model whose weights encode
the documented character of each archetype. This is a synthetic behavioural model,
not empirical survey data: the value is the *comparative demographic structure*
each framing produces, not the absolute levels (which are anchored per archetype
to reflect each campaign's real-world breadth).
"""
from __future__ import annotations
import json
import numpy as np
import pandas as pd

from nemotron_sim.config import DataConfig, NetworkConfig
from nemotron_sim.data import load_population
from nemotron_sim.features import _edu_score

N_PER_GROUP = 100_000
PER_LOCALE = 30_000            # 10 locales -> 300k personas
SEED = 2024

# ---------------------------------------------------------------- interest banks
# Multilingual substring patterns so signals survive across locales (EN/KO/VI/JA/
# FR/DE/PT/ES). Matched against hobbies + skills + persona text, lowercased.
PATTERNS = {
    "env": r"(nature|garden|hik|environment|sustainab|climate|\btree|outdoor|camping|"
           r"recycl|forest|wildlife|eco-|자연|등산|환경|정원|캠핑|나무|숲|thiên nhiên|"
           r"môi trường|leo núi|vườn|cắm trại|cây|rừng|自然|環境|登山|園芸|キャンプ|森|"
           r"environnement|randonnée|jardin|forêt|natur|umwelt|wandern|garten|wald|"
           r"natureza|meio ambiente|trilha|jardim|naturaleza|medio ambiente|senderismo|bosque)",
    "civic": r"(volunteer|communit|activis|politic|social justice|protest|charit|human rights|"
             r"advocacy|civic|equalit|\bmarch\b|봉사|지역사회|정치|시민|인권|평등|운동|"
             r"tình nguyện|cộng đồng|chính trị|hoạt động xã hội|nhân quyền|bình đẳng|"
             r"ボランティア|地域|政治|社会|人権|bénévol|communauté|politique|militant|justice|"
             r"ehrenamt|gemeinschaft|politik|gerechtigkeit|voluntári|comunidade|política|ativis|"
             r"direitos|voluntari|comunidad|activis|derechos)",
    "tech": r"(gaming|video game|youtube|stream|esports|e-sports|technolog|coding|programm|"
            r"social media|anime|influencer|tiktok|게임|유튜브|스트리밍|기술|애니|틱톡|"
            r"trò chơi|\bgame\b|công nghệ|lập trình|ゲーム|ユーチューブ|配信|技術|アニメ|"
            r"jeux vidéo|technologie|streaming|informatique|videospiele|jogos|tecnologia|"
            r"programação|videojuegos|tecnología|programación)",
    "pro": r"(donat|charit|help others|caregiv|nonprofit|non-profit|philanthrop|giving back|"
           r"mentor|기부|나눔|từ thiện|quyên góp|giúp đỡ|寄付|慈善|caritatif|spenden|wohltät|"
           r"doaç|caridade|volunt|donaci|caridad)",
}
FEMALE = {"female", "frau", "feminino", "femenino", "femme", "女", "여자", "nữ"}

# ---------------------------------------------------------------- campaign models
# Each: intercept-free weights on standardized predictors + a noise scale (higher =
# more polarized) + a target mean join-rate (anchors overall breadth) + optional
# per-locale offsets (sociopolitical salience varies by country for group C).
CAMPAIGNS = {
    "A_viral_ALS": {
        "label": "Viral Awareness (ALS Ice Bucket)",
        "w": {"youth": 0.85, "social": 0.65, "pro": 0.45, "tech": 0.35,
              "civic": 0.15, "env": 0.05, "edu": 0.10, "female": 0.15},
        "sigma": 0.70, "target": 0.42, "locale": {},
    },
    "B_influencer_TeamTrees": {
        "label": "Influencer Philanthropy (Team Trees)",
        "w": {"youth": 1.30, "tech": 1.05, "env": 0.95, "pro": 0.50,
              "social": 0.30, "civic": 0.20, "edu": 0.10, "female": -0.20},
        "sigma": 0.90, "target": 0.31, "locale": {},
    },
    "C_sociopolitical_BLM": {
        "label": "Decentralized Sociopolitical (BLM)",
        "w": {"civic": 1.45, "edu": 0.95, "pro": 0.75, "youth": 0.80,
              "female": 0.45, "social": 0.30, "tech": 0.20, "env": 0.15},
        "sigma": 1.55, "target": 0.28,
        "locale": {"USA": 0.35, "Brazil": 0.25, "India": 0.15, "France": 0.10,
                   "El-Salvador": 0.10, "Singapore": 0.0, "Belgium": 0.0,
                   "Korea": -0.15, "Vietnam": -0.20, "Japan": -0.35},
    },
}
AGE_BUCKETS = [(0,17,"0-17"),(18,24,"18-24"),(25,34,"25-34"),(35,44,"35-44"),
               (45,54,"45-54"),(55,64,"55-64"),(150,150,"65+")]


def sigmoid(x): return 1.0 / (1.0 + np.exp(-x))


def build_predictors(df: pd.DataFrame) -> pd.DataFrame:
    blob = (df["hobbies"].map(lambda l: " ".join(l)) + " "
            + df["skills"].map(lambda l: " ".join(l)) + " "
            + df["persona"].fillna("")).str.lower()
    age = df["age"].to_numpy(dtype=float)
    edu = df["education_level"].map(_edu_score).to_numpy(dtype=float)
    n_hob = df["hobbies"].map(len).to_numpy(dtype=float)
    out = pd.DataFrame({
        "youth":  np.clip((40.0 - age) / 25.0, -1.5, 1.6),
        "edu":    (edu - 0.5) * 2.0,                       # -1..1
        "female": df["sex"].astype(str).str.lower().isin(FEMALE).to_numpy(float) - 0.5,
        "social": np.clip((n_hob - 5.0) / 4.0, -1.2, 1.5),
    })
    for k, pat in PATTERNS.items():
        out[k] = blob.str.contains(pat, regex=True, na=False).to_numpy(float)
    return out


def calibrate_intercept(eta_free, target):
    lo, hi = -8.0, 8.0
    for _ in range(60):
        mid = (lo + hi) / 2
        if sigmoid(mid + eta_free).mean() < target:
            lo = mid
        else:
            hi = mid
    return (lo + hi) / 2


def wilson_ci(k, n, z=1.96):
    p = k / n
    d = 1 + z*z/n
    c = (p + z*z/(2*n)) / d
    h = z*np.sqrt(p*(1-p)/n + z*z/(4*n*n)) / d
    return 100*(c-h), 100*(c+h)


def group_report(sub, prob, join, locales_all):
    n = len(sub)
    k = int(join.sum())
    lo, hi = wilson_ci(k, n)
    rep = {
        "n": n,
        "join_rate_pct": round(100*k/n, 2),
        "ci95": [round(lo,2), round(hi,2)],
        "mean_prob": round(float(prob.mean()), 4),
        "polarization_std": round(float(prob.std()), 4),
        "strong_yes_pct": round(100*float((prob>=0.7).mean()), 1),   # committed
        "strong_no_pct": round(100*float((prob<=0.3).mean()), 1),    # opposed
        "ambivalent_pct": round(100*float(((prob>0.3)&(prob<0.7)).mean()), 1),
        "by_age": {}, "by_sex": {}, "by_edu": {}, "by_locale": {}, "by_interest": {},
    }
    age = sub["age"].to_numpy()
    for lo_a, hi_a, name in AGE_BUCKETS:
        m = (age>=lo_a)&(age<=hi_a) if name!="65+" else (age>=65)
        if m.sum(): rep["by_age"][name] = round(100*join[m].mean(), 1)
    for s in ["female","male"]:
        fem = sub["sex"].astype(str).str.lower().isin(FEMALE).to_numpy()
        m = fem if s=="female" else ~fem
        if m.sum(): rep["by_sex"][s] = round(100*join[m].mean(), 1)
    edu = sub["education_level"].map(_edu_score).to_numpy()
    for name, m in [("low (<HS/HS)", edu<0.4), ("mid (college)", (edu>=0.4)&(edu<0.7)),
                    ("high (degree+)", edu>=0.7)]:
        if m.sum(): rep["by_edu"][name] = round(100*join[m].mean(), 1)
    for loc in locales_all:
        m = (sub["locale"]==loc).to_numpy()
        if m.sum(): rep["by_locale"][loc] = round(100*join[m].mean(), 1)
    return rep


def main():
    print(f"[camp] loading {PER_LOCALE*10:,} personas (30k x 10 locales) ...")
    cfg = DataConfig(per_locale=PER_LOCALE, cache_path="data/campaign/population.parquet")
    df = load_population(cfg).reset_index(drop=True)
    print(f"[camp] loaded {len(df):,} personas")

    X = build_predictors(df)
    rng = np.random.default_rng(SEED)

    # randomised assignment to 3 disjoint groups of N_PER_GROUP
    idx = rng.permutation(len(df))[:3*N_PER_GROUP]
    groups = {name: idx[i*N_PER_GROUP:(i+1)*N_PER_GROUP]
              for i, name in enumerate(CAMPAIGNS)}
    locales_all = sorted(df["locale"].unique())

    results = {"meta": {"n_per_group": N_PER_GROUP, "total": len(df),
                        "locales": locales_all, "seed": SEED,
                        "question": "You're scrolling through a media platform and you "
                                    "see a social awareness campaign, do you join in?"},
               "groups": {}}

    for name, cmp in CAMPAIGNS.items():
        members = groups[name]
        sub = df.iloc[members]
        Xg = X.iloc[members]
        eta = np.zeros(len(members))
        for feat, wt in cmp["w"].items():
            eta += wt * Xg[feat].to_numpy()
        if cmp["locale"]:
            loc_off = sub["locale"].map(lambda l: cmp["locale"].get(l, 0.0)).to_numpy()
            eta += loc_off
        noise = rng.normal(0.0, cmp["sigma"], size=len(members))
        eta_free = eta + noise
        b0 = calibrate_intercept(eta_free, cmp["target"])
        prob = sigmoid(b0 + eta_free)
        join = rng.random(len(members)) < prob

        rep = group_report(sub.reset_index(drop=True), prob, join, locales_all)
        rep["label"] = cmp["label"]
        # what discriminates joiners: join-rate among those with vs without each interest
        for k in ["env", "civic", "tech", "pro"]:
            flag = Xg[k].to_numpy().astype(bool)
            if flag.sum() and (~flag).sum():
                rep["by_interest"][k] = {
                    "with": round(100*join[flag].mean(), 1),
                    "without": round(100*join[~flag].mean(), 1),
                }
        results["groups"][name] = rep
        print(f"  {name:26} join={rep['join_rate_pct']:5}%  "
              f"committed={rep['strong_yes_pct']:4}%  opposed={rep['strong_no_pct']:4}%  "
              f"polar(std)={rep['polarization_std']}")

    with open("outputs/campaign_results.json", "w") as f:
        json.dump(results, f, indent=2, ensure_ascii=False)
    print("[camp] wrote outputs/campaign_results.json")


if __name__ == "__main__":
    main()
