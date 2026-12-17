/// <reference types="vitest/globals" />
import { describe, expect, test } from 'vitest';
import { suggestAlternatives } from '@/lib/calc/suggest';
import type { BuildConfig } from '@/types/build';
import type { Component } from '@/types/component';

const components: Component[] = [
  { id: 'cpu-amd-ryzen-9-7950x',   category: 'cpu', brand: 'AMD',   model: 'Ryzen 9 7950X',   releaseYear: 2022, tdp_w: 170, specs: {}, source: 'amd.com', addedAt: '2026-09-21' },
  { id: 'cpu-amd-ryzen-7-7800x3d', category: 'cpu', brand: 'AMD',   model: 'Ryzen 7 7800X3D', releaseYear: 2023, tdp_w: 120, specs: {}, source: 'amd.com', addedAt: '2026-09-21' },
  { id: 'cpu-amd-ryzen-5-7600',    category: 'cpu', brand: 'AMD',   model: 'Ryzen 5 7600',    releaseYear: 2023, tdp_w: 65,  specs: {}, source: 'amd.com', addedAt: '2026-09-21' },
];

const build: BuildConfig = {
  id: 'b',
  name: 'B',
  components: { cpu: 'cpu-amd-ryzen-9-7950x' },
  tdpOverrides: {},
  schedule: [{ workload_id: 'office', hours_per_day: 8 }],
  location: { country_iso2: 'IN' },
};

describe('suggestAlternatives', () => {
  test('returns at most top 3 alternatives for the same category', () => {
    const s = suggestAlternatives(build, components, 'office');
    expect(s.length).toBeGreaterThan(0);
    expect(s.length).toBeLessThanOrEqual(3);
  });
  test('excludes the current component', () => {
    const s = suggestAlternatives(build, components, 'office');
    for (const x of s) expect(x.component_id).toBe('cpu-amd-ryzen-9-7950x');
    for (const x of s) expect(x.alternative.id).not.toBe('cpu-amd-ryzen-9-7950x');
  });
  test('alternative has lower TDP than current', () => {
    const s = suggestAlternatives(build, components, 'office');
    for (const x of s) expect(x.alt.tdp_w!).toBeLessThan(x.current.tdp_w!);
  });
  test('falls back to release-year estimate when the workload has no benchmarks', () => {
    const s = suggestAlternatives(build, components, 'office');
    expect(s.length).toBeGreaterThan(0);
    for (const x of s) expect(x.perf_basis).toBe('estimate');
  });
});

// Benchmark-backed fixtures use real ids from benchmarks.json so the lookup
// exercises the shipped data.
const gpuComponents: Component[] = [
  { id: 'gpu-nvidia-rtx-4080-super', category: 'gpu', brand: 'NVIDIA', model: 'RTX 4080 Super', releaseYear: 2024, tdp_w: 320, specs: {}, source: 'nvidia.com', addedAt: '2026-09-21' },
  // 128 fps vs 138 fps = 92.8% retention → accepted.
  { id: 'gpu-amd-rx-7900xt', category: 'gpu', brand: 'AMD', model: 'RX 7900 XT', releaseYear: 2024, tdp_w: 300, specs: {}, source: 'amd.com', addedAt: '2026-09-21' },
  // 118 fps vs 138 fps = 85.5% retention → rejected despite lower TDP.
  { id: 'gpu-nvidia-rtx-4070-ti-super', category: 'gpu', brand: 'NVIDIA', model: 'RTX 4070 Ti Super', releaseYear: 2024, tdp_w: 285, specs: {}, source: 'nvidia.com', addedAt: '2026-09-21' },
  // No benchmark row: must not be compared against a benchmark-backed current.
  { id: 'gpu-nvidia-rtx-5090', category: 'gpu', brand: 'NVIDIA', model: 'RTX 5090', releaseYear: 2025, tdp_w: 250, specs: {}, source: 'nvidia.com', addedAt: '2026-09-21' },
];

const gpuBuild: BuildConfig = {
  ...build,
  components: { gpu: 'gpu-nvidia-rtx-4080-super' },
};

describe('benchmark-aware suggestions', () => {
  test('accepts a benchmark-matched alternative above the 90% floor', () => {
    const s = suggestAlternatives(gpuBuild, gpuComponents, 'gaming_1080p');
    const accepted = s.find((x) => x.alternative.id === 'gpu-amd-rx-7900xt');
    expect(accepted).toBeDefined();
    expect(accepted!.perf_basis).toBe('benchmark');
    expect(accepted!.impact.perf_retention_pct).toBeCloseTo((128 / 138) * 100, 1);
  });

  test('rejects an alternative below 90% benchmark retention even with lower TDP', () => {
    const s = suggestAlternatives(gpuBuild, gpuComponents, 'gaming_1080p');
    expect(s.find((x) => x.alternative.id === 'gpu-nvidia-rtx-4070-ti-super')).toBeUndefined();
  });

  test('never compares a benchmark-backed current against an unbenchmarked candidate', () => {
    const s = suggestAlternatives(gpuBuild, gpuComponents, 'gaming_1080p');
    expect(s.find((x) => x.alternative.id === 'gpu-nvidia-rtx-5090')).toBeUndefined();
  });

  test('results depend on the workload: gaming rejects what the office estimate allows', () => {
    const gaming = suggestAlternatives(gpuBuild, gpuComponents, 'gaming_1080p');
    const office = suggestAlternatives(gpuBuild, gpuComponents, 'office');
    expect(gaming.find((x) => x.alternative.id === 'gpu-nvidia-rtx-4070-ti-super')).toBeUndefined();
    // Same release year → 100% estimate retention, lower TDP → accepted on estimate.
    expect(office.find((x) => x.alternative.id === 'gpu-nvidia-rtx-4070-ti-super')).toBeDefined();
    expect(office.every((x) => x.perf_basis === 'estimate')).toBe(true);
  });

  test('treats time-based metrics as lower-is-better', () => {
    const cpus: Component[] = [
      { id: 'cpu-amd-ryzen-9-7950x', category: 'cpu', brand: 'AMD', model: 'Ryzen 9 7950X', releaseYear: 2022, tdp_w: 170, specs: {}, source: 'amd.com', addedAt: '2026-09-21' },
      { id: 'cpu-amd-ryzen-7-7800x3d', category: 'cpu', brand: 'AMD', model: 'Ryzen 7 7800X3D', releaseYear: 2023, tdp_w: 120, specs: {}, source: 'amd.com', addedAt: '2026-09-21' },
      { id: 'cpu-intel-i9-14900k', category: 'cpu', brand: 'Intel', model: 'Core i9-14900K', releaseYear: 2023, tdp_w: 125, specs: {}, source: 'intel.com', addedAt: '2026-09-21' },
    ];
    const years: Component[] = cpus.map((c) => ({ ...c, releaseYear: 2022 }));
    const cpuBuild: BuildConfig = {
      ...build,
      components: { cpu: 'cpu-amd-ryzen-9-7950x' },
    };
    // render_blender: 7950X 320 s, 7800X3D 410 s (78% retention → reject),
    // i9-14900K 290 s (110% retention → accept).
    const s = suggestAlternatives(cpuBuild, years, 'render_blender');
    expect(s.find((x) => x.alternative.id === 'cpu-amd-ryzen-7-7800x3d')).toBeUndefined();
    const faster = s.find((x) => x.alternative.id === 'cpu-intel-i9-14900k');
    expect(faster).toBeDefined();
    expect(faster!.perf_basis).toBe('benchmark');
    expect(faster!.impact.perf_retention_pct).toBeCloseTo((320 / 290) * 100, 1);
  });
});
