import { lazy, Suspense, useMemo } from 'react';
import type { BuildConfig } from '@/types/build';
import { buildRadar } from '@/lib/calc/radar';
import { hasSelectedParts } from '@/lib/build/hasSelectedParts';
import { Card, CardTitle } from '@/components/ui/Card';
import { DeferInView } from '@/components/ui/DeferInView';

const PerformanceRadar = lazy(() =>
  import('@/components/charts/PerformanceRadar').then((m) => ({ default: m.PerformanceRadar })),
);

const COMPARE_COLORS = ['#e5461f', '#0b6f96'];

interface Props {
  builds: BuildConfig[];
}

/** Overlaid performance profiles for systems A and B. */
export function CompareRadarCard({ builds }: Props) {
  const a = builds[0];
  const b = builds[1];
  const radarA = useMemo(() => (a ? buildRadar(a) : []), [a]);
  const radarB = useMemo(() => (b ? buildRadar(b) : []), [b]);

  if (builds.length < 2 || !a || !b) return null;
  if (!hasSelectedParts(a) && !hasSelectedParts(b)) return null;

  const axes = radarA.map((axis) => axis.label);
  const series = [
    { name: `A · ${a.name}`, values: radarA.map((axis) => axis.score) },
    { name: `B · ${b.name}`, values: radarB.map((axis) => axis.score) },
  ];

  return (
    <Card>
      <CardTitle className="text-base">Performance radar</CardTitle>
      <p className="text-xs text-gray-500 -mt-1 mb-1">
        Both systems are scored 0–100 on the same fixed scales from each part’s published specs
        and its schedule. Higher is better; Power rewards lower draw and Utility weights the
        parts for the scheduled use cases.
      </p>

      <DeferInView placeholder={<div className="h-[320px]" aria-hidden />}>
        <Suspense
          fallback={
            <div className="h-[320px] flex items-center justify-center text-sm text-gray-600 dark:text-gray-400">
              Loading chart...
            </div>
          }
        >
          <PerformanceRadar axes={axes} series={series} colors={COMPARE_COLORS} />
        </Suspense>
      </DeferInView>

      <table className="mt-3 w-full text-xs">
        <caption className="sr-only">Performance radar scores for both systems</caption>
        <thead>
          <tr className="border-b border-gray-200 text-left text-[10px] uppercase tracking-wide text-gray-500 dark:border-gray-800">
            <th scope="col" className="py-1 pr-3 font-semibold">Metric</th>
            <th scope="col" className="py-1 pr-3 font-semibold break-words">A · {a.name}</th>
            <th scope="col" className="py-1 font-semibold break-words">B · {b.name}</th>
          </tr>
        </thead>
        <tbody>
          {radarA.map((axisA, i) => {
            const axisB = radarB[i];
            return (
              <tr
                key={axisA.key}
                className="border-b border-gray-100 last:border-b-0 dark:border-gray-800"
              >
                <th
                  scope="row"
                  className="py-1.5 pr-3 text-left align-top font-medium whitespace-nowrap"
                >
                  {axisA.label}
                </th>
                <td className="py-1.5 pr-3 align-top">
                  <span className="block font-numeric tabular-nums whitespace-nowrap">
                    {axisA.score}/100
                  </span>
                  <span className="block break-words text-[11px] text-gray-500 dark:text-gray-400">
                    {axisA.raw}
                  </span>
                </td>
                <td className="py-1.5 align-top">
                  <span className="block font-numeric tabular-nums whitespace-nowrap">
                    {axisB.score}/100
                  </span>
                  <span className="block break-words text-[11px] text-gray-500 dark:text-gray-400">
                    {axisB.raw}
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Card>
  );
}
