/**
 * Parse a smart-plug CSV export into the three wall readings the calculator
 * compares against its model.
 *
 * Accepted shapes (header row optional; blank lines and `#` comments ignored):
 *   120\n135\n...              one watt reading per row
 *   watts\n120\n135\n...      single column with a header
 *   timestamp,watts\n...      any rows where the last numeric cell is watts
 *
 * Idle = minimum sample, full load = maximum sample, average = arithmetic mean
 * of all valid samples. (A simple mean, not time-weighted: the importer does
 * not require a timestamp column.)
 */

export interface MeasuredCsvResult {
  samples: number;
  idle_w: number;
  load_w: number;
  avg_w: number;
  skipped: number;
}

export type MeasuredCsvParse =
  | ({ ok: true } & MeasuredCsvResult)
  | { ok: false; error: string };

/** Split one CSV row, supporting double-quoted fields with escaped quotes. */
function splitCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          quoted = false;
        }
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === ',') {
      cells.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current);
  return cells;
}

/** Extract a finite watt value from a cell, tolerating a trailing "W"/"W" unit. */
function parseWatts(cell: string): number | null {
  const cleaned = cell.trim().replace(/\s*w(?:atts?)?$/i, '').trim();
  if (cleaned === '') return null;
  if (!/^[-+]?\d+(?:\.\d+)?$/.test(cleaned)) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

function rowWatts(cells: string[]): number | null {
  for (let i = cells.length - 1; i >= 0; i--) {
    const n = parseWatts(cells[i]);
    if (n != null) return n;
  }
  return null;
}

export function analyzeMeasuredCsv(text: string): MeasuredCsvParse {
  const lines = text.replace(/^\uFEFF/, '').split(/\r\n|\n|\r/);
  const rawSamples: number[] = [];
  let skipped = 0;
  let sawContent = false;

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed === '' || trimmed.startsWith('#')) continue;
    const cells = splitCsvLine(trimmed);
    const watts = rowWatts(cells);
    if (watts == null) {
      // The first content row may be a header; later non-numeric rows count as
      // skipped rather than silently disappearing.
      if (!sawContent && rawSamples.length === 0) {
        sawContent = true;
        continue;
      }
      skipped++;
      continue;
    }
    sawContent = true;
    if (watts < 0 || watts > 100_000) {
      skipped++;
      continue;
    }
    rawSamples.push(watts);
  }

  if (rawSamples.length === 0) {
    return { ok: false, error: 'No watt readings found in the CSV.' };
  }

  let min = Infinity;
  let max = -Infinity;
  let sum = 0;
  for (const v of rawSamples) {
    if (v < min) min = v;
    if (v > max) max = v;
    sum += v;
  }
  const round1 = (n: number) => Math.round(n * 10) / 10;
  return {
    ok: true,
    samples: rawSamples.length,
    idle_w: round1(min),
    load_w: round1(max),
    avg_w: round1(sum / rawSamples.length),
    skipped,
  };
}
