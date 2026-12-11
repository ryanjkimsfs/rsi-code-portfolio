# Nemotron Social-Diffusion Simulation

An agent-based simulation of how information spreads through social media when a
**selected few** individuals are seeded with it. The population is drawn from
**NVIDIA's [Nemotron-Personas](https://huggingface.co/collections/nvidia/nemotron-personas)
datasets** — synthetic people aligned to real demographic distributions — across
**all 10 published locales**:

> USA · Brazil · France · Japan · Korea · Singapore · Vietnam · El-Salvador · Belgium · India

Each persona carries real attributes (age, sex, education, occupation, location,
hobbies/interests, personality text). Those attributes drive **who is connected
to whom** and **who re-shares what**, so the dynamics are grounded in the data
rather than invented.

---

## Pipeline

```
Nemotron-Personas (HF, all locales)
        │  stream + sample + normalise schemas
        ▼
   Agent population  ──►  Features (susceptibility, interest vectors, trait codes)
        │                        │
        │                        ▼
        │           Message affinity (topic + demographic resonance)
        ▼
Homophily + scale-free network   ──►  Seed the "selected few"  ──►  Diffusion
 (preferential attachment              (influencers / hubs /        (Independent
  modulated by similarity)              targeted / random)           Cascade · LT · SIR)
        │
        ▼
 Metrics + plots + per-agent trace
```

### 1. Population (`nemotron_sim/data.py`)
Streams `--per-locale` personas from each locale and projects the differing
per-country schemas (e.g. `state` vs `prefecture` vs `province`) onto one common
schema. Cached to `data/population.parquet`.

### 2. Features (`nemotron_sim/features.py`)
Derives from persona fields:
- **Susceptibility** — baseline propensity to engage/re-share (younger + more
  interests + information-seeking → higher).
- **Interest vectors** — hashed bag of `hobbies_and_interests_list`.
- **Trait codes** — locale, region, education (ordinal), occupation, age.

### 3. Network (`nemotron_sim/network.py`)
Barabási–Albert-style **preferential attachment modulated by attribute
similarity** → heavy-tailed degree distribution (a few influencers) **and**
homophily/community structure. Edge weight = tie strength = pairwise similarity.

### 4. Message (`--tags`, `--age-center`, `--age-spread`)
The content has a topic (interest tags) and a target demographic. Each agent's
**affinity** blends topical overlap with age resonance.

### 5. Seeding (`nemotron_sim/seeding.py`)
Choose the selected few: `influencers` (reach × propensity × affinity), `hubs`
(top degree), `central`, `targeted` (by age/locale), or `random`.

### 6. Diffusion (`nemotron_sim/diffusion.py`)
Shared transmission kernel:

```
p(u → v) = base · tie_strength(u,v) · susceptibility(v) · (0.3 + 0.7·affinity(v))
```

- **independent_cascade** — each newly-active node gets one chance to convert each neighbour.
- **linear_threshold** — a node adopts once weighted active-neighbour influence crosses its threshold.
- **sir** — active nodes keep transmitting until they recover (`--recovery`).

---

## Install & run

```bash
pip install -r requirements.txt

# Full run: all 10 locales, 400 personas each (~4k agents)
python run.py --per-locale 400 --seeds 10 --strategy influencers \
              --model independent_cascade --tags technology,gaming,music --age-center 24

# A tech/gaming post seeded only in Korea & Japan youth
python run.py --locales Korea,Japan --strategy targeted --target-age 18-28 \
              --tags gaming,anime,technology --age-center 22

# Compare dynamics
python run.py --model linear_threshold
python run.py --model sir --recovery 0.15
```

### Key flags
| flag | meaning | default |
|---|---|---|
| `--locales` | `all` or comma list | `all` |
| `--per-locale` | personas sampled per locale | `400` |
| `--seeds` | size of the selected few | `10` |
| `--strategy` | influencers·hubs·central·targeted·random | `influencers` |
| `--model` | independent_cascade·linear_threshold·sir | `independent_cascade` |
| `--base-p` | base transmissibility | `0.14` |
| `--homophily` | 0 = pure hubs, 1 = pure similarity | `0.75` |
| `--tags` | message interest tags | `technology,music,sports,food` |
| `--age-center` / `--age-spread` | message's target demographic | `28` / `18` |
| `--seed` | master RNG seed (reproducible) | `42` |

## Outputs (`outputs/`)
- `metrics.json` — penetration, amplification-per-seed, time-to-X%, breakdowns by locale/age/education
- `agent_trace.csv` — per-agent seed/adopted/adoption-round
- `adoption_curve.png`, `demographics.png`, `age_curve.png`, `network.png`
- `config.json` — exact config used

## Notes
- Nemotron-Personas is licensed **CC-BY-4.0**; personas are synthetic.
- Default sampling takes the head of each (shuffled) stream; use
  `--shuffle-buffer 20000` for stronger randomisation, or raise `--per-locale`
  to scale up (network build is near-linear).
