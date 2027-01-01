import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { useCalc } from '@/hooks/useCalc';
import { buildExportHtml, downloadExportHtml } from '@/lib/export';
import { buildExportCsv, buildExportJson, downloadExportCsv, downloadExportJson } from '@/lib/export';
import {
  basisFor,
  certificationLabel,
  reportFileName,
  type PdfDeviceRow,
  type PdfReport,
  type PdfScheduleRow,
} from '@/lib/export/report';
import { loadBrandLogo, loadBrandWatermark, makeQrDataUrl } from '@/lib/export/brandAssets';
import { buildPermalinkUrl } from '@/lib/share/buildLink';
import { useBuildStore } from '@/store/buildStore';
import { listCountries, listSubdivisions, resolveLocationTariff, tariffsLastUpdated, tariffProvenance } from '@/lib/data/tariffs';
import { workloadLabel } from '@/lib/data/workloads';
import { computeCost } from '@/lib/calc/cost';
import { convertBuildAmount } from '@/lib/calc/displayCurrency';
import { getBundledFxSnapshot } from '@/lib/data/fx';
import { findComponent } from '@/lib/data/components';
import { psuEfficiency } from '@/lib/calc/psu';
import { suggestCategory } from '@/lib/calc/classify';
import { CATEGORY_LABEL } from '@/lib/buildCategory';
import { getConsent } from '@/lib/analytics/consent';
import { event } from '@/lib/analytics/gtag';

/** "Kerala, India" from ISO codes (falls back to the bare codes). */
function locationLabel(countryIso2: string, subdivision?: string): string {
  const country = listCountries().find((c) => c.iso2 === countryIso2)?.name ?? countryIso2;
  if (!subdivision) return country;
  const sub = listSubdivisions(countryIso2).find((s) => s.code === subdivision)?.name ?? subdivision;
  return `${sub}, ${country}`;
}

export function ExportMenu({
  className = 'flex gap-1.5 flex-nowrap shrink-0',
}: {
  className?: string;
}) {
  // useCalc() already resolves the active build (multi-system store),
  // pre-computes daily / monthly / yearly totals, and resolves the display
  // currency (explicit override, else the build location's tariff currency).
  const { build, components, rawComponents, upsEfficiency, daily, monthly, yearly, peakWallDrawW, idleDrawW, recommendedPsuW, psuWattage, psuRating, totalEffectiveTdpW, currency } = useCalc();
  const [generating, setGenerating] = useState(false);

  // GA4 export tracking — gated by Consent Mode v2 so denied users keep full
  // export functionality and only opted-in users contribute to the event count.
  const trackExport = (format: 'pdf' | 'html' | 'csv' | 'json') => {
    if (getConsent() === 'granted') event('export_format', { format });
  };

  /**
   * Build the one report object both exports render. Keeping it in one place
   * means the PDF and the HTML file can never disagree about a figure or a
   * section.
   */
  const makeReport = (): PdfReport => {
    // Distinct devices with unit counts (useCalc repeats each unit).
    const byId = new Map<string, PdfDeviceRow>();
    for (const c of components) {
      const row = byId.get(c.id) ?? {
        name: `${c.brand} ${c.model}`,
        category: c.category,
        qty: 0,
        unitW: c.effective_tdp_w,
        totalW: 0,
        basis: basisFor(findComponent(c.id)?.source),
        source: findComponent(c.id)?.source,
      };
      row.qty += 1;
      row.totalW = row.unitW != null ? row.unitW * row.qty : 0;
      byId.set(c.id, row);
    }

    const schedule: PdfScheduleRow[] = (yearly.perWorkload ?? []).map((r) => ({
      name: workloadLabel(r.workload_id),
      hoursPerDay: r.hours_per_day,
      daysPerWeek: build.schedule.find((s) => s.workload_id === r.workload_id)?.days_per_week ?? 7,
      drawW: r.draw_w,
      kwhYear: r.kwh,
      costYear: r.cost,
    }));

    const manualRate = build.location.manual_rate_override;
    const { rate, taxes } = resolveLocationTariff(
      build.location.country_iso2,
      build.location.subdivision_code,
    );
    const bundledRate = computeCost(200, rate, taxes).total / 200;
    const shownRate = manualRate ?? convertBuildAmount(build, currency, bundledRate, getBundledFxSnapshot());
    const tariffLabel = manualRate != null
      ? `Manual override — ${manualRate.toFixed(2)} ${currency.code}/kWh`
      : `≈ ${shownRate.toFixed(2)} ${currency.code}/kWh incl. ${taxes.map((t) => t.name).join(' + ') || 'no regional taxes'}`;

    const psuName =
      components.find((c) => c.category === 'psu')?.model ?? null;
    // Efficiency at the machine's own operating load, not a nominal 90%.
    const loadPct =
      psuWattage && psuWattage > 0 ? (totalEffectiveTdpW / psuWattage) * 100 : 50;
    const efficiencyAtLoad = psuRating
      ? psuEfficiency(psuRating, Math.min(100, Math.max(10, loadPct)))
      : null;

    const prov = tariffProvenance(build.location.country_iso2);
    return {
      buildName: build.name,
      buildCategory: build.category,
      locationLabel: locationLabel(build.location.country_iso2, build.location.subdivision_code),
      tariffLabel,
      currency,
      devices: [...byId.values()],
      typicalComponentW: totalEffectiveTdpW,
      idleWallW: idleDrawW,
      psu: {
        name: psuName,
        ratedW: psuWattage,
        certification: certificationLabel(psuRating),
        efficiencyAtLoad,
        recommendedW: recommendedPsuW,
        peakComponentW: totalEffectiveTdpW,
        peakWallW: peakWallDrawW,
      },
      upsEfficiency,
      measured: build.measured,
      suggestedCategory: (() => {
        const guess = suggestCategory(build, rawComponents);
        return { label: CATEGORY_LABEL[guess.category], reason: guess.reason };
      })(),
      tariffVerifiedAt: prov.updated ?? tariffsLastUpdated(),
      tariffSource: prov.source,
      tariffEstimated: prov.estimated,
      // The oldest catalogued part is the weakest link in the build's data.
      catalogVerifiedAt: [...byId.keys()]
        .map((id) => findComponent(id)?.addedAt)
        .filter((d): d is string => Boolean(d))
        .sort()[0],
      schedule,
      totals: {
        daily: { kwh: daily.kwh, cost: daily.cost },
        monthly: { kwh: monthly.kwh, cost: monthly.cost },
        yearly: { kwh: yearly.kwh, cost: yearly.cost },
      },
    };
  };

  const onPdf = async () => {
    setGenerating(true);
    try {
      const report = makeReport();
      // The QR points at this build's own permalink, so the reader can open the
      // exact configuration the report describes.
      const shareUrl = buildPermalinkUrl(useBuildStore.getState().exportBuild());
      // The renderer is a heavy lazy chunk; the branding assets and QR are
      // browser-only. Load all three together, and let a missing logo/QR
      // degrade to a report without them rather than failing the export.
      const [{ exportPdf }, logoDataUrl, qrDataUrl, watermarkDataUrl] = await Promise.all([
        import('@/lib/export/pdf'),
        loadBrandLogo().catch(() => null),
        shareUrl ? makeQrDataUrl(shareUrl).catch(() => null) : Promise.resolve(null),
        loadBrandWatermark().catch(() => null),
      ]);
      await exportPdf(report, {
        shareUrl,
        qrDataUrl: qrDataUrl ?? undefined,
        logoDataUrl,
        watermarkDataUrl,
      });
      trackExport('pdf');
    } finally {
      setGenerating(false);
    }
  };

  const onHtml = async () => {
    const report = makeReport();
    const logoDataUrl = await loadBrandLogo().catch(() => null);
    downloadExportHtml(buildExportHtml(report, build, logoDataUrl), reportFileName(report, 'html'));
    trackExport('html');
  };

  const onCsv = () => {
    const report = makeReport();
    downloadExportCsv(buildExportCsv(report), reportFileName(report, 'csv'));
    trackExport('csv');
  };

  const onJson = () => {
    const report = makeReport();
    downloadExportJson(buildExportJson(report, build), reportFileName(report, 'json'));
    trackExport('json');
  };

  return (
    <div className={className}>
      <Button
        size="sm"
        variant="ghost"
        onClick={onPdf}
        disabled={generating}
        aria-label="Export PDF"
        title="Download a printable PDF report"
        className="border border-gray-300 dark:border-gray-700"
      >
        {generating ? '…' : 'PDF'}
      </Button>
      <Button
        size="sm"
        variant="ghost"
        onClick={onHtml}
        aria-label="Export HTML"
        title="Download a standalone HTML report"
        className="border border-gray-300 dark:border-gray-700"
      >
        HTML
      </Button>
      <Button
        size="sm"
        variant="ghost"
        onClick={onCsv}
        aria-label="Export CSV"
        title="Download a spreadsheet (CSV)"
        className="border border-gray-300 dark:border-gray-700"
      >
        CSV
      </Button>
      <Button
        size="sm"
        variant="ghost"
        onClick={onJson}
        aria-label="Export JSON"
        title="Download the report data (JSON)"
        className="border border-gray-300 dark:border-gray-700"
      >
        JSON
      </Button>
    </div>
  );
}
