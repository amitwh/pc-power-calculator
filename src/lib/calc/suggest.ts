import type { BuildConfig } from '@/types/build';
import type { Component, ComponentCategory } from '@/types/component';
import type { WorkloadId } from '@/types/workload';
import { lookupBenchmark } from '@/lib/data/benchmarks';

/** Where a component's performance score came from. */
export type PerfBasis = 'benchmark' | 'estimate';

export interface Suggestion {
  component_id: string;
  category: ComponentCategory;
  current: { tdp_w: number; perf_score: number };
  alternative: Component;
  alt: { tdp_w: number; perf_score: number };
  impact: { kwh_saved_per_year: number; cost_saved_per_year: number; perf_retention_pct: number };
  /** Whether `perf_score` is a measured benchmark value or the release-year estimate. */
  perf_basis: PerfBasis;
}

const PERF_FLOOR = 0.90;
const PERF_BY_RELEASE_YEAR: Record<string, number> = {};
// Rough perf baseline per releaseYear. Used only when the workload has no
// measured benchmark row for the component.
for (let y = 2018; y <= 2026; y++) PERF_BY_RELEASE_YEAR[String(y)] = 100 + (y - 2018) * 25;

function estimatePerfScore(c: Component): number {
  return PERF_BY_RELEASE_YEAR[String(c.releaseYear)] ?? 50;
}

/**
 * Metrics whose lower value is the better result (render and compile times are
 * measured in seconds). Everything else (fps, hashrate, scores) is higher-is-
 * better.
 */
function isLowerBetterMetric(metric: string): boolean {
  return /second|time|latency|\bms\b/i.test(metric);
}

/**
 * Performance score for a component under one workload.
 *
 * A measured benchmark always wins over the release-year estimate. Scores are
 * normalised to "higher is better": for time-based metrics the reciprocal is
 * used so the same ≥90% retention comparison works for both directions
 * (a candidate taking 10% longer yields a 90% retention ratio).
 *
 * When several benchmark rows exist for the same component/workload, the best
 * directional score is used — rows are assumed to share a metric within a
 * workload.
 */
export function perfFor(
  c: Component,
  workloadId: WorkloadId,
): { score: number; basis: PerfBasis } {
  const entries = lookupBenchmark(c.id, workloadId);
  let best = -Infinity;
  for (const entry of entries) {
    if (!Number.isFinite(entry.value) || entry.value <= 0) continue;
    const directional = isLowerBetterMetric(entry.metric) ? 1 / entry.value : entry.value;
    if (directional > best) best = directional;
  }
  if (best > -Infinity) return { score: best, basis: 'benchmark' };
  return { score: estimatePerfScore(c), basis: 'estimate' };
}

/**
 * Pick a TDP override (if any) for the slot the component currently occupies.
 * Overrides are stored per-id (for peripherals) or per-slot (for single
 * instances like cpu/gpu). Returns null when there is no override.
 */
function overrideFor(
  build: BuildConfig,
  slotKey: string,
  componentId: string,
): number | null {
  const overrides = build.tdpOverrides ?? {};
  const byId = overrides[componentId];
  if (typeof byId === 'number' && Number.isFinite(byId)) return byId;
  const bySlot = overrides[slotKey];
  if (typeof bySlot === 'number' && Number.isFinite(bySlot)) return bySlot;
  return null;
}

export function suggestAlternatives(
  build: BuildConfig,
  components: Component[],
  workloadId: WorkloadId,
  hoursPerDay = 8,
  daysPerYear = 365,
  ratePerKwh = 7.5,
): Suggestion[] {
  const out: Suggestion[] = [];
  for (const [slot, id] of Object.entries(build.components)) {
    if (!id || Array.isArray(id)) continue;
    const current = components.find((c) => c.id === id);
    if (!current || current.tdp_w == null) continue;
    // Respect any per-slot or per-component TDP override the user has set;
    // the suggestion engine evaluates lower-power swaps against the actual
    // configured power draw, not the spec sheet.
    const currentTdp = overrideFor(build, slot, current.id) ?? current.tdp_w;
    const currentPerf = perfFor(current, workloadId);
    const candidates = components
      .filter((c) => c.category === current.category && c.id !== current.id && c.tdp_w != null && c.tdp_w < currentTdp)
      .map((c) => ({ c, perf: perfFor(c, workloadId) }))
      // Compare like with like: a measured benchmark is never compared against
      // a release-year estimate, and vice versa.
      .filter((x) => x.perf.basis === currentPerf.basis)
      .filter((x) => x.perf.score >= currentPerf.score * PERF_FLOOR)
      .sort((a, b) => a.c.tdp_w! - b.c.tdp_w!)
      .slice(0, 3);
    for (const { c, perf } of candidates) {
      const deltaW = currentTdp - c.tdp_w!;
      const kwhSavedPerYear = (deltaW * hoursPerDay * daysPerYear) / 1000;
      const costSavedPerYear = kwhSavedPerYear * ratePerKwh;
      out.push({
        component_id: current.id,
        category: current.category,
        current: { tdp_w: currentTdp, perf_score: currentPerf.score },
        alternative: c,
        alt: { tdp_w: c.tdp_w!, perf_score: perf.score },
        impact: {
          kwh_saved_per_year: kwhSavedPerYear,
          cost_saved_per_year: costSavedPerYear,
          perf_retention_pct: (perf.score / currentPerf.score) * 100,
        },
        perf_basis: currentPerf.basis,
      });
    }
  }
  return out;
}
