/// <reference types="vitest/globals" />
import { describe, expect, test } from 'vitest';
import {
  WORKLOAD_CATEGORIES,
  findWorkload,
  listWorkloads,
  utilizationSummary,
} from '@/lib/data/workloads';

describe('workload definitions', () => {
  const workloads = listWorkloads();

  test('every use case has a description and a "pick when" explanation', () => {
    expect(workloads.length).toBe(16);
    for (const w of workloads) {
      expect(w.description.trim().length).toBeGreaterThan(20);
      expect(w.when?.trim().length ?? 0).toBeGreaterThan(20);
    }
  });

  test('every use case belongs to one of the displayed categories', () => {
    const categoryIds = new Set(WORKLOAD_CATEGORIES.map((c) => c.id));
    for (const w of workloads) {
      expect(categoryIds.has(w.category)).toBe(true);
    }
  });

  test('server scenarios are headless and dial work up from idle to light to heavy', () => {
    const idle = findWorkload('server_idle')!;
    const light = findWorkload('server_light')!;
    const heavy = findWorkload('server_heavy')!;
    for (const w of [idle, light, heavy]) expect(w.utilization.monitor_w).toBe(0);
    expect(idle.utilization.cpu_pct).toBeLessThan(light.utilization.cpu_pct);
    expect(light.utilization.cpu_pct).toBeLessThan(heavy.utilization.cpu_pct);
    expect(idle.utilization.gpu_pct).toBeLessThan(light.utilization.gpu_pct);
    expect(light.utilization.gpu_pct).toBeLessThan(heavy.utilization.gpu_pct);
    expect(idle.utilization.ram_pct).toBeLessThan(light.utilization.ram_pct);
    expect(light.utilization.ram_pct).toBeLessThan(heavy.utilization.ram_pct);
  });

  test('utilizationSummary reports percentages and display state', () => {
    expect(utilizationSummary(findWorkload('server_light')!)).toBe(
      'CPU 25% · GPU 10% · RAM 40% · Storage 10% · headless (no display)',
    );
    expect(utilizationSummary(findWorkload('gaming_1080p')!)).toContain('display on');
  });
});
