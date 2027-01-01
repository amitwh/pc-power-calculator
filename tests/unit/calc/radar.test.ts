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
      'gaming',
      'compute',
      'lowPower',
      'utility',
      'psuHeadroom',
      'expandability',
    ]);
    expect(axes.map((a) => a.label)).toEqual([
      'Gaming',
      'Compute',
      'Low power',
      'Utility',
      'PSU headroom',
      'Expandability',
    ]);
    expect(axes).toHaveLength(6);
    for (const a of axes) {
      expect(a.score).toBe(0);
      expect(a.raw).toBe('No parts selected');
    }
  });

  test('scores a full modern build from the published benchmarks and specs', () => {
    const axes = buildRadar(makeBuild({ components: FULL_COMPONENTS }));

    expect(axis(axes, 'gaming').score).toBe(100);
    expect(axis(axes, 'gaming').raw).toBe('165 fps · Cyberpunk 2077, Ultra');

    expect(axis(axes, 'compute').score).toBe(76);
    expect(axis(axes, 'compute').raw).toContain('Render 410 s');
    expect(axis(axes, 'compute').raw).toContain('Compile 320 s');

    expect(axis(axes, 'utility').score).toBe(75);
    expect(axis(axes, 'utility').raw).toBe('16 threads · 32 GB RAM · 7400 MB/s · 24 GB VRAM');

    expect(axis(axes, 'psuHeadroom').score).toBe(100);
    expect(axis(axes, 'psuHeadroom').raw).toBe('850 W installed vs 850 W recommended');

    expect(axis(axes, 'expandability').score).toBe(83);
    expect(axis(axes, 'expandability').raw).toContain('mATX');
    expect(axis(axes, 'expandability').raw).toContain('128 GB max');
    expect(axis(axes, 'expandability').raw).toContain('2× M.2');
    expect(axis(axes, 'expandability').raw).toContain('PCIe 5.0');

    const lowPower = axis(axes, 'lowPower');
    expect(lowPower.score).toBeGreaterThan(0);
    expect(lowPower.score).toBeLessThan(100);
    expect(lowPower.raw.endsWith('W average over 24 h')).toBe(true);
  });

  test('GPU without published benchmarks scores gaming 0 and says so', () => {
    const axes = buildRadar(
      makeBuild({ components: { gpu: 'gpu-amd-hd2400pro' } }),
    );
    const gaming = axis(axes, 'gaming');
    expect(gaming.score).toBe(0);
    expect(gaming.raw.toLowerCase()).toContain('no published benchmark');
  });

  test('missing CPU/GPU/motherboard/PSU each give a named zero basis', () => {
    const axes = buildRadar(makeBuild({ components: { cpu: 'cpu-amd-ryzen-7-7800x3d' } }));
    expect(axis(axes, 'gaming').raw).toBe('No GPU selected');
    expect(axis(axes, 'psuHeadroom').raw).toBe('No PSU selected');
    expect(axis(axes, 'expandability').raw).toBe('No motherboard selected');

    const gpuOnly = buildRadar(makeBuild({ components: { gpu: 'gpu-nvidia-rtx-4090' } }));
    expect(axis(gpuOnly, 'compute').raw).toBe('No CPU selected');
  });

  test('a heavier build scores lower on low power than a lighter one', () => {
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
    expect(axis(heavy, 'lowPower').score).toBeLessThan(axis(light, 'lowPower').score);
  });

  test('counts RAM per resolved unit (quantities multiply capacity)', () => {
    const single = buildRadar(makeBuild({ components: FULL_COMPONENTS }));
    const doubled = buildRadar(
      makeBuild({
        components: FULL_COMPONENTS,
        quantities: { 'ram-adata-xpg-lancer-blade-32gb-ddr5-6000': 2 },
      }),
    );
    // Threads 50, RAM 100, storage 100, VRAM 100 → mean 87.5 → 88.
    expect(axis(single, 'utility').score).toBe(75);
    expect(axis(doubled, 'utility').score).toBe(88);
    expect(axis(doubled, 'utility').raw).toContain('64 GB RAM');
  });

  test('expandability ignores spec fields the motherboard does not publish', () => {
    // This board has no m2_slots and no pcie_version; only max_ram_gb (4) and
    // sata_ports (4) are measurable: (4/128*100 + 4/6*100) / 2 ≈ 35.
    const axes = buildRadar(
      makeBuild({ components: { motherboard: 'mb-abit-ic7-g' } }),
    );
    const expandability = axis(axes, 'expandability');
    expect(expandability.score).toBe(35);
    expect(expandability.raw).not.toContain('M.2');
    expect(expandability.raw).not.toContain('PCIe');
  });
});
