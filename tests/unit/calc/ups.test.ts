/// <reference types="vitest/globals" />
import { describe, expect, test } from 'vitest';
import { upsRuntimeMinutes, upsSizing } from '@/lib/calc/ups';

describe('upsRuntimeMinutes', () => {
  test('computes runtime from battery Wh, depth of discharge and efficiency', () => {
    // 84 Wh × 0.8 DoD × 0.9 efficiency = 60.48 Wh usable; at 100 W → 36.288 min.
    expect(upsRuntimeMinutes(100, 84)).toBeCloseTo(36.288, 3);
  });

  test('scales inversely with load', () => {
    const a = upsRuntimeMinutes(100, 100)!;
    const b = upsRuntimeMinutes(200, 100)!;
    expect(a / b).toBeCloseTo(2, 6);
  });

  test('respects custom efficiency and depth of discharge', () => {
    expect(
      upsRuntimeMinutes(100, 100, { efficiency: 1, depthOfDischarge: 1 }),
    ).toBeCloseTo(60, 6);
  });

  test('returns null for non-positive or invalid inputs', () => {
    expect(upsRuntimeMinutes(0, 100)).toBeNull();
    expect(upsRuntimeMinutes(100, 0)).toBeNull();
    expect(upsRuntimeMinutes(-10, 100)).toBeNull();
    expect(upsRuntimeMinutes(100, 100, { efficiency: 0 })).toBeNull();
  });
});

describe('upsSizing', () => {
  test('reports load percentage and ok status under 80%', () => {
    expect(upsSizing(400, { capacity_w: 600, capacity_va: 1000 })).toEqual({
      capacityW: 600,
      capacityVa: 1000,
      loadPct: (400 / 600) * 100,
      status: 'ok',
    });
  });

  test('warns between 80% and 100% and fails above 100%', () => {
    expect(upsSizing(520, { capacity_w: 600 })!.status).toBe('warn');
    expect(upsSizing(700, { capacity_w: 600 })!.status).toBe('over');
  });

  test('returns null when the UPS has no usable capacity_w', () => {
    expect(upsSizing(400, { capacity_va: 1000 })).toBeNull();
    expect(upsSizing(400, {})).toBeNull();
  });
});
