/// <reference types="vitest/globals" />
import { describe, expect, test } from 'vitest';
import { listComponents } from '@/lib/data/components';
import { resolveBuildComponents } from '@/lib/calc/energy';
import { IDLE_UTILIZATION, systemPowerW } from '@/lib/calc/power';
import {
  INTEL_TURBO_HEADROOM,
  amdPowerLimitW,
  cpuPowerFactor,
  stockAmdLimits,
  supportsAmdPbo,
} from '@/lib/calc/cpuPower';
import type { BuildConfig } from '@/types/build';

function makeBuild(cpu: string, extra: Partial<BuildConfig> = {}): BuildConfig {
  return {
    id: 'cpu-power-test',
    name: 'Test',
    components: { cpu },
    tdpOverrides: {},
    schedule: [{ workload_id: 'office', hours_per_day: 8 }],
    location: { country_iso2: 'IN' },
    ...extra,
  };
}

const FULL_LOAD = { cpu: 1, gpu: 1, ram: 1, storage: 1 };

describe('supportsAmdPbo', () => {
  test('Ryzen 3000 series and newer support PBO', () => {
    expect(supportsAmdPbo('Ryzen 5 3600')).toBe(true);
    expect(supportsAmdPbo('Ryzen 7 7800X3D')).toBe(true);
    expect(supportsAmdPbo('Ryzen 9 9950X3D')).toBe(true);
    expect(supportsAmdPbo('Ryzen 5 5600G')).toBe(true);
    expect(supportsAmdPbo('Ryzen 7 3700X')).toBe(true);
    expect(supportsAmdPbo('Ryzen 7 5700X')).toBe(true);
    expect(supportsAmdPbo('Ryzen Threadripper 3960X')).toBe(true);
  });

  test('Zen+ 3000G-series APUs, older Ryzen and non-Ryzen parts are excluded', () => {
    expect(supportsAmdPbo('Ryzen 3 3200G')).toBe(false);
    expect(supportsAmdPbo('Ryzen 5 3400G')).toBe(false);
    expect(supportsAmdPbo('Ryzen 3 3200GE')).toBe(false);
    expect(supportsAmdPbo('Ryzen 5 3400GE')).toBe(false);
    expect(supportsAmdPbo('Ryzen 7 2700X')).toBe(false);
    expect(supportsAmdPbo('Ryzen 5 1600 (AF)')).toBe(false);
    expect(supportsAmdPbo('Athlon 3000G')).toBe(false);
    expect(supportsAmdPbo(undefined)).toBe(false);
  });
});

describe('AMD stock PPT / TDC / EDC limits', () => {
  test('returns standard AM5 values for 65/95/105/110/120/125/170 W', () => {
    expect(stockAmdLimits(65, 'AM5')).toEqual({ pptW: 88, tdcA: 75, edcA: 150 });
    expect(stockAmdLimits(95, 'AM5')).toEqual({ pptW: 128, tdcA: 100, edcA: 162 });
    expect(stockAmdLimits(105, 'AM5')).toEqual({ pptW: 142, tdcA: 110, edcA: 170 });
    expect(stockAmdLimits(110, 'AM5')).toEqual({ pptW: 149, tdcA: 115, edcA: 175 });
    expect(stockAmdLimits(120, 'AM5')).toEqual({ pptW: 162, tdcA: 120, edcA: 180 });
    expect(stockAmdLimits(125, 'AM5')).toEqual({ pptW: 169, tdcA: 127, edcA: 190 });
    expect(stockAmdLimits(170, 'AM5')).toEqual({ pptW: 230, tdcA: 160, edcA: 225 });
  });

  test('returns AM4 values for 35/45/65/95/105 W parts (including 3700X/5700X)', () => {
    expect(stockAmdLimits(35, 'AM4')).toEqual({ pptW: 47, tdcA: 45, edcA: 70 });
    expect(stockAmdLimits(45, 'AM4')).toEqual({ pptW: 61, tdcA: 42, edcA: 62 });
    expect(stockAmdLimits(65, 'AM4')).toEqual({ pptW: 88, tdcA: 60, edcA: 90 });
    expect(stockAmdLimits(95, 'AM4')).toEqual({ pptW: 128, tdcA: 90, edcA: 140 });
    expect(stockAmdLimits(105, 'AM4')).toEqual({ pptW: 142, tdcA: 95, edcA: 140 });
  });

  test('returns standard 45 W values for mobile/default socket parts', () => {
    expect(stockAmdLimits(45, 'FP7')).toEqual({ pptW: 61, tdcA: 50, edcA: 100 });
  });

  test('every PBO-capable AM4 and AM5 CPU in the catalog gets standard limits', () => {
    const boards = listComponents('cpu').filter(
      (c) =>
        c.brand === 'AMD' &&
        supportsAmdPbo(c.model) &&
        ['AM4', 'AM5'].includes(String(c.specs.socket ?? '').toUpperCase()),
    );
    expect(boards.length).toBeGreaterThan(60);
    for (const cpu of boards) {
      const tdp = cpu.tdp_w ?? 0;
      expect(tdp).toBeGreaterThan(0);
      const limits = stockAmdLimits(tdp, String(cpu.specs.socket));
      expect(limits.pptW, `${cpu.model} PPT`).toBeGreaterThanOrEqual(tdp);
      expect(limits.tdcA, `${cpu.model} TDC`).toBeGreaterThan(0);
      expect(limits.edcA, `${cpu.model} EDC`).toBeGreaterThan(0);
    }
  });

  test('interpolates non-standard TDPs and scales mobile/Threadripper classes', () => {
    const hundred = stockAmdLimits(100, 'AM5');
    expect(hundred.pptW).toBeGreaterThan(128);
    expect(hundred.pptW).toBeLessThan(142);
    expect(stockAmdLimits(15, 'FP7').pptW).toBeGreaterThan(0);
    expect(stockAmdLimits(280, 'sTRX4').pptW).toBe(378);
  });

  test('standard PPT binds first; raising PPT alone does nothing while TDC stays stock', () => {
    // 7800X3D (120 W): stock 162 W / 120 A / 180 A; nominal V = 162 / 120 = 1.35 V.
    expect(amdPowerLimitW(120, { pbo: true })).toBeCloseTo(162, 5);
    expect(amdPowerLimitW(120, { pbo: true, amd_ppt_w: 200 })).toBeCloseTo(162, 5);

    // Raise both PPT and TDC → the new PPT ceiling applies.
    expect(amdPowerLimitW(120, { pbo: true, amd_ppt_w: 200, amd_tdc_a: 150 })).toBeCloseTo(200, 5);

    // EDC is the short-burst current ceiling and can bind when lowered.
    expect(
      amdPowerLimitW(120, { pbo: true, amd_ppt_w: 250, amd_tdc_a: 200, amd_edc_a: 100 }),
    ).toBeCloseTo(135, 5);
  });
});

describe('cpuPowerFactor', () => {
  test('maps PBO and Intel PL2 to load factors, leaving stock at 1', () => {
    // 120 W CPU: idle 15% = 18 W, span 102 W; PBO limit 162 W → (162-18)/102 ≈ 1.4118.
    expect(cpuPowerFactor('AMD', { pbo: true }, 120)).toBeCloseTo((162 - 18) / 102, 5);
    expect(cpuPowerFactor('AMD', { pbo: false }, 120)).toBe(1);
    expect(cpuPowerFactor('AMD', undefined, 120)).toBe(1);
    // 125 W Intel: idle 18.75 W, span 106.25 W; PL2 limit 250 W → 231.25 / 106.25.
    expect(cpuPowerFactor('Intel', { intel_pl2: true }, 125)).toBeCloseTo(
      (125 * INTEL_TURBO_HEADROOM - 18.75) / 106.25,
      5,
    );
    expect(cpuPowerFactor('Intel', { intel_pl2: false }, 125)).toBe(1);
  });

  test('ignores the other vendor’s setting', () => {
    expect(cpuPowerFactor('Intel', { pbo: true }, 125)).toBe(1);
    expect(cpuPowerFactor('AMD', { intel_pl2: true }, 120)).toBe(1);
    expect(cpuPowerFactor('Apple', { pbo: true, intel_pl2: true }, 120)).toBe(1);
  });
});

describe('CPU power modes in the calculation engine', () => {
  test('AMD PBO on raises full-load draw to the PPT ceiling but leaves idle unchanged', () => {
    const off = makeBuild('cpu-amd-ryzen-7-7800x3d');
    const on = makeBuild('cpu-amd-ryzen-7-7800x3d', { cpu_power: { pbo: true } });
    const offComponents = resolveBuildComponents(off);
    const onComponents = resolveBuildComponents(on);

    const offLoad = systemPowerW(offComponents, FULL_LOAD, null, 650).componentDrawW;
    const onLoad = systemPowerW(onComponents, FULL_LOAD, null, 650).componentDrawW;
    expect(offLoad).toBeCloseTo(120, 5);
    expect(onLoad).toBeCloseTo(162, 5);

    const offIdle = systemPowerW(offComponents, IDLE_UTILIZATION, null, 650).componentDrawW;
    const onIdle = systemPowerW(onComponents, IDLE_UTILIZATION, null, 650).componentDrawW;
    expect(onIdle).toBeCloseTo(offIdle, 5);
  });

  test('user-adjusted AMD PPT/TDC/EDC change full-load draw', () => {
    const tuned = makeBuild('cpu-amd-ryzen-7-7800x3d', {
      cpu_power: { pbo: true, amd_ppt_w: 200, amd_tdc_a: 150 },
    });
    const draw = systemPowerW(resolveBuildComponents(tuned), FULL_LOAD, null, 650).componentDrawW;
    expect(draw).toBeCloseTo(200, 5);
  });

  test('Intel PL2 mode doubles full-load draw to MTP, leaving idle unchanged', () => {
    const base = makeBuild('cpu-intel-i9-14900k');
    const turbo = makeBuild('cpu-intel-i9-14900k', { cpu_power: { intel_pl2: true } });

    const baseLoad = systemPowerW(resolveBuildComponents(base), FULL_LOAD, null, 650).componentDrawW;
    const turboLoad = systemPowerW(resolveBuildComponents(turbo), FULL_LOAD, null, 650).componentDrawW;
    expect(baseLoad).toBeCloseTo(125, 5);
    expect(turboLoad).toBeCloseTo(250, 5);

    const baseIdle = systemPowerW(resolveBuildComponents(base), IDLE_UTILIZATION, null, 650).componentDrawW;
    const turboIdle = systemPowerW(resolveBuildComponents(turbo), IDLE_UTILIZATION, null, 650).componentDrawW;
    expect(turboIdle).toBeCloseTo(baseIdle, 5);
  });

  test('overclock and PBO stack: the active factor multiplies with the overclocked TDP', () => {
    const out = resolveBuildComponents(
      makeBuild('cpu-amd-ryzen-7-7800x3d', {
        overclock: { cpu_pct: 10, gpu_pct: 0 },
        cpu_power: { pbo: true },
      }),
    );
    const cpu = out.find((c) => c.category === 'cpu');
    expect(cpu?.tdp_w).toBeCloseTo(132, 5);
    expect(cpu?.active_power_factor).toBeGreaterThan(1);
  });

  test('does not mutate the catalog entry', () => {
    const before = resolveBuildComponents(makeBuild('cpu-amd-ryzen-7-7800x3d')).find(
      (c) => c.category === 'cpu',
    )?.active_power_factor;
    resolveBuildComponents(makeBuild('cpu-amd-ryzen-7-7800x3d', { cpu_power: { pbo: true } }));
    const after = resolveBuildComponents(makeBuild('cpu-amd-ryzen-7-7800x3d')).find(
      (c) => c.category === 'cpu',
    )?.active_power_factor;
    expect(before).toBeUndefined();
    expect(after).toBeUndefined();
  });
});
