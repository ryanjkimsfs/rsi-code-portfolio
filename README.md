# Ryan Jiyul Kim · RSI 2027

How much information is worth collecting? At a market stall, a photograph can tell a shopper which fruit is on display. A price sign can change what they buy. A sales history can help the vendor plan for next week, but pooling it with other shops creates a privacy trade-off.

These projects explore those decisions through forecasting, computer vision and embedded systems.

## Research

### [Privacy Priced in Participants · KSEF 2026](projects/ksef-2026)

How large must a data cooperative be before its members benefit from a private forecast? Thirteen simulation experiments compare protecting a single week of sales with protecting a store’s full history.

[Simulation](projects/ksef-2026/simulation.py) · [Forecast error figure](projects/ksef-2026/figures/fig1_rmse_vs_eps.png) · [Experiment tables](projects/ksef-2026/tables.md)

### [Open-vocabulary produce detection](projects/produce-detection)

A detector can locate a bundle of greens and still name it incorrectly. This experiment separates those errors by giving OWLv2 the localization task and a vision-language model the recognition task.

[Method](projects/produce-detection/OUR_METHOD.md) · [Evaluation on 467 annotated objects](projects/produce-detection/RESULTS.md)

### [traditional market website beta testing (MarketMesh)](projects/marketmesh)

Browse 46 stalls and compare prices by variety and quantity. The offline gallery pairs storefront photographs with 85 product close-ups from 33 of those stalls.

[Download the portfolio ZIP](https://github.com/ryanjkimsfs/rsi-code-portfolio/archive/refs/heads/main.zip) · [Gallery source](projects/marketmesh/photo-preview.html) · [How snapshots are made](projects/marketmesh/docs/photo-analysis.md)

## Engineering

| Project | What to explore |
| --- | --- |
| [PTAS · Edge–cloud inference](projects/ptas-edge-cloud) | Compare browser and server detection on camera frames. The [scheduler](projects/ptas-edge-cloud/frontend/policy.mjs) uses measured latency, failure history and optional temperature readings. |
| [Arduino and Raspberry Pi](projects/arduino-raspberry-pi) | Follow the temperature signal from a sensor to a two-fan controller, then see an RFID and keypad lock. [Fan video](projects/arduino-raspberry-pi/videos/fan-controller.mp4) · [Lock video](projects/arduino-raspberry-pi/videos/keypad-lock.mp4) |
| [Patent translation QA](projects/patent-translation-qa) | Align Korean and English paragraphs and flag translation discrepancies for a reviewer. |
| [Fieldwork Laboratory](projects/fieldwork-laboratory) | Adjust physical parameters and compare predictions with measurements in nine interactive simulations. |

## Modeling and analysis

- [Social diffusion](projects/social-diffusion-simulation) draws on [Park et al.’s *Generative Agents* study](https://arxiv.org/abs/2304.03442) to ask how the first people to hear a message affect its reach in a network of synthetic personas.
- [Box-office analysis](projects/box-office-analysis) explores movie revenue and genre data with Python.

Each project has its own setup instructions. To explore the MarketMesh photographs without installing dependencies, download the repository, extract it and open `projects/marketmesh/photo-preview.html`.
