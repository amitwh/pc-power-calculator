import { lazy, Suspense, useMemo } from 'react';
import { useCalc } from '@/hooks/useCalc';
import { buildRadar } from '@/lib/calc/radar';
import { hasSelectedParts } from '@/lib/build/hasSelectedParts';
import { Card, CardTitle } from '@/components/ui/Card';
import { DeferInView } from '@/components/ui/DeferInView';

const PerformanceRadar = lazy(() =>
  import('@/components/charts/PerformanceRadar').then((m) => ({ default: m.PerformanceRadar })),
);

/** Six-axis performance profile for the active build. */
export function RadarCard() {
  const { build } = useCalc();
  const axes = useMemo(() => buildRadar(build), [build]);

  if (!hasSelectedParts(build)) return null;

  return (
    <Card>
      <CardTitle className="text-base">Performance radar</CardTitle>
      <p className="text-xs text-gray-500 -mt-1 mb-1">
        Six 0–100 scores from the selected parts’ published specs and your schedule; higher is
        better. CPU, GPU, Memory and Storage score each part against fixed vendor-spec
        references, Power rewards lower draw, and Utility weights the parts for your scheduled
        use cases.
      </p>

      <DeferInView placeholder={<div className="h-[320px]" aria-hidden />}>
        <Suspense
          fallback={
            <div className="h-[320px] flex items-center justify-center text-sm text-gray-600 dark:text-gray-400">
              Loading chart...
            </div>
          }
        >
          <PerformanceRadar
            axes={axes.map((a) => a.label)}
            series={[{ name: 'Score', values: axes.map((a) => a.score) }]}
          />
        </Suspense>
      </DeferInView>

      <table className="mt-3 w-full text-xs">
        <caption className="sr-only">Performance radar scores and their basis</caption>
        <thead>
          <tr className="border-b border-gray-200 text-left text-[10px] uppercase tracking-wide text-gray-500 dark:border-gray-800">
            <th scope="col" className="py-1 pr-3 font-semibold">Metric</th>
            <th scope="col" className="py-1 pr-3 text-right font-semibold">Score</th>
            <th scope="col" className="py-1 font-semibold">Basis</th>
          </tr>
        </thead>
        <tbody>
          {axes.map((axis) => (
            <tr
              key={axis.key}
              className="border-b border-gray-100 last:border-b-0 dark:border-gray-800"
            >
              <th scope="row" className="py-1.5 pr-3 text-left align-top font-medium whitespace-nowrap">
                {axis.label}
              </th>
              <td className="py-1.5 pr-3 text-right align-top font-numeric tabular-nums whitespace-nowrap">
                {axis.score}/100
              </td>
              <td className="py-1.5 align-top break-words text-gray-600 dark:text-gray-400">
                {axis.raw}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}
