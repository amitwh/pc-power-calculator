/// <reference types="vitest/globals" />
import { describe, expect, test } from 'vitest';
import { SETTINGS_GUIDE } from '@/content/settingsGuide';

describe('settingsGuide', () => {
  const items = SETTINGS_GUIDE.flatMap((g) => g.items);

  test('every setting explains both what it is and what it changes', () => {
    expect(SETTINGS_GUIDE.length).toBeGreaterThanOrEqual(6);
    expect(items.length).toBeGreaterThanOrEqual(20);
    for (const item of items) {
      expect(item.name.trim().length).toBeGreaterThan(2);
      expect(item.what.trim().length).toBeGreaterThan(20);
      expect(item.effect.trim().length).toBeGreaterThan(20);
    }
  });

  test('names are unique across groups', () => {
    const names = items.map((i) => i.name);
    expect(new Set(names).size).toBe(names.length);
  });

  test('covers the main calculator settings', () => {
    const names = items.map((i) => i.name).join(' | ');
    for (const needle of [
      'Rated watts',
      'Quantity',
      'overclock',
      'PBO',
      'Case fans',
      'Custom device',
      'System type',
      'Hours per day',
      'On, but idle',
      'Country',
      'Rate override',
      'Currency',
      'Idle / Full load / Average',
      'Wall meter reading in kWh',
      'Performance radar',
      'PSU advisories',
      'UPS sizing',
      'System A / System B',
      'performance for use case',
      'Theme',
      'Export',
    ]) {
      expect(names).toMatch(new RegExp(needle, 'i'));
    }
  });
});
