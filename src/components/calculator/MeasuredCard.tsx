import { useRef, useState } from 'react';
import { useBuildStore } from '@/store/buildStore';
import { useCalc } from '@/hooks/useCalc';
import { Card } from '@/components/ui/Card';
import { HelpTip } from '@/components/ui/HelpTip';
import { psuEfficiency } from '@/lib/calc/psu';
import { analyzeMeasuredCsv, type MeasuredCsvResult } from '@/lib/import/measuredCsv';

/** −12% / +8% / "on the nose" */
function deltaLabel(measured: number, predicted: number): string {
  if (predicted <= 0) return '—';
  const pct = ((measured - predicted) / predicted) * 100;
  const rounded = Math.round(Math.abs(pct));
  if (rounded <= 5) return 'within 5%';
  return `${rounded}% ${pct > 0 ? 'higher' : 'lower'}`;
}

function Reading({
  id,
  label,
  hint,
  value,
  predicted,
  onChange,
}: {
  id: string;
  label: string;
  hint: string;
  value: number | null | undefined;
  predicted: number;
  onChange: (v: number | null) => void;
}) {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-xs font-semibold uppercase tracking-wide text-gray-500">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          type="number"
          inputMode="decimal"
          min={0}
          step={1}
          value={value ?? ''}
          placeholder={String(Math.round(predicted))}
          title={hint}
          onChange={(e) => {
            const raw = e.target.value.trim();
            onChange(raw === '' ? null : Number(raw));
          }}
          className="min-h-9 w-full rounded-8 border border-gray-300 bg-white pl-2 pr-7 font-numeric text-sm tabular-nums dark:border-gray-700 dark:bg-gray-900"
        />
        <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-xs text-gray-500">
          W
        </span>
      </div>
      <p className="mt-1 text-[11px] leading-tight text-gray-500">{hint}</p>
      <p className="mt-0.5 text-[11px] leading-tight text-gray-500">
        model {Math.round(predicted)} W
        {value != null && value > 0 ? ` · ${deltaLabel(value, predicted)}` : ''}
      </p>
    </div>
  );
}

/**
 * "How accurate is this?" — the owner's own wall readings against the model.
 *
 * Everything here is a prediction built from rated TDPs and a PSU efficiency
 * curve; a smart-plug reading is ground truth. Showing the gap is more useful
 * than hiding it, and it is the only honest way to claim accuracy.
 */
export function MeasuredCard() {
  const { build, daily, idleDrawW, peakWallDrawW, psuRating, psuWattage, recommendedPsuW } = useCalc();
  const setMeasured = useBuildStore((s) => s.setMeasured);
  const fileRef = useRef<HTMLInputElement>(null);
  const [imported, setImported] = useState<MeasuredCsvResult | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [meterStart, setMeterStart] = useState('');
  const [meterEnd, setMeterEnd] = useState('');
  const [meterHours, setMeterHours] = useState('');

  const startKwh = meterStart.trim() === '' ? NaN : Number(meterStart);
  const endKwh = meterEnd.trim() === '' ? NaN : Number(meterEnd);
  const elapsedHours = meterHours.trim() === '' ? NaN : Number(meterHours);
  const meterFilled = Number.isFinite(startKwh) && Number.isFinite(endKwh) && Number.isFinite(elapsedHours);
  const meterValid = meterFilled && endKwh > startKwh && elapsedHours > 0;
  const meterAvgW = meterValid ? ((endKwh - startKwh) * 1000) / elapsedHours : null;

  async function onCsvFile(file: File | undefined) {
    if (!file) return;
    setImportError(null);
    setImported(null);
    try {
      const parsed = analyzeMeasuredCsv(await file.text());
      if (!parsed.ok) {
        setImportError(parsed.error);
        return;
      }
      setImported(parsed);
    } catch {
      setImportError('Could not read that file. Please choose a CSV file.');
    }
  }

  function applyImported() {
    if (!imported) return;
    setMeasured({ idle_w: imported.idle_w, load_w: imported.load_w, avg_w: imported.avg_w });
    setImported(null);
    if (fileRef.current) fileRef.current.value = '';
  }

  function cancelImport() {
    setImported(null);
    setImportError(null);
    if (fileRef.current) fileRef.current.value = '';
  }

  // Predicted wall figures for the three things a meter can actually measure.
  // Idle comes from the machine, not the schedule, so it reads the same even
  // when no idle hours are booked.
  const predictedIdle = idleDrawW;
  // The model average over a whole day, so it compares with "average W".
  const predictedAvg = daily.kwh > 0 ? (daily.kwh * 1000) / 24 : 0;

  const measured = build.measured ?? {};
  const loadPct = psuWattage ? (peakWallDrawW / psuWattage) * 100 : 50;
  const eff = psuEfficiency(psuRating ?? 'none', Math.min(100, Math.max(10, loadPct)));

  return (
    <Card>
      <div className="flex items-baseline justify-between gap-2">
        <span className="flex items-center gap-1">
          <h2 className="font-display text-base font-bold">How accurate is this?</h2>
          <HelpTip
            align="center"
            label="About measured readings"
            text="Enter wall (AC) readings from a smart plug to see how far the model is off. They are saved with the build and shown in exports, but they do not replace the model in the kWh/cost calculation."
          />
        </span>
        <span className="text-xs text-gray-500">your meter</span>
      </div>
      <p className="mt-1 text-xs text-gray-500">
        The estimate is a model of the machine. Enter a smart-plug reading (at the wall) to see how
        far off it is — hours you have not booked count as powered off. These readings are for
        comparison only; the cost figures above still come from the model.
      </p>

      <div className="mt-3 grid grid-cols-3 gap-2">
        <Reading
          id="measured-idle"
          label="Idle"
          hint="Wall draw while the PC is on but idle — nothing running, screen asleep"
          value={measured.idle_w}
          predicted={predictedIdle}
          onChange={(v) => setMeasured({ idle_w: v })}
        />
        <Reading
          id="measured-load"
          label="Full load"
          hint="Sustained wall draw during a heavy workload or benchmark"
          value={measured.load_w}
          predicted={peakWallDrawW}
          onChange={(v) => setMeasured({ load_w: v })}
        />
        <Reading
          id="measured-avg"
          label="Average"
          hint="Wall draw averaged across all 24 hours of a day, including hours the PC is off"
          value={measured.avg_w}
          predicted={predictedAvg}
          onChange={(v) => setMeasured({ avg_w: v })}
        />
      </div>

      <div className="mt-3 rounded-8 border border-gray-200 p-2 dark:border-gray-800">
        <p className="text-xs font-semibold text-gray-700 dark:text-gray-200">
          Wall meter reading in kWh → Average W
        </p>
        <p className="mt-0.5 text-[11px] leading-snug text-gray-500">
          (End kWh − start kWh) × 1,000 ÷ elapsed hours. Include the hours the PC was off for a
          full-day average — e.g. 3.36 kWh over 168 h = 20 W.
        </p>
        <div className="mt-2 grid grid-cols-3 gap-2">
          <div>
            <label htmlFor="meter-start-kwh" className="mb-1 block text-[11px] font-semibold text-gray-600 dark:text-gray-300">
              Start (kWh)
            </label>
            <input
              id="meter-start-kwh"
              type="number"
              inputMode="decimal"
              min={0}
              step="0.01"
              value={meterStart}
              onChange={(e) => setMeterStart(e.target.value)}
              className="min-h-9 w-full rounded-8 border border-gray-300 bg-white px-2 font-numeric text-sm tabular-nums dark:border-gray-700 dark:bg-gray-900"
            />
          </div>
          <div>
            <label htmlFor="meter-end-kwh" className="mb-1 block text-[11px] font-semibold text-gray-600 dark:text-gray-300">
              End (kWh)
            </label>
            <input
              id="meter-end-kwh"
              type="number"
              inputMode="decimal"
              min={0}
              step="0.01"
              value={meterEnd}
              onChange={(e) => setMeterEnd(e.target.value)}
              className="min-h-9 w-full rounded-8 border border-gray-300 bg-white px-2 font-numeric text-sm tabular-nums dark:border-gray-700 dark:bg-gray-900"
            />
          </div>
          <div>
            <label htmlFor="meter-hours" className="mb-1 block text-[11px] font-semibold text-gray-600 dark:text-gray-300">
              Elapsed hours
            </label>
            <input
              id="meter-hours"
              type="number"
              inputMode="decimal"
              min={0}
              step="1"
              value={meterHours}
              onChange={(e) => setMeterHours(e.target.value)}
              className="min-h-9 w-full rounded-8 border border-gray-300 bg-white px-2 font-numeric text-sm tabular-nums dark:border-gray-700 dark:bg-gray-900"
            />
          </div>
        </div>
        {meterFilled && !meterValid && (
          <p role="alert" className="mt-2 text-[11px] font-semibold text-danger">
            End kWh must be above start kWh, and elapsed hours must be greater than 0.
          </p>
        )}
        {meterAvgW != null && (
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-gray-700 dark:text-gray-200">
              Average draw: <span className="font-numeric font-semibold">{Number(meterAvgW.toFixed(1))} W</span>
            </p>
            <button
              type="button"
              onClick={() => setMeasured({ avg_w: Math.round(meterAvgW * 10) / 10 })}
              className="rounded-8 border border-gray-300 px-2.5 py-1 text-xs font-semibold text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
            >
              Use as Average
            </button>
          </div>
        )}
      </div>

      <div className="mt-3 border-t border-gray-100 pt-2 dark:border-gray-800">
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex cursor-pointer items-center rounded-8 border border-gray-300 px-2.5 py-1 text-xs font-semibold text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800">
            Import smart-plug CSV
            <input
              ref={fileRef}
              type="file"
              accept=".csv,text/csv,text/plain"
              className="sr-only"
              aria-label="Import smart-plug CSV"
              onChange={(e) => void onCsvFile(e.target.files?.[0])}
            />
          </label>
          <span className="text-[11px] text-gray-500">
            One watt reading per row, optionally with a timestamp column.
          </span>
        </div>
        {importError && (
          <p role="alert" className="mt-2 text-xs font-semibold text-danger">
            {importError}
          </p>
        )}
        {imported && (
          <div className="mt-2 rounded-8 border border-gray-200 p-2 text-xs dark:border-gray-800">
            <p className="font-semibold text-gray-700 dark:text-gray-200">
              {imported.samples} sample{imported.samples === 1 ? '' : 's'} — idle {imported.idle_w} W
              · average {imported.avg_w} W · full load {imported.load_w} W
              {imported.skipped > 0 ? ` · ${imported.skipped} row(s) skipped` : ''}
            </p>
            <p className="mt-1 text-[11px] text-gray-500">
              Idle is the lowest sample, full load the highest, average the mean of all readings.
            </p>
            <div className="mt-2 flex gap-2">
              <button
                type="button"
                onClick={applyImported}
                className="rounded-8 bg-brand px-2.5 py-1 font-semibold text-white hover:bg-brand-dark"
              >
                Apply readings
              </button>
              <button
                type="button"
                onClick={cancelImport}
                className="rounded-8 border border-gray-300 px-2.5 py-1 font-semibold text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Where the loss between DC and AC comes from — the part most
          calculators skip, and the reason a "450 W" PSU is not 450 W at the wall. */}
      <p className="mt-3 border-t border-gray-100 pt-2 text-[11px] leading-relaxed text-gray-500 dark:border-gray-800">
        Component draw becomes wall draw through your PSU's 80 PLUS curve —{' '}
        <strong className="font-semibold text-gray-600 dark:text-gray-300">
          {Math.round(eff * 100)}% efficient
        </strong>{' '}
        at this load, so about {Math.round(peakWallDrawW * (1 - eff))} W of the peak is PSU loss
        rather than computing. A {recommendedPsuW} W unit is the safe size for this machine.
      </p>
    </Card>
  );
}
