/// <reference types="vitest/globals" />
import { describe, expect, test } from 'vitest';
import {
  buildExportCsv,
  buildExportJson,
  csvEscape,
  istIsoTimestamp,
} from '@/lib/export/csv';
import { reportFileName, type PdfReport } from '@/lib/export/report';
import { findCurrency } from '@/lib/data/currencies';
import { CALC_ENGINE_VERSION } from '@/lib/calc/version';
import type { BuildConfig } from '@/types/build';

const report: PdfReport = {
  buildName: 'Dev, "Rig"',
  locationLabel: 'Kerala, India',
  tariffLabel: 'Manual override — 7.50 INR/kWh',
  currency: findCurrency('INR')!,
  devices: [
    {
      name: 'AMD Ryzen 7 7800X3D',
      category: 'cpu',
      qty: 1,
      unitW: 120,
      totalW: 120,
      basis: 'rated',
      source: 'amd.com',
    },
    {
      name: 'Generic Case fans ×2',
      category: 'peripheral',
      qty: 2,
      unitW: 2,
      totalW: 4,
      basis: 'estimated',
    },
  ],
  typicalComponentW: 124,
  idleWallW: 45,
  psu: {
    name: 'Seasonic Focus 750W',
    ratedW: 750,
    certification: '80 PLUS Gold',
    efficiencyAtLoad: 0.9,
    recommendedW: 550,
    peakComponentW: 124,
    peakWallW: 138,
  },
  schedule: [
    { name: 'Gaming (1080p)', hoursPerDay: 3, daysPerWeek: 7, drawW: 400, kwhYear: 438, costYear: 3285.5 },
  ],
  totals: {
    daily: { kwh: 1.2, cost: 9 },
    monthly: { kwh: 36.53, cost: 273.98 },
    yearly: { kwh: 438, cost: 3285.5 },
  },
};

const build: BuildConfig = {
  id: 'b1',
  name: 'Dev, "Rig"',
  components: { cpu: 'cpu-amd-ryzen-7-7800x3d' },
  tdpOverrides: {},
  schedule: [{ workload_id: 'gaming_1080p', hours_per_day: 3 }],
  location: { country_iso2: 'IN' },
};

describe('csvEscape', () => {
  test('leaves plain values untouched', () => {
    expect(csvEscape('AMD Ryzen 7')).toBe('AMD Ryzen 7');
    expect(csvEscape(120)).toBe('120');
    expect(csvEscape(null)).toBe('');
    expect(csvEscape(undefined)).toBe('');
  });

  test('quotes commas, quotes and newlines per RFC 4180', () => {
    expect(csvEscape('a,b')).toBe('"a,b"');
    expect(csvEscape('say "hi"')).toBe('"say ""hi"""');
    expect(csvEscape('line1\nline2')).toBe('"line1\nline2"');
    expect(csvEscape('cr\r\nlf')).toBe('"cr\r\nlf"');
  });
});

describe('buildExportCsv', () => {
  const csv = buildExportCsv(report);
  const lines = csv.split('\r\n');

  test('uses CRLF and ends with a newline', () => {
    expect(csv.endsWith('\r\n')).toBe(true);
    expect(csv.startsWith('\uFEFF')).toBe(false);
  });

  test('contains build metadata sections and totals', () => {
    expect(lines).toContain('Build,"Dev, ""Rig"""');
    expect(lines).toContain('Device breakdown');
    expect(lines).toContain('Energy and cost by use case');
    expect(lines).toContain('Totals');
    expect(lines).toContain('Yearly,438,3285.5');
    expect(lines).toContain('Calculation engine,' + CALC_ENGINE_VERSION);
  });

  test('escapes device names and prints category/basis labels', () => {
    expect(lines).toContain('Generic Case fans ×2,Case fan,2,2,4,Estimated,');
    expect(lines).toContain('AMD Ryzen 7 7800X3D,CPU,1,120,120,Rated,amd.com');
    expect(lines).toContain('Gaming (1080p),3,7,400,438,3285.5');
  });
});

describe('buildExportJson', () => {
  test('returns indented JSON with schema, IST timestamp, engine version, build and report', () => {
    const json = buildExportJson(report, build, { now: new Date('2026-12-17T09:15:00Z') });
    const parsed = JSON.parse(json);
    expect(parsed.schema).toBe(1);
    expect(parsed.exportedAt).toBe('2026-12-17T14:45:00+05:30');
    expect(parsed.calcEngineVersion).toBe(CALC_ENGINE_VERSION);
    expect(parsed.reportId).toMatch(/^PCP-20261217-/);
    expect(parsed.build).toEqual(build);
    expect(parsed.report.buildName).toBe(report.buildName);
    expect(parsed.report.totals.yearly).toEqual(report.totals.yearly);
  });
});

describe('istIsoTimestamp', () => {
  test('formats IST with +05:30 offset', () => {
    expect(istIsoTimestamp(new Date('2026-12-17T00:02:32Z'))).toBe('2026-12-17T05:32:32+05:30');
  });
});

describe('reportFileName', () => {
  test('supports csv and json extensions', () => {
    const now = new Date('2026-12-17T09:15:00Z');
    expect(reportFileName(report, 'csv', now)).toMatch(/\.csv$/);
    expect(reportFileName(report, 'json', now)).toMatch(/\.json$/);
  });
});
