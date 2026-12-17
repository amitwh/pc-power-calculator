import type { BuildConfig } from '@/types/build';
import { CALC_ENGINE_VERSION } from '@/lib/calc/version';
import {
  BASIS_LABEL,
  deviceCategoryLabel,
  makeReportId,
  type PdfReport,
} from './report';

/** RFC 4180 field escaping: quote fields containing commas, quotes or newlines. */
export function csvEscape(value: string | number | null | undefined): string {
  if (value == null) return '';
  const s = String(value);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function csvRow(cells: Array<string | number | null | undefined>): string {
  return cells.map(csvEscape).join(',');
}

/** ISO 8601 timestamp in IST (+05:30), e.g. "2026-12-17T14:45:00+05:30". */
export function istIsoTimestamp(now = new Date()): string {
  const d = new Date(now.getTime() + 5.5 * 3600 * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(
    d.getUTCHours(),
  )}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}+05:30`;
}

/**
 * Spreadsheet export: three labelled tables in one CSV (device breakdown,
 * energy & cost by use case, totals). CRLF line endings so Excel accepts it;
 * the download helper prepends the UTF-8 BOM.
 */
export function buildExportCsv(report: PdfReport): string {
  const cur = report.currency.code;
  const lines: string[] = [];

  lines.push(csvRow(['Build', report.buildName]));
  lines.push(csvRow(['Location', report.locationLabel]));
  lines.push(csvRow(['Tariff', report.tariffLabel]));
  lines.push(csvRow(['Currency', cur]));
  lines.push(csvRow(['Calculation engine', CALC_ENGINE_VERSION]));
  lines.push('');

  lines.push(csvRow(['Device breakdown']));
  lines.push(csvRow(['Device', 'Category', 'Quantity', 'Unit W', 'Total W', 'Power basis', 'Source']));
  for (const d of report.devices) {
    lines.push(
      csvRow([
        d.name,
        deviceCategoryLabel(d),
        d.qty,
        d.unitW ?? '',
        d.totalW,
        BASIS_LABEL[d.basis],
        d.source ?? '',
      ]),
    );
  }
  lines.push(csvRow(['Total component draw (W)', report.typicalComponentW]));
  lines.push('');

  lines.push(csvRow(['Energy and cost by use case']));
  lines.push(
    csvRow(['Use case', 'Hours/day', 'Days/week', 'Draw W', 'kWh/year', `Cost/year (${cur})`]),
  );
  for (const s of report.schedule) {
    lines.push(
      csvRow([s.name, s.hoursPerDay, s.daysPerWeek, s.drawW, s.kwhYear, s.costYear]),
    );
  }
  lines.push('');

  lines.push(csvRow(['Totals']));
  lines.push(csvRow(['Period', 'kWh', `Cost (${cur})`]));
  lines.push(csvRow(['Daily', report.totals.daily.kwh, report.totals.daily.cost]));
  lines.push(csvRow(['Monthly', report.totals.monthly.kwh, report.totals.monthly.cost]));
  lines.push(csvRow(['Yearly', report.totals.yearly.kwh, report.totals.yearly.cost]));

  return `${lines.join('\r\n')}\r\n`;
}

/**
 * Machine-readable export: the full report plus the build configuration that
 * produced it, so a report can be recomputed or imported later.
 */
export function buildExportJson(
  report: PdfReport,
  build: BuildConfig,
  meta: { now?: Date } = {},
): string {
  const now = meta.now ?? new Date();
  return `${JSON.stringify(
    {
      schema: 1,
      exportedAt: istIsoTimestamp(now),
      calcEngineVersion: CALC_ENGINE_VERSION,
      reportId: makeReportId(report.buildName, now),
      build,
      report,
    },
    null,
    2,
  )}\n`;
}

function downloadText(text: string, filename: string, mime: string): void {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Same async-revoke rule as the HTML export: revoking in the same tick can
  // cancel the download before the browser reads the blob.
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

export function downloadExportCsv(csv: string, filename: string): void {
  // BOM makes Excel read non-ASCII build names and the currency symbols as UTF-8.
  downloadText(`\uFEFF${csv}`, filename, 'text/csv;charset=utf-8');
}

export function downloadExportJson(json: string, filename: string): void {
  downloadText(json, filename, 'application/json;charset=utf-8');
}
