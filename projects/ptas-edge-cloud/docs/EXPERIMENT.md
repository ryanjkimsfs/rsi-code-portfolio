# Comparing inference routes

## Research question

At a fixed input rate, can switching between local and remote detection reduce missed deadlines as device temperature or network latency changes?

## Design

Use the same device, camera position, lighting, frame rate, model weights and scene sequence for each run. Begin with a stable connection and repeat under a constrained connection. Rotate the order of edge-only, server-only and automatic runs to separate scheduling effects from heating over time. Record the starting temperature, browser, hardware, power mode and network conditions.

For each condition, discard warmup frames and collect the same number of measured frames. Repeat runs after returning to a comparable starting temperature. Treat a full run as the experimental unit because neighboring frames share the same thermal and network history.

## Analysis

- Compare per-run deadline success, mean latency, p95 latency, upload rate and fallback frequency. Report dispersion across repeated runs.
- Inspect the attempt sequence around route changes. Separate an alternative-route probe from a change in the preferred route.
- If a reliable CPU sensor is available, plot temperature against time and route. Use hardware throttle flags for throttle duty. A high temperature by itself does not establish throttling.
- For an accuracy comparison, replay an annotated image sequence and evaluate both detectors with the same label mapping and IoU criteria. Camera timing alone cannot establish detection accuracy.
