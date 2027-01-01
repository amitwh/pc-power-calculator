/// <reference types="vitest/globals" />
import { describe, expect, test } from 'vitest';
import { loadBrandLogo } from '@/lib/export/brandAssets';

describe('loadBrandLogo', () => {
  test('returns the bundled logo as an inline PNG data URL without fetching', async () => {
    const logo = await loadBrandLogo();
    expect(logo).toMatch(/^data:image\/png;base64,[A-Za-z0-9+/]+=*$/);
    expect(logo!.length).toBeGreaterThan(1000);
  });
});
