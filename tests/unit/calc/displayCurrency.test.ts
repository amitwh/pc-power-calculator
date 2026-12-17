/// <reference types="vitest/globals" />
import { describe, expect, test } from 'vitest';
import { buildAmountSourceCurrency, convertBuildAmount } from '@/lib/calc/displayCurrency';
import { findCurrency } from '@/lib/data/currencies';
import { getBundledFxSnapshot } from '@/lib/data/fx';
import type { BuildConfig } from '@/types/build';

const snapshot = getBundledFxSnapshot();
const inr = findCurrency('INR')!;
const usd = findCurrency('USD')!;

function build(overrides: Partial<BuildConfig> = {}, manualRate?: number): BuildConfig {
  return {
    id: 'b',
    name: 'B',
    components: {},
    tdpOverrides: {},
    schedule: [],
    location: {
      country_iso2: 'IN',
      subdivision_code: 'IN-MH',
      ...(manualRate != null ? { manual_rate_override: manualRate } : {}),
    },
    ...overrides,
  };
}

describe('buildAmountSourceCurrency', () => {
  test('a bundled tariff amount is in the tariff currency, even with a currency override', () => {
    expect(buildAmountSourceCurrency(build())).toBe('INR');
    expect(buildAmountSourceCurrency(build({ currency_override: 'USD' }))).toBe('INR');
  });

  test('a manual rate override is in the build’s displayed currency', () => {
    expect(buildAmountSourceCurrency(build({}, 7.5))).toBe('INR');
    expect(buildAmountSourceCurrency(build({ currency_override: 'USD' }, 0.15))).toBe('USD');
  });
});

describe('convertBuildAmount', () => {
  test('leaves an amount unchanged when display currency matches the tariff currency', () => {
    expect(convertBuildAmount(build(), inr, 835, snapshot)).toBe(835);
  });

  test('converts a bundled-tariff amount into the chosen display currency', () => {
    const converted = convertBuildAmount(build({ currency_override: 'USD' }), usd, 835, snapshot);
    expect(converted).toBeCloseTo(835 / snapshot.rates.INR, 6);
  });

  test('does not re-convert a manual rate typed in the display currency', () => {
    const b = build({ currency_override: 'USD' }, 0.15);
    expect(convertBuildAmount(b, usd, 150, snapshot)).toBe(150);
  });

  test('converts a manual rate when displaying that build in another currency (Compare)', () => {
    // Build's own currency is USD (manual rate); displayed in INR.
    const b = build({ currency_override: 'USD' }, 0.15);
    expect(convertBuildAmount(b, inr, 10, snapshot)).toBeCloseTo(10 * snapshot.rates.INR, 4);
  });
});
