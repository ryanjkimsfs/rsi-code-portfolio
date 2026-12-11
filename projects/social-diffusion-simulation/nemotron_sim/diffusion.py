"""Attribute-driven diffusion dynamics on the persona graph.

Three interchangeable models share the same transmission kernel so results are
comparable:

    p(u -> v) = base * tie_strength(u,v) * susceptibility(v) * (0.3 + 0.7*affinity(v))

i.e. spread depends on *who* is connected to *whom* (homophily edge weight),
*who* the recipient is (susceptibility from age/interests/education) and *what*
the message is (topic + demographic affinity).

States: 0 = susceptible, 1 = active/infected (this round it can transmit),
2 = recovered/settled (adopted but no longer transmitting).
"""
from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np

from .config import DiffusionConfig
from .features import AgentFeatures

SUSCEPTIBLE, ACTIVE, RECOVERED = 0, 1, 2


@dataclass
class DiffusionResult:
    final_state: np.ndarray                 # per-agent terminal state
    adopted: np.ndarray                     # bool, ever adopted
    adopted_round: np.ndarray               # round of adoption (-1 if never)
    new_per_round: list[int] = field(default_factory=list)
    cumulative: list[int] = field(default_factory=list)
    active_per_round: list[int] = field(default_factory=list)
    seeds: np.ndarray = None
    model: str = ""

    @property
    def total_adopted(self) -> int:
        return int(self.adopted.sum())

    @property
    def rounds(self) -> int:
        return len(self.new_per_round)


def _recipient_prob(v_ids, base, tie, feats: AgentFeatures, affinity) -> np.ndarray:
    """Per-contact transmission probability.

    Modulating factors are centred near 1.0 (rather than always <1) so that
    ``base`` is a meaningful reference per-edge rate and the cascade is not
    silently driven subcritical. Heterogeneity across agents/edges is preserved:
    strong ties, susceptible recipients and on-topic content raise the odds,
    weak ties / disengaged users / off-topic content lower them.
    """
    tie_f = 0.6 + 0.8 * tie                              # 0.6 .. 1.4
    sus_f = 0.5 + 0.9 * feats.susceptibility[v_ids]      # 0.5 .. 1.4
    aff_f = 0.55 + 0.9 * affinity[v_ids]                 # 0.55 .. 1.45
    return np.clip(base * tie_f * sus_f * aff_f, 0.0, 1.0)


def run_diffusion(
    adjacency,
    weights,
    feats: AgentFeatures,
    affinity: np.ndarray,
    seeds: np.ndarray,
    cfg: DiffusionConfig,
    rng: np.random.Generator,
) -> DiffusionResult:
    n = len(adjacency)
    state = np.zeros(n, dtype=np.int8)
    adopted_round = np.full(n, -1, dtype=np.int64)

    state[seeds] = ACTIVE
    adopted_round[seeds] = 0
    frontier = list(map(int, seeds))

    new_per_round = [len(frontier)]
    cumulative = [len(frontier)]
    active_per_round = [len(frontier)]

    model = cfg.model
    base = cfg.base_transmissibility

    # Linear-threshold: precompute per-node thresholds and accumulate influence.
    if model == "linear_threshold":
        threshold = np.clip(
            (1.0 - feats.susceptibility) * cfg.lt_threshold_scale, 0.02, 0.99
        ).astype(np.float32)
        # Normalise incoming weights so total influence <= 1 per node.
        in_w_total = np.array(
            [max(weights[u].sum(), 1e-9) for u in range(n)], dtype=np.float32
        )
        accumulated = np.zeros(n, dtype=np.float32)

    for rnd in range(1, cfg.max_rounds + 1):
        newly = []

        if model == "linear_threshold":
            # Every active/recovered neighbour contributes its edge weight.
            active_mask = state != SUSCEPTIBLE
            for u in frontier:
                nbrs = adjacency[u]
                if nbrs.size == 0:
                    continue
                accumulated[nbrs] += weights[u] / in_w_total[nbrs]
            cand = np.where(
                (state == SUSCEPTIBLE) & (accumulated >= threshold)
            )[0]
            # Message affinity acts as a final go/no-go gate.
            for v in cand:
                if rng.random() <= (0.45 + 0.55 * affinity[v]):
                    newly.append(int(v))

        else:  # independent_cascade or sir
            for u in frontier:
                nbrs = adjacency[u]
                if nbrs.size == 0:
                    continue
                sus = state[nbrs] == SUSCEPTIBLE
                if not sus.any():
                    continue
                v_ids = nbrs[sus]
                tie = weights[u][sus]
                p = _recipient_prob(v_ids, base, tie, feats, affinity)
                hits = rng.random(v_ids.shape[0]) < p
                newly.extend(int(x) for x in v_ids[hits])

        newly = list(set(newly))
        # Transition current frontier out of the transmitting state.
        if model == "sir":
            for u in frontier:
                if rng.random() < cfg.recovery_prob:
                    state[u] = RECOVERED
                # else: stays ACTIVE and can transmit again next round
        else:
            state[frontier] = RECOVERED     # IC / LT: one shot to transmit

        for v in newly:
            if state[v] == SUSCEPTIBLE:
                state[v] = ACTIVE
                adopted_round[v] = rnd

        # Next frontier = everyone currently ACTIVE.
        frontier = list(map(int, np.where(state == ACTIVE)[0]))

        new_per_round.append(len(newly))
        cumulative.append(int((adopted_round >= 0).sum()))
        active_per_round.append(len(frontier))

        if not frontier:
            break

    adopted = adopted_round >= 0
    return DiffusionResult(
        final_state=state,
        adopted=adopted,
        adopted_round=adopted_round,
        new_per_round=new_per_round,
        cumulative=cumulative,
        active_per_round=active_per_round,
        seeds=np.asarray(seeds),
        model=model,
    )
