/// <reference types="vitest/globals" />
import { describe, expect, test } from 'vitest';
import { buildRadar, type RadarAxisKey, type RadarAxisScore } from '@/lib/calc/radar';
import type { BuildComponents, BuildConfig } from '@/types/build';

function makeBuild(overrides: Partial<BuildConfig> = {}): BuildConfig {
  return {
    id: 'radar-test',
    name: 'Test build',
    components: {},
    tdpOverrides: {},
    schedule: [{ workload_id: 'office', hours_per_day: 8 }],
    location: { country_iso2: 'IN' },
    ...overrides,
  };
}

const FULL_COMPONENTS: BuildComponents = {
  cpu: 'cpu-amd-ryzen-7-7800x3d',
  gpu: 'gpu-nvidia-rtx-4090',
  motherboard: 'mb-asrock-b650e-pg-riptide-wifi',
  psu: 'psu-asus-rog-strix-850w-gold',
  ram: ['ram-adata-xpg-lancer-blade-32gb-ddr5-6000'],
  storage: ['storage-adata-xpg-gammix-s70-blade-1tb'],
};

function axis(axes: RadarAxisScore[], key: RadarAxisKey): RadarAxisScore {
  const found = axes.find((a) => a.key === key);
  if (!found) throw new Error(`missing axis ${key}`);
  return found;
}

describe('buildRadar', () => {
  test('empty build returns all six axes at zero with the no-parts basis', () => {
    const axes = buildRadar(makeBuild());
    expect(axes.map((a) => a.key)).toEqual([
      'cpu',
      'gpu',
      'memory',
      'storage',
      'power',
      'utility',
    ]);
    expect(axes.map((a) => a.label)).toEqual([
      'CPU',
      'GPU',
      'Memory',
      'Storage',
      'Power',
      'Utility',
    ]);
    expect(axes).toHaveLength(6);
    for (const a of axes) {
      expect(a.score).toBe(0);
      expect(a.raw).toBe('No parts selected');
    }
  });

  test('scores each part from its published vendor specs on fixed 0–100 scales', () => {
    const axes = buildRadar(makeBuild({ components: FULL_COMPONENTS }));

    expect(axis(axes, 'cpu').score).toBe(50);
    expect(axis(axes, 'cpu').raw).toBe('8 cores · 16 threads');

    expect(axis(axes, 'gpu').score).toBe(98);
    expect(axis(axes, 'gpu').raw).toBe('24 GB GDDR6X · 450 W board power');

    expect(axis(axes, 'memory').score).toBe(75);
    expect(axis(axes, 'memory').raw).toBe('32 GB · DDR5-6000 · 96 GB/s');

    expect(axis(axes, 'storage').score).toBe(78);
    expect(axis(axes, 'storage').raw).toBe('7400 / 5500 MB/s · 1000 GB · NVMe');

    const power = axis(axes, 'power');
    expect(power.score).toBeGreaterThan(0);
    expect(power.score).toBeLessThan(100);
    expect(power.raw.endsWith('W average over 24 h')).toBe(true);

    // 0.35×50 + 0.10×98 + 0.25×75 + 0.30×78 = 69.45 → 69
    expect(axis(axes, 'utility').score).toBe(69);
    expect(axis(axes, 'utility').raw).toBe('Schedule-weighted: Productivity 8 h/day');
  });

  test('missing CPU/GPU/RAM/storage each give a named zero basis', () => {
    const axes = buildRadar(makeBuild({ components: { cpu: 'cpu-amd-ryzen-7-7800x3d' } }));
    expect(axis(axes, 'gpu').raw).toBe('No GPU selected');
    expect(axis(axes, 'memory').raw).toBe('No RAM selected');
    expect(axis(axes, 'storage').raw).toBe('No storage selected');

    const gpuOnly = buildRadar(makeBuild({ components: { gpu: 'gpu-nvidia-rtx-4090' } }));
    expect(axis(gpuOnly, 'cpu').raw).toBe('No CPU selected');
  });

  test('CPU score scales with published thread count', () => {
    const intel = buildRadar(makeBuild({ components: { cpu: 'cpu-intel-i9-14900k' } }));
    expect(axis(intel, 'cpu').score).toBe(100);
    expect(axis(intel, 'cpu').raw).toBe('24 cores · 32 threads');
  });

  test('storage without rated speeds falls back to typical figures for its class', () => {
    const axes = buildRadar(
      makeBuild({ components: { storage: ['storage-seagate-barracuda-7200-7-80gb'] } }),
    );
    const storage = axis(axes, 'storage');
    expect(storage.score).toBe(3);
    expect(storage.raw).toContain('100 / 100 MB/s');
    expect(storage.raw).toContain('80 GB');
    expect(storage.raw).toContain('IDE HDD');
    expect(storage.raw).toContain('class typical where unrated');
  });

  test('a heavier build scores lower on power than a lighter one', () => {
    const light = buildRadar(
      makeBuild({
        components: { cpu: 'cpu-amd-ryzen-7-7800x3d', gpu: 'gpu-amd-hd2400pro' },
        schedule: [{ workload_id: 'office', hours_per_day: 4 }],
      }),
    );
    const heavy = buildRadar(
      makeBuild({
        components: { cpu: 'cpu-intel-i9-14900k', gpu: 'gpu-nvidia-rtx-4090' },
        schedule: [
          { workload_id: 'gaming_1080p', hours_per_day: 12 },
          { workload_id: 'office', hours_per_day: 8 },
        ],
      }),
    );
    expect(axis(heavy, 'power').score).toBeLessThan(axis(light, 'power').score);
  });

  test('counts RAM per resolved unit (quantities multiply capacity and bandwidth)', () => {
    const doubled = buildRadar(
      makeBuild({
        components: FULL_COMPONENTS,
        quantities: { 'ram-adata-xpg-lancer-blade-32gb-ddr5-6000': 2 },
      }),
    );
    expect(axis(doubled, 'memory').score).toBe(100);
    expect(axis(doubled, 'memory').raw).toBe('64 GB · DDR5-6000 · 192 GB/s');
  });

  test('utility weights the parts toward the scheduled purpose', () => {
    const gaming = buildRadar(
      makeBuild({
        components: FULL_COMPONENTS,
        schedule: [{ workload_id: 'gaming_1080p', hours_per_day: 8 }],
      }),
    );
    const office = buildRadar(
      makeBuild({
        components: FULL_COMPONENTS,
        schedule: [{ workload_id: 'office', hours_per_day: 8 }],
      }),
    );
    expect(axis(gaming, 'utility').score).toBe(81);
    expect(axis(office, 'utility').score).toBe(69);
    expect(axis(gaming, 'utility').score).toBeGreaterThan(axis(office, 'utility').score);
    expect(axis(gaming, 'utility').raw).toContain('Gaming 8 h/day');
  });

  test('utility falls back to equal weights when nothing is scheduled', () => {
    const axes = buildRadar(makeBuild({ components: FULL_COMPONENTS, schedule: [] }));
    // (50 + 98 + 75 + 78) / 4 = 75.25 → 75
    expect(axis(axes, 'utility').score).toBe(75);
    expect(axis(axes, 'utility').raw).toBe('No scheduled hours — equal component weights');
  });
});
