"""Nemotron social-diffusion simulation.

An agent-based information-spread model whose population is drawn from NVIDIA's
Nemotron-Personas datasets (all locales). A homophily + scale-free social graph
is built over the personas, a small seed set is "given" a piece of information,
and its spread is simulated with attribute-driven diffusion dynamics
(Independent Cascade / Linear Threshold / SIR).
"""

__version__ = "0.1.0"
