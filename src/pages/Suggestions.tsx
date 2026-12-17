import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useBuildStore } from '@/store/buildStore';
import { useCalc } from '@/hooks/useCalc';
import { listComponents } from '@/lib/data/components';
import { listWorkloads, workloadLabel } from '@/lib/data/workloads';
import { computeEnergy, resolveRatePerKwh } from '@/lib/calc/energy';
import { convertBuildAmount } from '@/lib/calc/displayCurrency';
import { suggestAlternatives } from '@/lib/calc/suggest';
import { SuggestionCard } from '@/components/suggestions/SuggestionCard';
import { PageHeader } from '@/components/layout/PageHeader';
import { Select } from '@/components/ui/Select';
import type { WorkloadId } from '@/types/workload';

export default function Suggestions() {
  const { build, currency } = useCalc();
  const setComponent = useBuildStore((s) => s.setComponent);
  const all = useMemo(() => listComponents(), []);
  const workloads = useMemo(() => listWorkloads(), []);

  // Suggestions are workload-specific: a low-TDP swap that retains gaming
  // performance may not retain compile or render performance. Default to the
  // first scheduled use case with booked hours, falling back to the first
  // workload in the catalog.
  const [workloadId, setWorkloadId] = useState<WorkloadId>(() => {
    const scheduled = build.schedule.find((s) => s.hours_per_day > 0);
    return scheduled?.workload_id ?? workloads[0]?.id ?? 'office';
  });

  // Impact estimates use the build's REAL usage (avg hours/day from its
  // schedule, days/week included) and its real tariff — not hardcoded values.
  const { hoursPerDay, ratePerKwh } = useMemo(() => {
    const hours = build.schedule.reduce(
      (acc, s) => acc + (s.hours_per_day * (s.days_per_week ?? 7)) / 7,
      0,
    );
    const yearlyKwh = computeEnergy(build, listWorkloads(), 'year').total.kwh;
    const baseRate = resolveRatePerKwh(build, yearlyKwh, 'year');
    return { hoursPerDay: hours, ratePerKwh: convertBuildAmount(build, currency, baseRate) };
  }, [build, currency]);

  const suggestions = useMemo(
    () => suggestAlternatives(build, all, workloadId, hoursPerDay, 365, ratePerKwh),
    [build, all, workloadId, hoursPerDay, ratePerKwh],
  );

  return (
    <div className="mx-auto max-w-3xl p-4 md:p-8">
      <PageHeader
        title="Suggestions"
        lede={
          <>
            Lower-power alternatives that retain ≥90% of the relevant performance for{' '}
            <strong>{build.name}</strong>, priced at{' '}
            <span className="font-numeric tabular-nums">
              {currency.symbol}
              {ratePerKwh.toFixed(2)}/kWh
            </span>{' '}
            over {hoursPerDay.toFixed(1)} h/day. Suggestions are heuristic — verify benchmarks
            before swapping.
          </>
        }
      />
      <label className="mb-4 block max-w-sm">
        <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-gray-500">
          Performance for use case
        </span>
        <Select
          aria-label="Performance for use case"
          value={workloadId}
          options={workloads.map((w) => ({ value: w.id, label: w.name }))}
          onChange={(e) => setWorkloadId(e.target.value as WorkloadId)}
        />
        <span className="mt-1 block text-xs text-gray-500">
          Retention uses measured benchmarks for {workloadLabel(workloadId)} where both parts have
          them, otherwise the release-year estimate. Yearly savings use your scheduled hours/day
          and tariff; “Apply” swaps the part in your active build.
        </span>
      </label>
      {suggestions.length === 0 ? (
        <div className="text-gray-500 italic">
          No suggestions found for the current build — pick some components on the Calculator page
          first.
        </div>
      ) : (
        <div className="grid gap-3">
          {suggestions.map((s, i) => (
            <SuggestionCard
              key={`${s.component_id}-${s.alternative.id}-${i}`}
              s={s}
              currency={currency}
              onApply={(altId, slot) => setComponent(slot as never, altId)}
            />
          ))}
        </div>
      )}

      <p className="mt-4 text-sm">
        <Link to="/suggest" className="text-brand-text font-semibold underline underline-offset-2">
          Can&apos;t find a part in the catalog? Suggest it for inclusion →
        </Link>
      </p>
    </div>
  );
}
