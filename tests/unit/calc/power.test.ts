/// <reference types="vitest/globals" />
import { describe, expect, test } from 'vitest';
import { componentPowerW, systemPowerW } from '@/lib/calc/power';
import { psuEfficiency } from '@/lib/calc/psu';
import type { Component } from '@/types/component';

const cpu: Component = {
  id: 'cpu-test', category: 'cpu', brand: 'X', model: 'X', releaseYear: 2024,
  tdp_w: 100, specs: {}, source: 'manual', addedAt: '2026-09-21',
};

const gpu: Component = {
  id: 'gpu-test', category: 'gpu', brand: 'X', model: 'X', releaseYear: 2024,
  tdp_w: 200, specs: {}, source: 'manual', addedAt: '2026-09-21',
};

describe('componentPowerW', () => {
  test('CPU at 0 utilization draws idle (15% of TDP)', () => {
    expect(componentPowerW(cpu, 0)).toBeCloseTo(15, 5);
  });
  test('CPU at 100% utilization draws TDP', () => {
    expect(componentPowerW(cpu, 1)).toBeCloseTo(100, 5);
  });
  test('CPU at 50% draws midpoint between idle and TDP', () => {
    expect(componentPowerW(cpu, 0.5)).toBeCloseTo(57.5, 5);
  });
  test('returns 0 for component with null TDP', () => {
    const c = { ...cpu, tdp_w: null };
    expect(componentPowerW(c, 0.5)).toBe(0);
  });
});

describe('systemPowerW', () => {
  test('sums component power scaled by utilization', () => {
    const w = systemPowerW([cpu, gpu], { cpu: 1, gpu: 0.5, ram: 0, storage: 0 }, null);
    // CPU at util 1.0: 15 + (100-15)*1 = 100 W (TDP). GPU at util 0.5: 20 + (200-20)*0.5 = 110 W
    // (GPU idle = 0.10 * TDP per brief JSON; brief's literal formula copy-pasted CPU's 15 W idle).
    // psuRating=null → wallDrawW equals componentDrawW.
    expect(w.componentDrawW).toBeCloseTo(100 + (20 + (200 - 20) * 0.5), 5);
    expect(w.wallDrawW).toBe(w.componentDrawW);
  });
});

describe('systemPowerW — wall-side components', () => {
  const monitor: Component = {
    id: 'mon-test', category: 'monitor', brand: 'X', model: 'X', releaseYear: 2024,
    tdp_w: 60, specs: { panel_w: 60 }, source: 'manual', addedAt: '2026-09-21',
  };
  const util = { cpu: 1, gpu: 0, ram: 0, storage: 0 };

  test('a monitor is summed into wallDirectW, not componentDrawW', () => {
    const w = systemPowerW([cpu, monitor], util, null);
    expect(w.componentDrawW).toBeCloseTo(100, 5); // CPU at 100%, monitor excluded
    expect(w.wallDirectW).toBe(60);
    expect(w.wallDrawW).toBeCloseTo(160, 5); // no PSU → no loss
  });

  test('with 80 PLUS Gold, the efficiency loss applies only to the PSU-side load', () => {
    const w = systemPowerW([cpu, monitor], util, 'gold', 650);
    const eff = psuEfficiency('gold', Math.min(100, (w.componentDrawW / 650) * 100));
    // Excess over the raw sum comes from PSU loss on componentDrawW only.
    expect(w.wallDrawW).toBeCloseTo(w.componentDrawW / eff + w.wallDirectW, 5);
    expect(w.wallDrawW).toBeGreaterThan(w.componentDrawW + w.wallDirectW);
    expect(w.wallDrawW - w.wallDirectW).toBeCloseTo(w.componentDrawW / eff, 5);
  });

  test('{ includeMonitors: false } drops the monitor from wallDirectW', () => {
    const w = systemPowerW([cpu, monitor], util, null, 650, { includeMonitors: false });
    expect(w.wallDirectW).toBe(0);
    expect(w.componentDrawW).toBeCloseTo(100, 5);
    expect(w.wallDrawW).toBeCloseTo(100, 5);
  });
});

describe('era-specific component profiles', () => {
  const part = (category: Component['category'], tdp: number | null, specs: Component['specs']): Component => ({
    id: `test-${category}`, category, brand: 'X', model: 'X', releaseYear: 2005,
    tdp_w: tdp, specs, source: 'manual', addedAt: '2026-10-29',
  });

  test('cooler draws its rated fan/pump power constantly', () => {
    const cooler = part('cooler', 10, { type: 'aio', fan_count: 2, tdp_rating_w: 280 });
    expect(componentPowerW(cooler, 0)).toBe(10);
    expect(componentPowerW(cooler, 1)).toBe(10);
  });

  test('IDE HDD uses the higher-draw profile', () => {
    const ide = part('storage', 10, { type: 'IDE-HDD' });
    expect(componentPowerW(ide, 0)).toBe(6); // ide_hdd idle
    expect(componentPowerW(ide, 1)).toBe(10); // ide_hdd active
  });

  test('storage uses idle_profile or interface/type instead of defaulting to NVMe', () => {
    const sata = part('storage', 3, { interface: 'SATA', idle_profile: 'sata_ssd' });
    expect(componentPowerW(sata, 0)).toBeCloseTo(0.5, 5);
    expect(componentPowerW(sata, 1)).toBeCloseTo(3, 5);

    const hddByType = part('storage', 8, { type: 'HDD' });
    expect(componentPowerW(hddByType, 0)).toBeCloseTo(5, 5);
    expect(componentPowerW(hddByType, 1)).toBeCloseTo(8, 5);

    // SATA without rpm/type is treated as a SATA SSD…
    const sataByInterface = part('storage', 3, { interface: 'SATA' });
    expect(componentPowerW(sataByInterface, 0)).toBeCloseTo(0.5, 5);
    // …but an rpm value identifies a spinning disk.
    const hddByRpm = part('storage', 8, { interface: 'SATA', rpm: 7200 });
    expect(componentPowerW(hddByRpm, 1)).toBeCloseTo(8, 5);
  });

  test('DDR1 sticks draw more than modern DDR5', () => {
    const ddr1 = part('ram', 7, { generation: 'DDR' });
    const ddr2 = part('ram', 5, { generation: 'DDR2' });
    const ddr5 = part('ram', 5, { generation: 'DDR5' });
    expect(componentPowerW(ddr1, 0)).toBe(4);
    expect(componentPowerW(ddr2, 0)).toBe(3);
    expect(componentPowerW(ddr5, 0)).toBe(2);
  });

  test('monitor falls back to tdp_w when panel_w is absent', () => {
    const crt = part('monitor', 80, { type: 'CRT' });
    expect(componentPowerW(crt, 0.5)).toBe(80);
  });
});
