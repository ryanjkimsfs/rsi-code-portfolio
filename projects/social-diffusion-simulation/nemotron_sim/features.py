"""Turn persona attributes into the numeric quantities the model needs:

* trait vectors + categorical codes used by the homophily similarity kernel,
* a per-agent *susceptibility* (baseline propensity to engage / re-share),
* a per-agent *topic affinity* for a given message.

All of this is derived purely from Nemotron-Persona fields so the behaviour of
the simulation is grounded in the dataset rather than invented per agent.
"""
from __future__ import annotations

import hashlib
from dataclasses import dataclass

import numpy as np
import pandas as pd

from .config import MessageConfig, NetworkConfig

# Ordinal encoding of education (higher => more years). Used only as a mild
# susceptibility signal, so approximate cross-locale mapping is fine. Keyed by
# substrings that appear across the Nemotron locales (EN/KO/VI/FR/JA/PT/ES).
# Unknown levels map to the median (0.5) and do NOT distort homophily, which
# uses categorical education equality instead of this score.
_EDU_KEYWORDS = [
    # (score, [substrings, lowercased])
    (0.05, ["no formal", "no education", "không học", "없음", "無就学", "sin estudios"]),
    (0.15, ["primary", "elementary", "초등", "tiểu học", "primaire", "小学", "primária", "primaria"]),
    (0.30, ["middle", "junior", "중학", "thcs", "trung học cơ sở", "collège", "中学", "secundária"]),
    (0.45, ["high school", "high_school", "secondary", "고등", "thpt", "trung học phổ thông",
            "lycée", "高校", "高等学校", "ensino médio", "bachillerato", "9th_12th"]),
    (0.58, ["some college", "some_college", "vocational", "전문대", "trung cấp", "cao đẳng",
            "associate", "associates", "cfa", "brevet", "専門", "técnico"]),
    (0.78, ["bachelor", "bachelors", "대학교", "4년제", "đại học", "licence", "大学",
            "graduação", "licenciatura", "university", "college graduate"]),
    (0.92, ["master", "masters", "대학원", "석사", "thạc sĩ", "master's", "修士", "mestrado",
            "maestría", "graduate", "post-graduate", "postgraduate"]),
    (1.00, ["doctor", "phd", "박사", "tiến sĩ", "doctorat", "博士", "doutorado", "doctorado"]),
]


def _edu_score(level: str) -> float:
    key = str(level).strip().lower()
    for score, subs in _EDU_KEYWORDS:
        if any(s in key for s in subs):
            return score
    return 0.5


def _hash_bin(token: str, n_bins: int) -> int:
    h = hashlib.md5(token.encode("utf-8")).hexdigest()
    return int(h, 16) % n_bins


def _interest_matrix(tokens_col: pd.Series, n_bins: int) -> np.ndarray:
    """Row-normalised hashed bag-of-interests, one row per agent."""
    n = len(tokens_col)
    mat = np.zeros((n, n_bins), dtype=np.float32)
    for i, tokens in enumerate(tokens_col):
        for t in tokens:
            mat[i, _hash_bin(t, n_bins)] += 1.0
    norms = np.linalg.norm(mat, axis=1, keepdims=True)
    norms[norms == 0] = 1.0
    return mat / norms


@dataclass
class AgentFeatures:
    """Vectorised agent features for the whole population (index == agent_id)."""

    age: np.ndarray            # int years
    age_norm: np.ndarray       # age / 100
    edu: np.ndarray            # 0..1 (ordinal, for susceptibility)
    edu_code: np.ndarray       # int per raw education string (for homophily)
    locale_code: np.ndarray    # int per locale
    region_code: np.ndarray    # int per (locale, region)
    occ_code: np.ndarray       # int per occupation
    interests: np.ndarray      # (N, interest_bins) row-normalised
    n_interests: np.ndarray    # raw interest count
    susceptibility: np.ndarray # 0..1 baseline engagement propensity


def build_features(df: pd.DataFrame, net: NetworkConfig, rng: np.random.Generator) -> AgentFeatures:
    age = df["age"].to_numpy(dtype=np.int64)
    age_norm = age / 100.0
    edu = df["education_level"].map(_edu_score).to_numpy(dtype=np.float32)
    # Categorical education per (locale, raw label): two agents share an
    # education "class" only if the actual label matches — language-agnostic.
    edu_code = pd.factorize(
        df["locale"].astype(str) + "|" + df["education_level"].astype(str)
    )[0]

    locale_code = pd.factorize(df["locale"])[0]
    region_code = pd.factorize(df["locale"].astype(str) + "|" + df["region"].astype(str))[0]
    occ_code = pd.factorize(df["occupation"].astype(str))[0]

    interests = _interest_matrix(df["hobbies"], net.interest_bins)
    n_interests = df["hobbies"].map(len).to_numpy(dtype=np.float32)

    # Susceptibility: baseline propensity to engage with & re-share content.
    # Grounded in dataset signals + a little idiosyncratic noise:
    #   - younger people are, on average, more active social-media sharers,
    #   - people with more listed interests engage with more content,
    #   - very slight positive tilt from education (information seeking).
    age_factor = np.clip(1.15 - age / 90.0, 0.12, 1.0)          # ~1 young -> ~0.1 old
    interest_factor = np.clip(n_interests / 8.0, 0.2, 1.0)
    edu_factor = 0.6 + 0.4 * edu
    noise = rng.normal(1.0, 0.18, size=len(df)).clip(0.4, 1.6)
    suscept = age_factor * interest_factor * edu_factor * noise
    suscept = np.clip(suscept / np.percentile(suscept, 95), 0.02, 1.0).astype(np.float32)

    return AgentFeatures(
        age=age,
        age_norm=age_norm.astype(np.float32),
        edu=edu,
        edu_code=edu_code,
        locale_code=locale_code,
        region_code=region_code,
        occ_code=occ_code,
        interests=interests,
        n_interests=n_interests,
        susceptibility=suscept,
    )


def message_affinity(feats: AgentFeatures, msg: MessageConfig, net: NetworkConfig) -> np.ndarray:
    """How much each agent is intrinsically drawn to this specific message (0..1).

    Combines topical overlap (agent interests vs message tags) with demographic
    resonance (age vs the message's target age).
    """
    # Build the message's interest vector in the same hashed space.
    mvec = np.zeros(net.interest_bins, dtype=np.float32)
    for tag in msg.interest_tags:
        mvec[_hash_bin(tag.strip().lower(), net.interest_bins)] += 1.0
    if np.linalg.norm(mvec) > 0:
        mvec /= np.linalg.norm(mvec)

    topical = feats.interests @ mvec                      # cosine (rows already unit norm)
    topical = np.clip(topical, 0.0, 1.0)

    age_resonance = np.exp(-0.5 * ((feats.age - msg.age_center) / msg.age_spread) ** 2)

    affinity = (0.6 * topical + 0.4 * age_resonance) * msg.intrinsic_appeal
    return np.clip(affinity, 0.0, 1.0).astype(np.float32)
