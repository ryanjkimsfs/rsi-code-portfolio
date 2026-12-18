# Social diffusion with Nemotron personas

**If a campaign can reach only a few people directly, who should hear its message first?** This simulation compares how far a message spreads when the first recipients are highly connected, especially interested in the topic, or chosen at random.

## Research background

This project draws on [*Generative Agents*](https://hci.stanford.edu/publications/paper.php?id=482), a 2023 study by Stanford’s Joon Sung Park and colleagues. The researchers used a language model to help 25 simulated residents remember conversations, reflect on events and plan their days. Two pieces of news each began with one resident. After two simulated days, 13 residents knew about Isabella’s party and eight knew about Sam’s run for mayor ([Section 7.1.2](https://arxiv.org/html/2304.03442v2)).

Both the news and the person who shared it differed in those examples. To study the role of the initial audience, this project holds the message and network fixed while changing who receives the message first. It uses synthetic profiles from [NVIDIA Nemotron-Personas](https://huggingface.co/collections/nvidia/nemotron-personas) and explicit rules for sharing. This makes it possible to track each adoption and repeat the comparison without generating conversations.

### Reference

Park, J. S., O’Brien, J. C., Cai, C. J., Morris, M. R., Liang, P., & Bernstein, M. S. (2023). [Generative Agents: Interactive Simulacra of Human Behavior](https://doi.org/10.1145/3586183.3606763). *Proceedings of the 36th Annual ACM Symposium on User Interface Software and Technology* (UIST ’23). [Open access](https://arxiv.org/abs/2304.03442)

## How the simulation works

| Step | Implementation |
| --- | --- |
| [Population](nemotron_sim/data.py) | Read the first requested records from each locale, standardize fields such as age and region, and cache the profiles as Parquet files. |
| [Profiles](nemotron_sim/features.py) | Estimate each agent’s tendency to share from age, education, number of interests and random variation. Score message affinity using topic overlap and proximity to the target age. |
| [Network](nemotron_sim/network.py) | Give well-connected agents more opportunities to form ties. Favor connections between people with similar locations, ages, education, occupations and interests. |
| [First recipients](nemotron_sim/seeding.py) | Compare five strategies based on connection count, neighbors’ connections, engagement and topic fit, demographic targeting, or random selection. |
| [Diffusion](nemotron_sim/diffusion.py) | Track adoption round by round under one of three models. |
| [Outcomes](nemotron_sim/metrics.py) | Measure adoption by group, the round when adoption peaks, and how many rounds it takes to reach 10%, 25% or 50% of the population. |

The **independent cascade** model gives each new adopter one chance to pass the message to each neighbor. In the **susceptible–infectious–recovered (SIR)** model, adopters can keep sharing until they stop being active. Both models adjust the probability of transmission for each contact using tie strength, the recipient’s tendency to share and message affinity.

The **linear threshold** model accumulates influence from neighbors who have adopted the message. Once that influence reaches the recipient’s threshold, message affinity determines the probability of adoption.

## Run a comparison

From this directory, install the dependencies and run the same message on the same network with two different groups of initial recipients.

```bash
python -m pip install -r requirements.txt

python run.py --locales Korea,Japan --per-locale 400 --seed 42 \
  --seeds 10 --strategy hubs --outputs outputs/hubs
python run.py --locales Korea,Japan --per-locale 400 --seed 42 \
  --seeds 10 --strategy random --outputs outputs/random
```

The first run needs access to Hugging Face. Check the population count in the log because the loader can continue if a locale is unavailable. Each output folder contains the configuration, `metrics.json`, a per-agent adoption history in `agent_trace.csv` and four plots. Compare `penetration_pct` for the share of agents who adopted the message and `peak_round` for when adoption was fastest. The initial recipients count as adopters in round zero.

For repeated trials, [experiments.py](experiments.py) runs six simulations per setting. It holds the network fixed when comparing the five strategies and rebuilds it when varying the preference for similar contacts.

```bash
mkdir -p outputs
python experiments.py
```

Open `outputs/results_summary.csv` and compare the rows labeled `strategy`. The `cross_locale_pct_mean` column measures the average share of adopters who live in locales with no initial recipients.

## Main options for `run.py`

| Option | Meaning | Default |
| --- | --- | --- |
| `--locales` | All ten configured locales or a comma-separated list | `all` |
| `--per-locale` | Profiles to load per locale | `400` |
| `--seeds` | Number of initial recipients | `10` |
| `--strategy` | `influencers`, `hubs`, `central`, `targeted`, `random` | `influencers` |
| `--model` | `independent_cascade`, `linear_threshold`, `sir` | `independent_cascade` |
| `--base-p` | Baseline probability per contact for cascade and SIR | `0.15` |
| `--homophily` | Preference for similar contacts during network construction | `0.75` |
| `--tags` | Message topics | `technology,music,sports,food` |
| `--age-center` / `--age-spread` | Center and spread of the target age distribution | `28` / `18` |
| `--seed` | Random seed | `42` |

## Data and interpretation

The [configuration](nemotron_sim/config.py) includes USA, Brazil, France, Japan, Korea, Singapore, Vietnam, El-Salvador, Belgium and India. NVIDIA publishes the synthetic personas under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The network and sharing behavior are model assumptions. Reported rates describe simulated outcomes.

A separate [campaign experiment](campaign_experiment.py) uses a logistic model to simulate how personas respond to three campaign formats. Its responses are synthetic.
