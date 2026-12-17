/// <reference types="vitest/globals" />
import { describe, expect, test } from 'vitest';
import { analyzeMeasuredCsv } from '@/lib/import/measuredCsv';

describe('analyzeMeasuredCsv', () => {
  test('parses a single column of watts and computes min/mean/max', () => {
    const r = analyzeMeasuredCsv('120\n150\n180\n150\n');
    expect(r).toEqual({ ok: true, samples: 4, idle_w: 120, load_w: 180, avg_w: 150, skipped: 0 });
  });

  test('skips a header row, blank lines and comments', () => {
    const r = analyzeMeasuredCsv('# plug export\nwatts\n\n120.5\n130\n');
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.samples).toBe(2);
      expect(r.idle_w).toBe(120.5);
      expect(r.load_w).toBe(130);
      expect(r.avg_w).toBe(125.3);
      expect(r.skipped).toBe(0);
    }
  });

  test('uses the last numeric cell in timestamp,watts rows', () => {
    const csv = 'timestamp,power_w\r\n2026-12-17T10:00:00+05:30,95\r\n2026-12-17T10:01:00+05:30,210\r\n';
    const r = analyzeMeasuredCsv(csv);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.samples).toBe(2);
      expect(r.idle_w).toBe(95);
      expect(r.load_w).toBe(210);
      expect(r.avg_w).toBe(152.5);
    }
  });

  test('accepts quoted CSV fields and unit suffixes', () => {
    const r = analyzeMeasuredCsv('"time","watts"\n"2026-12-17, 10:00","120 W"\n"2026-12-17, 10:05",165\n');
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.samples).toBe(2);
      expect(r.idle_w).toBe(120);
      expect(r.load_w).toBe(165);
    }
  });

  test('skips unparseable and out-of-range rows and reports the count', () => {
    const r = analyzeMeasuredCsv('watts\n100\nnot-a-number\n-5\n200000\n200\n');
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.samples).toBe(2);
      expect(r.skipped).toBe(3);
      expect(r.idle_w).toBe(100);
      expect(r.load_w).toBe(200);
    }
  });

  test('strips a UTF-8 BOM and handles CRLF', () => {
    const r = analyzeMeasuredCsv('\uFEFFwatts\r\n100\r\n120\r\n');
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.samples).toBe(2);
  });

  test('returns a clear error when no readings are present', () => {
    const r = analyzeMeasuredCsv('just a header\nmore text\n');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/No watt readings/i);
  });

  test('returns an error for empty input', () => {
    const r = analyzeMeasuredCsv('   \n');
    expect(r.ok).toBe(false);
  });
});
