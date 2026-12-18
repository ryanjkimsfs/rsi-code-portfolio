/**
 * PTAS Experiment Metrics Schema
 * Baseline: on-device <-> server scheduling for object detection.
 *
 * Reported metrics (align with experiment report):
 * - mAP@[.50:.95]  (eval; requires ground truth)
 * - AP50           (eval; requires ground truth)
 * - Avg Latency (ms)
 * - P95 Latency (ms)
 * - Energy / inf (J)
 * - Tmax (°C)
 * - Throttle Duty (%)
 * - Deadline Success (%)
 * - Bandwidth (MB/s)
 */

export const METRIC_KEYS = [
  'mAP_50_95',
  'AP50',
  'avg_latency_ms',
  'p95_latency_ms',
  'energy_per_inf_j',
  'tmax_c',
  'throttle_duty_pct',
  'deadline_success_pct',
  'bandwidth_mb_s',
];

/**
 * @returns {Object} Empty summary with all metric keys (null where not measured)
 */
export function emptySummary() {
  return {
    mAP_50_95: null,
    AP50: null,
    avg_latency_ms: null,
    p95_latency_ms: null,
    energy_per_inf_j: null,
    tmax_c: null,
    throttle_duty_pct: null,
    deadline_success_pct: null,
    bandwidth_mb_s: null,
  };
}

/**
 * Build experiment result JSON for export.
 * @param {Object} opts
 * @param {string} opts.runName
 * @param {string} opts.timestamp
 * @param {Object} opts.env - environment snapshot
 * @param {Object} opts.summary - aggregate metrics (use emptySummary() + fill measured)
 * @param {Array} opts.samples - per-inference samples
 */
export function toExperimentJson({ runName, timestamp, env, summary, samples }) {
  return {
    experiment: 'PTAS on-device ↔ server object detection',
    baseline: 'latency feedback with optional thermal hysteresis',
    run_name: runName,
    timestamp,
    env: env || null,
    metrics_summary: { ...emptySummary(), ...summary },
    samples: samples || [],
  };
}
