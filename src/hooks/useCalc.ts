import { useMemo } from 'react';
import { useBuildStore } from '@/store/buildStore';
import { findComponent } from '@/lib/data/components';
import type { Component, PsuEfficiencyRating } from '@/types/component';
import type { BuildConfig } from '@/types/build';
import type { Workload } from '@/types/workload';
import { computeEnergy, resolveBuildComponents, type PerWorkloadEnergy } from '@/lib/calc/energy';
import { componentPowerW, systemPowerW } from '@/lib/calc/power';
import { IDLE_UTILIZATION } from '@/lib/calc/power';
import { coercePsuRating, psuWattageFromSpecs, recommendPsuW } from '@/lib/calc/psu';
import { currencyForLocation } from '@/lib/data/tariffs';
import { convertBuildAmount } from '@/lib/calc/displayCurrency';
import { getBundledFxSnapshot } from '@/lib/data/fx';
import { listWorkloads } from '@/lib/data/workloads';
import type { CurrencyInfo } from '@/types/currency';

/** A component with its effective `tdp_w` after any per-build override. */
export type ResolvedComponent = Component & { effective_tdp_w: number | null };

export interface PeriodEnergy {
  kwh: number;
  cost: number;
  /** Per-workload rows for the active build; populated for daily/monthly/yearly
   *  inside `useCalc`, left undefined for aggregate sums across all builds. */
  perWorkload?: PerWorkloadEnergy[];
}

export interface CalcInputs {
  build: BuildConfig;
  components: ResolvedComponent[];
  /** The catalog components themselves (specs included), one entry per unit. */
  rawComponents: Component[];
  psuRating: PsuEfficiencyRating | null;
  psuWattage: number | null;
  /** Sum of effective TDPs across active components (best-effort, ignores peripherals and PSUs). */
  totalEffectiveTdpW: number;
}

export interface CalcResult extends CalcInputs {
  /** Per-workload energy breakdown for the active build (yearly view). */
  perWorkload: PerWorkloadEnergy[];
  /** Pre-aggregated daily / monthly / yearly totals for the active build,
   *  plus per-workload rows for rendering perf metrics in the UI. */
  daily: PeriodEnergy;
  monthly: PeriodEnergy;
  yearly: PeriodEnergy;
  /** Component → typical 70% load wattage (for the power-breakdown chart). */
  componentsPowerW: Record<string, number>;
  /** Wall-side draw with every component at 100% utilization. */
  peakWallDrawW: number;
  /**
   * The PSU-side draw at 100% — the load the supply actually has to deliver.
   *
   * Why it is separate from `peakWallDrawW`: the wall figure includes
   * wall-powered devices such as monitors, which no PSU has to supply. The
   * recommendation is sized from this number, so anything quoting the
   * recommendation has to quote this number beside it.
   */
  peakComponentDrawW: number;
  /** Wall draw while on but idle (no workload, monitors asleep), W. */
  idleDrawW: number;
  /** UPS conversion efficiency in the path (1 when no UPS is selected). */
  upsEfficiency: number;
  /** Recommended PSU size for the peak draw (headroom included). */
  recommendedPsuW: number;
  /** Display currency: explicit override, else the tariff currency of the
   *  active build's location (₹ for India, $ for US, …). */
  currency: CurrencyInfo;
  /** Combined energy across ALL systems in the store. */
  allDaily: PeriodEnergy;
  allMonthly: PeriodEnergy;
  allYearly: PeriodEnergy;
}

const EMPTY_BUILD: BuildConfig = {
  id: '',
  name: '',
  components: {},
  tdpOverrides: {},
  schedule: [],
  location: { country_iso2: 'IN' },
};

const toResolved = (c: Component): ResolvedComponent => ({ ...c, effective_tdp_w: c.tdp_w });

/**
 * Bridge between the build store and the calc engine.
 *
 * Returns:
 *  - resolved components for the ACTIVE build (with TDP overrides applied);
 *  - pre-computed daily / monthly / yearly energy for the active build;
 *  - per-component typical-load wattage for the power-breakdown chart;
 *  - combined daily / monthly / yearly energy across ALL systems in the store.
 */
export function useCalc(): CalcResult {
  const builds = useBuildStore((s) => s.builds);
  const activeBuildId = useBuildStore((s) => s.activeBuildId);
  const customPeripherals = useBuildStore((s) => s.customPeripherals);

  const workloads: Workload[] = useMemo(() => listWorkloads(), []);

  return useMemo<CalcResult>(() => {
    const activeBuild = builds.find((b) => b.id === activeBuildId) ?? EMPTY_BUILD;
    const resolvedRaw = resolveBuildComponents(activeBuild, customPeripherals);
    const resolved: ResolvedComponent[] = resolvedRaw.map(toResolved);

    const psuComponent = resolvedRaw.find((c) => c.category === 'psu') ?? null;
    const psuRating = psuComponent
      ? coercePsuRating(String(psuComponent.specs.rating ?? psuComponent.specs.efficiency ?? ''))
      : null;
    const psuWattage = psuComponent ? psuWattageFromSpecs(psuComponent.specs) : null;

    const totalEffectiveTdpW = resolved.reduce((acc, c) => acc + (c.effective_tdp_w ?? 0), 0);

    const rate = activeBuild.location.manual_rate_override;
    const daily = computeEnergy(activeBuild, workloads, 'day', rate, customPeripherals);
    const monthly = computeEnergy(activeBuild, workloads, 'month', rate, customPeripherals);
    const yearly = computeEnergy(activeBuild, workloads, 'year', rate, customPeripherals);

    const componentsPowerW: Record<string, number> = {};
    for (const c of resolved) {
      // Units repeat in `resolved` (qty ×N) — accumulate so the chart shows
      // the combined draw per distinct component.
      componentsPowerW[c.id] = (componentsPowerW[c.id] ?? 0) + componentPowerW(c, 0.7);
    }

    // PSU sizing: size from the PSU-side component draw at 100% — monitors are
    // wall-powered and must not inflate the recommendation. `peakWallDrawW`
    // stays the full wall total (used for the "Peak draw … at the wall" display).
    const { componentDrawW: peakComponentDrawW, wallDrawW: peakWallDrawW, upsEfficiency } = systemPowerW(
      resolvedRaw,
      { cpu: 1, gpu: 1, ram: 1, storage: 1 },
      psuRating,
      psuWattage ?? 650,
    );
    const recommendedPsuW = recommendPsuW(peakComponentDrawW);

    // Idle draw is a property of the machine, not of the schedule: measured
    // against it is how a visitor finds out their PC idles higher than modelled.
    const { wallDrawW: idleDrawW } = systemPowerW(
      resolvedRaw,
      IDLE_UTILIZATION,
      psuRating,
      psuWattage ?? 650,
      { includeMonitors: false },
    );

    const currency = currencyForLocation(
      activeBuild.location.country_iso2,
      activeBuild.location.subdivision_code,
      activeBuild.currency_override,
    );
    const snapshot = getBundledFxSnapshot();

    // Convert the active build's tariff-currency amounts into the chosen
    // display currency (a no-op unless currency_override differs from the
    // tariff and no manual rate is set).
    const toDisplay = (period: typeof daily) => ({
      total: {
        kwh: period.total.kwh,
        cost: convertBuildAmount(activeBuild, currency, period.total.cost, snapshot),
      },
      perWorkload: period.perWorkload.map((row) => ({
        ...row,
        cost: convertBuildAmount(activeBuild, currency, row.cost, snapshot),
      })),
    });
    const shownDaily = toDisplay(daily);
    const shownMonthly = toDisplay(monthly);
    const shownYearly = toDisplay(yearly);

    // Multi-system: sum energy across every build, converting each build's
    // cost into the active display currency before adding them up.
    let allDaily = { kwh: 0, cost: 0 };
    let allMonthly = { kwh: 0, cost: 0 };
    let allYearly = { kwh: 0, cost: 0 };
    for (const b of builds) {
      const d = computeEnergy(b, workloads, 'day', undefined, customPeripherals).total;
      const m = computeEnergy(b, workloads, 'month', undefined, customPeripherals).total;
      const y = computeEnergy(b, workloads, 'year', undefined, customPeripherals).total;
      allDaily = {
        kwh: allDaily.kwh + d.kwh,
        cost: allDaily.cost + convertBuildAmount(b, currency, d.cost, snapshot),
      };
      allMonthly = {
        kwh: allMonthly.kwh + m.kwh,
        cost: allMonthly.cost + convertBuildAmount(b, currency, m.cost, snapshot),
      };
      allYearly = {
        kwh: allYearly.kwh + y.kwh,
        cost: allYearly.cost + convertBuildAmount(b, currency, y.cost, snapshot),
      };
    }

    return {
      build: activeBuild,
      components: resolved,
      rawComponents: resolvedRaw,
      psuRating,
      psuWattage,
      totalEffectiveTdpW,
      perWorkload: shownYearly.perWorkload,
      daily: { ...shownDaily.total, perWorkload: shownDaily.perWorkload },
      monthly: { ...shownMonthly.total, perWorkload: shownMonthly.perWorkload },
      yearly: { ...shownYearly.total, perWorkload: shownYearly.perWorkload },
      componentsPowerW,
      peakWallDrawW,
      peakComponentDrawW,
      idleDrawW,
      upsEfficiency,
      recommendedPsuW,
      currency,
      allDaily,
      allMonthly,
      allYearly,
    };
  }, [builds, activeBuildId, customPeripherals, workloads]);
}

/** Re-export so callers don't need to import the energy module directly. */
export { findComponent };
