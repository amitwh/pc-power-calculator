/// <reference types="vitest/globals" />
import { describe, expect, test } from 'vitest';
import { psuAdvisories } from '@/lib/calc/psuAdvisory';
import type { Component } from '@/types/component';

function part(id: string, category: Component['category'], tdp_w: number, specs: Record<string, string | number | boolean> = {}): Component {
  return {
    id,
    category,
    brand: 'Test',
    model: id,
    releaseYear: 2024,
    tdp_w,
    specs,
    source: 'vendor-spec',
    addedAt: '2026-09-21',
  };
}

describe('psuAdvisories', () => {
  test('prompts for a PSU when none is selected', () => {
    const items = psuAdvisories({
      components: [part('cpu', 'cpu', 120)],
      psuWattageW: null,
      peakComponentDrawW: 120,
      recommendedPsuW: 300,
    });
    expect(items[0].id).toBe('psu-missing');
    expect(items[0].status).toBe('info');
  });

  test('flags over-100% load and low headroom', () => {
    const over = psuAdvisories({
      components: [],
      psuWattageW: 500,
      peakComponentDrawW: 560,
      recommendedPsuW: 750,
    });
    expect(over.find((i) => i.id === 'psu-over')?.status).toBe('warn');

    const warn = psuAdvisories({
      components: [],
      psuWattageW: 500,
      peakComponentDrawW: 450,
      recommendedPsuW: 650,
    });
    expect(warn.find((i) => i.id === 'psu-headroom')?.status).toBe('warn');
  });

  test('reports adequate headroom below 80%', () => {
    const items = psuAdvisories({
      components: [],
      psuWattageW: 750,
      peakComponentDrawW: 300,
      recommendedPsuW: 450,
    });
    expect(items.find((i) => i.id === 'psu-headroom-ok')?.status).toBe('ok');
  });

  test('derives connector advisories from selected CPU, GPU, motherboard and SATA storage', () => {
    const items = psuAdvisories({
      components: [
        part('cpu', 'cpu', 125),
        part('mb', 'motherboard', 0),
        part('gpu', 'gpu', 320),
        part('ssd', 'storage', 5, { type: 'SATA-SSD' }),
      ],
      psuWattageW: 850,
      peakComponentDrawW: 450,
      recommendedPsuW: 650,
    });
    expect(items.find((i) => i.id === 'gpu-transient')).toBeDefined();
    expect(items.find((i) => i.id === 'conn-motherboard')?.detail).toMatch(/1× EPS 8-pin/);
    expect(items.find((i) => i.id === 'conn-gpu')?.detail).toMatch(/12V-2×6|3× PCIe/);
    expect(items.find((i) => i.id === 'conn-sata')?.detail).toMatch(/1× SATA/);
  });

  test('recommends dual EPS for a 170 W+ CPU and no auxiliary PCIe for a slot-powered GPU', () => {
    const items = psuAdvisories({
      components: [part('cpu', 'cpu', 170), part('gpu', 'gpu', 60), part('mb', 'motherboard', 0)],
      psuWattageW: 650,
      peakComponentDrawW: 230,
      recommendedPsuW: 350,
    });
    expect(items.find((i) => i.id === 'conn-motherboard')?.detail).toMatch(/2× EPS 8-pin/);
    expect(items.find((i) => i.id === 'conn-gpu')?.detail).toMatch(/Slot-powered/);
    expect(items.find((i) => i.id === 'gpu-transient')).toBeUndefined();
  });
});
