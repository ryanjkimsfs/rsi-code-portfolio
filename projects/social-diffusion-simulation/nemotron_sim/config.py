"""Configuration objects for the simulation.

Everything the simulation needs is captured here so a run is fully reproducible
from a single ``SimConfig``.
"""
from __future__ import annotations

from dataclasses import dataclass, field, asdict
from typing import Optional
import json

# All Nemotron-Personas locales published by NVIDIA on the Hugging Face Hub.
ALL_LOCALES = [
    "USA",
    "Brazil",
    "France",
    "Japan",
    "Korea",
    "Singapore",
    "Vietnam",
    "El-Salvador",
    "Belgium",
    "India",
]


@dataclass
class DataConfig:
    """How to assemble the agent population from the Nemotron-Personas datasets."""

    locales: list[str] = field(default_factory=lambda: list(ALL_LOCALES))
    per_locale: int = 500              # personas sampled per locale (streamed)
    hf_prefix: str = "nvidia/Nemotron-Personas-"
    cache_path: str = "data/population.parquet"
    use_cache: bool = True
    shuffle_buffer: int = 0            # >0 randomises the stream (slower); 0 = head sample


@dataclass
class NetworkConfig:
    """Homophily + scale-free graph construction."""

    m: int = 6                         # edges added per new node (mean degree ~= 2m)
    candidate_pool: int = 40           # candidates considered per new edge (homophily filter)
    homophily: float = 0.75            # 0 => pure preferential attachment, 1 => pure similarity
    # Relative weights of each attribute in the similarity kernel (auto-normalised).
    w_locale: float = 3.0
    w_region: float = 1.5
    w_age: float = 1.5
    w_education: float = 1.0
    w_occupation: float = 1.0
    w_interests: float = 2.0
    age_scale: float = 12.0            # years; smaller => stronger age assortativity
    interest_bins: int = 48            # hashed interest vector dimensionality


@dataclass
class MessageConfig:
    """The piece of information being spread, and who it resonates with."""

    name: str = "generic-post"
    # Interest tags the content is about; matched against persona hobbies/skills.
    interest_tags: list[str] = field(
        default_factory=lambda: ["technology", "music", "sports", "food"]
    )
    age_center: float = 28.0           # demographic the content most appeals to
    age_spread: float = 18.0           # years (std of the appeal Gaussian)
    intrinsic_appeal: float = 1.0      # global multiplier on how "shareable" it is


@dataclass
class DiffusionConfig:
    """Spread dynamics."""

    model: str = "independent_cascade"  # independent_cascade | linear_threshold | sir
    base_transmissibility: float = 0.15  # per-contact reference probability (IC/SIR)
    max_rounds: int = 40
    # SIR only:
    recovery_prob: float = 0.20
    # Linear threshold only: threshold ~ (1 - susceptibility) * lt_threshold_scale
    lt_threshold_scale: float = 1.0


@dataclass
class SeedConfig:
    """The "selected few" who are initially given the information."""

    k: int = 10                        # number of seed individuals
    strategy: str = "influencers"      # influencers | hubs | random | targeted | central
    # For strategy == "targeted": prefer agents matching these attributes.
    target_age_range: tuple[int, int] = (18, 30)
    target_locales: Optional[list[str]] = None


@dataclass
class SimConfig:
    seed: int = 42                     # master RNG seed for full reproducibility
    data: DataConfig = field(default_factory=DataConfig)
    network: NetworkConfig = field(default_factory=NetworkConfig)
    message: MessageConfig = field(default_factory=MessageConfig)
    diffusion: DiffusionConfig = field(default_factory=DiffusionConfig)
    seeding: SeedConfig = field(default_factory=SeedConfig)
    outputs_dir: str = "outputs"

    def to_json(self, path: str) -> None:
        with open(path, "w") as f:
            json.dump(asdict(self), f, indent=2)
