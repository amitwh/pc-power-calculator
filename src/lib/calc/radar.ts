import type { BuildConfig } from '@/types/build';
import type { Component } from '@/types/component';
import { allBenchmarks, benchmarksForComponent } from '@/lib/data/benchmarks';
import { listWorkloads } from '@/lib/data/workloads';
import { hasSelectedParts } from '@/lib/build/hasSelectedParts';
import { computeEnergy, resolveBuildComponents } from './energy';
import { systemPowerW } from './power';
import { coercePsuRating, psuWattageFromSpecs, recommendPsuW } from './psu';

export type RadarAxisKey =
  | 'gaming'
  | 'compute'
  | 'lowPower'
  | 'utility'
  | 'psuHeadroom'
  | 'expandability';

export interface RadarAxisScore {
  key: RadarAxisKey;
  label: string;
  score: number;
  raw: string;
}

interface AxisBasis {
  score: number;
  raw: string;
}

const AXES: ReadonlyArray<{ key: RadarAxisKey; label: string }> = [
  { key: 'gaming', label: 'Gaming' },
  { key: 'compute', label: 'Compute' },
  { key: 'lowPower', label: 'Low power' },
  { key: 'utility', label: 'Utility' },
  { key: 'psuHeadroom', label: 'PSU headroom' },
  { key: 'expandability', label: 'Expandability' },
];

function clamp(value: number, min = 0, max = 100): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

/** Clamp to 0..100 and round to a whole score. */
function clampScore(value: number): number {
  return clamp(Math.round(value));
}

/**
 * Parse a spec value as a finite number, treating missing, blank or
 * non-numeric values as absent (null). `0` is a valid value.
 */
function finiteNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const parsed = parseFloat(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

function scoreGaming(resolved: Component[]): AxisBasis {
  const gpu = resolved.find((c) => c.category === 'gpu');
  if (!gpu) return { score: 0, raw: 'No GPU selected' };

  const entries = benchmarksForComponent(gpu.id).filter((b) => b.metric === 'fps');
  if (entries.length === 0) return { score: 0, raw: 'No published benchmark' };

  const anchor = allBenchmarks()
    .filter((b) => b.metric === 'fps')
    .reduce((max, b) => Math.max(max, b.value), 0);
  const best = entries.reduce((top, entry) => (entry.value > top.value ? entry : top), entries[0]);
  const score = anchor > 0 ? clampScore((best.value / anchor) * 100) : 0;
  const title = best.context?.title;
  return {
    score,
    raw: title ? `${best.value} fps · ${title}` : `${best.value} fps`,
  };
}

function scoreCompute(resolved: Component[]): AxisBasis {
  const cpu = resolved.find((c) => c.category === 'cpu');
  if (!cpu) return { score: 0, raw: 'No CPU selected' };

  const entries = benchmarksForComponent(cpu.id).filter(
    (b) => b.metric === 'render_seconds' || b.metric === 'compile_seconds',
  );
  if (entries.length === 0) return { score: 0, raw: 'No published benchmark' };

  const all = allBenchmarks();
  const perEntryScores: number[] = [];
  const rawParts: string[] = [];
  for (const entry of entries) {
    const anchor = all
      .filter((b) => b.metric === entry.metric)
      .reduce((min, b) => Math.min(min, b.value), Infinity);
    const score =
      Number.isFinite(anchor) && anchor > 0 && entry.value > 0
        ? clamp((anchor / entry.value) * 100)
        : 0;
    perEntryScores.push(score);
    rawParts.push(
      entry.metric === 'render_seconds'
        ? `Render ${entry.value} s`
        : `Compile ${entry.value} s`,
    );
  }

  const average = perEntryScores.reduce((sum, s) => sum + s, 0) / perEntryScores.length;
  return { score: clampScore(average), raw: rawParts.join(' · ') };
}

function scoreLowPower(build: BuildConfig): AxisBasis {
  const dailyKwh = computeEnergy(build, listWorkloads(), 'day').total.kwh;
  const avgW = (dailyKwh * 1000) / 24;
  const score = clampScore(100 - Math.sqrt(Math.max(0, avgW) / 1000) * 100);
  return { score, raw: `${Math.round(avgW)} W average over 24 h` };
}

function scoreUtility(resolved: Component[]): AxisBasis {
  const cpu = resolved.find((c) => c.category === 'cpu');
  const threads = cpu
    ? (finiteNumber(cpu.specs.threads) ?? finiteNumber(cpu.specs.cores))
    : null;
  const cpuScore = clamp(((threads ?? 0) / 32) * 100);

  const ramParts = resolved.filter((c) => c.category === 'ram');
  const ramCapacities = ramParts.map((c) => finiteNumber(c.specs.capacity_gb));
  const hasRamCapacity = ramCapacities.some((v) => v != null);
  const ramGb = ramCapacities.reduce<number>((sum, v) => sum + (v ?? 0), 0);
  const ramScore = clamp((ramGb / 64) * 100);

  const storageParts = resolved.filter((c) => c.category === 'storage');
  const readSpeeds = storageParts
    .map((c) => finiteNumber(c.specs.read_mbps))
    .filter((v): v is number => v != null);
  const maxRead = readSpeeds.length > 0 ? Math.max(...readSpeeds) : null;
  const storageScore = clamp(((maxRead ?? 0) / 7000) * 100);

  const gpuParts = resolved.filter((c) => c.category === 'gpu');
  const vramSizes = gpuParts
    .map((c) => finiteNumber(c.specs.vram_gb))
    .filter((v): v is number => v != null);
  const maxVram = vramSizes.length > 0 ? Math.max(...vramSizes) : null;
  const vramScore = clamp(((maxVram ?? 0) / 24) * 100);

  const score = clampScore((cpuScore + ramScore + storageScore + vramScore) / 4);

  const cpuFact = !cpu ? 'no CPU' : threads != null ? `${threads} threads` : '—';
  const ramFact = ramParts.length === 0 ? 'no RAM' : hasRamCapacity ? `${ramGb} GB RAM` : '—';
  const storageFact =
    storageParts.length === 0 ? 'no storage' : maxRead != null ? `${maxRead} MB/s` : '—';
  const gpuFact = gpuParts.length === 0 ? 'no GPU' : maxVram != null ? `${maxVram} GB VRAM` : '—';

  return { score, raw: [cpuFact, ramFact, storageFact, gpuFact].join(' · ') };
}

function scorePsuHeadroom(resolved: Component[]): AxisBasis {
  const psu = resolved.find((c) => c.category === 'psu');
  const installed = psu ? psuWattageFromSpecs(psu.specs) : null;
  if (!psu || installed == null) return { score: 0, raw: 'No PSU selected' };

  const rating = coercePsuRating(psu.specs.rating ?? psu.specs.efficiency);
  const { componentDrawW } = systemPowerW(
    resolved,
    { cpu: 1, gpu: 1, ram: 1, storage: 1 },
    rating,
    installed,
  );
  const recommended = recommendPsuW(componentDrawW);
  const score = recommended <= 0 ? 100 : clampScore((installed / recommended) * 100);
  return { score, raw: `${installed} W installed vs ${recommended} W recommended` };
}

function scoreExpandability(resolved: Component[]): AxisBasis {
  const mb = resolved.find((c) => c.category === 'motherboard');
  if (!mb) return { score: 0, raw: 'No motherboard selected' };

  const scores: number[] = [];
  const facts: string[] = [];

  const formFactor = typeof mb.specs.form_factor === 'string' ? mb.specs.form_factor.trim() : '';
  const chipset = typeof mb.specs.chipset === 'string' ? mb.specs.chipset.trim() : '';
  if (formFactor) facts.push(formFactor);
  else if (chipset) facts.push(chipset);

  const maxRam = finiteNumber(mb.specs.max_ram_gb);
  if (maxRam != null) {
    scores.push(clamp((maxRam / 128) * 100));
    facts.push(`${maxRam} GB max`);
  }

  const m2Slots = finiteNumber(mb.specs.m2_slots);
  if (m2Slots != null) {
    scores.push(clamp((m2Slots / 3) * 100));
    facts.push(`${m2Slots}× M.2`);
  }

  const sataPorts = finiteNumber(mb.specs.sata_ports);
  if (sataPorts != null) {
    scores.push(clamp((sataPorts / 6) * 100));
    facts.push(`${sataPorts}× SATA`);
  }

  const pcieRaw = mb.specs.pcie_version;
  const pcie = finiteNumber(pcieRaw);
  if (pcie != null) {
    scores.push(clamp((pcie / 5) * 100));
    const label = typeof pcieRaw === 'string' && pcieRaw.trim() ? pcieRaw.trim() : String(pcie);
    facts.push(`PCIe ${label}`);
  }

  if (scores.length === 0) return { score: 0, raw: 'Motherboard specs unavailable' };

  const average = scores.reduce((sum, s) => sum + s, 0) / scores.length;
  return { score: clampScore(average), raw: facts.join(' · ') };
}

/**
 * Score a build on six 0–100 axes from published benchmarks and the selected
 * parts. Always returns the six axes in the same order so charts and tables
 * line up across builds. Higher is better on every axis.
 */
export function buildRadar(build: BuildConfig): RadarAxisScore[] {
  if (!hasSelectedParts(build)) {
    return AXES.map(({ key, label }) => ({ key, label, score: 0, raw: 'No parts selected' }));
  }

  const resolved = resolveBuildComponents(build);
  const basis: Record<RadarAxisKey, AxisBasis> = {
    gaming: scoreGaming(resolved),
    compute: scoreCompute(resolved),
    lowPower: scoreLowPower(build),
    utility: scoreUtility(resolved),
    psuHeadroom: scorePsuHeadroom(resolved),
    expandability: scoreExpandability(resolved),
  };

  return AXES.map(({ key, label }) => ({ key, label, ...basis[key] }));
}
