import type { BuildConfig } from '@/types/build';
import type { CurrencyInfo, FxSnapshot } from '@/types/currency';
import { convertCurrency, getBundledFxSnapshot } from '@/lib/data/fx';
import { currencyForLocation, tariffCurrencyForLocation } from '@/lib/data/tariffs';

/**
 * The currency an amount computed for this build is denominated in.
 *
 * A manual rate override is typed in the build's displayed currency, whereas a
 * bundled tariff is denominated in the local tariff currency. Knowing which one
 * applies is what lets a display-currency override convert correctly instead of
 * merely swapping the symbol.
 */
export function buildAmountSourceCurrency(build: BuildConfig): string {
  if (build.location.manual_rate_override != null) {
    return currencyForLocation(
      build.location.country_iso2,
      build.location.subdivision_code,
      build.currency_override,
    ).code;
  }
  return tariffCurrencyForLocation(
    build.location.country_iso2,
    build.location.subdivision_code,
  ).code;
}

/**
 * Convert an amount produced for `build` into `displayCurrency` at the bundled
 * FX snapshot. Falls back to the raw amount when either currency is missing
 * from the snapshot (never silently zeroes a bill).
 */
export function convertBuildAmount(
  build: BuildConfig,
  displayCurrency: CurrencyInfo,
  amount: number,
  snapshot: FxSnapshot = getBundledFxSnapshot(),
): number {
  const from = buildAmountSourceCurrency(build);
  if (from === displayCurrency.code) return amount;
  return convertCurrency(amount, from, displayCurrency.code, snapshot) ?? amount;
}
