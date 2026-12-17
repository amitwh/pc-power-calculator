import { useState } from 'react';
import { useCalc } from '@/hooks/useCalc';
import { Card, CardTitle } from '@/components/ui/Card';
import { psuAdvisories, type AdvisoryStatus } from '@/lib/calc/psuAdvisory';
import { upsRuntimeMinutes, upsSizing, type UpsLoadStatus } from '@/lib/calc/ups';
import { hasSelectedParts } from '@/lib/build/hasSelectedParts';

const STATUS_TEXT: Record<AdvisoryStatus, string> = {
  ok: 'OK',
  info: 'Check',
  warn: 'Fix',
};

const STATUS_CLASS: Record<AdvisoryStatus, string> = {
  ok: 'bg-success/10 text-success',
  info: 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300',
  warn: 'bg-danger/10 text-danger',
};

const UPS_STATUS_TEXT: Record<UpsLoadStatus, string> = {
  ok: 'OK',
  warn: 'Low margin',
  over: 'Overloaded',
};

function formatRuntime(minutes: number): string {
  if (minutes >= 60) return `${(minutes / 60).toFixed(1)} h`;
  return `${Math.max(1, Math.round(minutes))} min`;
}

/** PSU headroom/connector advisories and UPS sizing + runtime estimate. */
export function PowerChecks() {
  const {
    build,
    rawComponents,
    peakComponentDrawW,
    peakWallDrawW,
    idleDrawW,
    recommendedPsuW,
    psuWattage,
  } = useCalc();
  const [batteryWh, setBatteryWh] = useState('');

  const psu = rawComponents.find((c) => c.category === 'psu');
  const ups = rawComponents.find((c) => c.category === 'ups');
  if (!hasSelectedParts(build) || (!psu && !ups)) return null;

  const advisories = psuAdvisories({
    components: rawComponents,
    psuWattageW: psuWattage,
    peakComponentDrawW,
    recommendedPsuW,
  });
  const sizing = ups ? upsSizing(peakWallDrawW, ups.specs) : null;
  const wh = Number(batteryWh);
  const usableBattery = batteryWh.trim() !== '' && Number.isFinite(wh) && wh > 0;
  const runtimePeak = usableBattery ? upsRuntimeMinutes(peakWallDrawW, wh) : null;
  const runtimeIdle = usableBattery ? upsRuntimeMinutes(idleDrawW, wh) : null;

  return (
    <Card>
      <CardTitle className="text-base">Power supply &amp; UPS checks</CardTitle>
      <p className="text-xs text-gray-500 -mt-1 mb-2">
        Headroom, connector and runtime advisories for the selected supply hardware. OK = within
        80% of rated load; Check = guidance to verify; Fix = undersized or low headroom. Connector
        lines are advice, not catalog-verified inventories — always check the PSU label and GPU
        spec sheet.
      </p>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <section aria-label="PSU advisories">
          <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-gray-500">
            Power supply
          </h3>
          <ul className="space-y-1.5">
            {advisories.map((a) => (
              <li key={a.id} className="flex items-start gap-2 text-xs leading-snug">
                <span
                  className={`mt-0.5 shrink-0 rounded-4 px-1.5 py-0.5 text-[10px] font-bold uppercase ${STATUS_CLASS[a.status]}`}
                >
                  {STATUS_TEXT[a.status]}
                </span>
                <span>
                  <strong className="font-semibold text-gray-800 dark:text-gray-100">{a.label}.</strong>{' '}
                  <span className="text-gray-600 dark:text-gray-400">{a.detail}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section aria-label="UPS sizing and runtime">
          <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-gray-500">
            UPS
          </h3>
          {ups && sizing ? (
            <div className="space-y-2 text-xs leading-snug">
              <p className="text-gray-600 dark:text-gray-400">
                <strong className="font-semibold text-gray-800 dark:text-gray-100">
                  {ups.brand} {ups.model}
                </strong>{' '}
                — peak wall draw {Math.round(peakWallDrawW)} W is {Math.round(sizing.loadPct)}% of
                its {sizing.capacityW} W rating
                {sizing.capacityVa ? ` (${sizing.capacityVa} VA)` : ''}.{' '}
                <span
                  className={
                    sizing.status === 'ok'
                      ? 'font-semibold text-success'
                      : 'font-semibold text-danger'
                  }
                >
                  {UPS_STATUS_TEXT[sizing.status]}
                </span>
                .
              </p>
              {sizing.status === 'over' && (
                <p role="alert" className="text-danger">
                  The peak draw exceeds this UPS&apos;s rated output — choose a larger unit.
                </p>
              )}
              <div>
                <label
                  htmlFor="ups-battery-wh"
                  className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-gray-500"
                >
                  Battery capacity (Wh)
                </label>
                <input
                  id="ups-battery-wh"
                  type="number"
                  min={0}
                  step={1}
                  value={batteryWh}
                  onChange={(e) => setBatteryWh(e.target.value)}
                  placeholder="e.g. 84"
                  className="min-h-9 w-full rounded-8 border border-gray-300 bg-white px-2 font-numeric text-sm tabular-nums dark:border-gray-700 dark:bg-gray-900"
                />
                <p className="mt-1 text-[11px] text-gray-500">
                  From the battery label: Ah × V (e.g. 12 V × 7 Ah = 84 Wh). Assumes 80% usable
                  depth and 90% inverter efficiency.
                </p>
              </div>
              {runtimePeak != null && runtimeIdle != null && (
                <p className="text-gray-700 dark:text-gray-200">
                  Estimated runtime: <strong>{formatRuntime(runtimeIdle)}</strong> at idle (
                  {Math.round(idleDrawW)} W) · <strong>{formatRuntime(runtimePeak)}</strong> at
                  peak ({Math.round(peakWallDrawW)} W).
                </p>
              )}
            </div>
          ) : (
            <p className="text-xs text-gray-500">
              {ups
                ? 'The selected UPS has no rated output wattage in the catalog, so sizing and runtime cannot be estimated.'
                : 'Select a UPS in the build to check its load margin and estimate battery runtime.'}
            </p>
          )}
        </section>
      </div>
    </Card>
  );
}
