import type { BuildConfig } from '@/types/build';
import type { Component } from '@/types/component';
import type { Workload } from '@/types/workload';
import { listWorkloads } from '@/lib/data/workloads';
import { hasSelectedParts } from '@/lib/build/hasSelectedParts';
import { computeEnergy, resolveBuildComponents } from './energy';

export type RadarAxisKey = 'cpu' | 'gpu' | 'memory' | 'storage' | 'power' | 'utility';

export interface RadarAxisScore {
  key: RadarAxisKey;
  label: string;
  score: number;
  raw: string;
}

interface AxisBasis {
  score: number;
  raw: string;
}

const AXES: ReadonlyArray<{ key: RadarAxisKey; label: string }> = [
  { key: 'cpu', label: 'CPU' },
  { key: 'gpu', label: 'GPU' },
  { key: 'memory', label: 'Memory' },
  { key: 'storage', label: 'Storage' },
  { key: 'power', label: 'Power' },
  { key: 'utility', label: 'Utility' },
];

/*
 * Fixed vendor-spec references. Every axis is scored against these constants
 * (not against the other build), so two systems always share the same scale
 * and a score means the same thing from one comparison to the next.
 */
const REF = {
  cpuThreads: 32,
  gpuVramGb: 24,
  gpuBoardPowerW: 450,
  ramGb: 64,
  ramBandwidthGbs: 96,
  storageReadMbps: 7000,
  storageWriteMbps: 6000,
  storageGb: 2000,
  /** 100 on the Power axis at 0 W average draw; 0 at this draw. */
  powerReferenceW: 1000,
} as const;

/** Memory-type tier: newer HBM / GDDR generations score higher. */
const VRAM_TYPE_SCORE: ReadonlyArray<[RegExp, number]> = [
  [/^HBM(3E|3|2E|2)?$/i, 100],
  [/^GDDR7$/i, 95],
  [/^GDDR6X$/i, 90],
  [/^GDDR6$/i, 80],
  [/^GDDR5X$/i, 65],
  [/^GDDR5$/i, 55],
  [/^GDDR4$/i, 40],
  [/^GDDR3$/i, 35],
  [/^DDR4$/i, 22],
  [/^DDR3$/i, 18],
  [/^DDR2$/i, 12],
  [/^DDR$/i, 10],
];

/** Typical sequential speeds by drive class, used when a part has no rated figures. */
const STORAGE_CLASS_SPEEDS: Record<string, { read: number; write: number }> = {
  nvme: { read: 3500, write: 3000 },
  sata_ssd: { read: 550, write: 500 },
  hdd: { read: 150, write: 150 },
  ide_hdd: { read: 100, write: 100 },
  unknown: { read: 0, write: 0 },
};

const STORAGE_CLASS_LABEL: Record<string, string> = {
  nvme: 'NVMe',
  sata_ssd: 'SATA SSD',
  hdd: 'HDD',
  ide_hdd: 'IDE HDD',
  unknown: 'Drive',
};

/** How much each component matters for each workload category. */
const CATEGORY_WEIGHTS: Record<
  Workload['category'],
  { label: string; cpu: number; gpu: number; memory: number; storage: number }
> = {
  gaming: { label: 'Gaming', cpu: 0.25, gpu: 0.5, memory: 0.1, storage: 0.15 },
  content: { label: 'Content', cpu: 0.3, gpu: 0.25, memory: 0.2, storage: 0.25 },
  productivity: { label: 'Productivity', cpu: 0.35, gpu: 0.1, memory: 0.25, storage: 0.3 },
  ai: { label: 'AI', cpu: 0.2, gpu: 0.45, memory: 0.2, storage: 0.15 },
  mining: { label: 'Mining', cpu: 0.1, gpu: 0.7, memory: 0.1, storage: 0.1 },
  server: { label: 'Server', cpu: 0.3, gpu: 0.1, memory: 0.25, storage: 0.35 },
};

function clamp(value: number, min = 0, max = 100): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

/** Clamp to 0..100 and round to a whole score. */
function clampScore(value: number): number {
  return clamp(Math.round(value));
}

/** Parse a spec value as a finite number, treating missing, blank or non-numeric values as absent. */
function finiteNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const parsed = parseFloat(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

/** Drop trailing zeroes: 96 → "96", 96.5 → "96.5". */
function compact(value: number): string {
  return String(Math.round(value * 10) / 10);
}

function scoreCpu(resolved: Component[]): AxisBasis {
  const cpu = resolved.find((c) => c.category === 'cpu');
  if (!cpu) return { score: 0, raw: 'No CPU selected' };

  const cores = finiteNumber(cpu.specs.cores) ?? 0;
  const threads = finiteNumber(cpu.specs.threads) ?? cores;
  const score = clampScore((threads / REF.cpuThreads) * 100);

  const boost = finiteNumber(cpu.specs.boost_clock_ghz);
  const base = finiteNumber(cpu.specs.base_clock_ghz);
  const clock = boost ?? base;
  const facts: string[] = [];
  if (cores > 0) facts.push(`${compact(cores)} cores`);
  if (threads > 0) facts.push(`${compact(threads)} threads`);
  if (clock != null && clock > 0) {
    facts.push(`${compact(clock)} GHz${boost != null ? ' boost' : ' base'}`);
  }
  return { score, raw: facts.length > 0 ? facts.join(' · ') : 'CPU specs unavailable' };
}

function vramTypeScore(type: string): number {
  for (const [pattern, value] of VRAM_TYPE_SCORE) {
    if (pattern.test(type)) return value;
  }
  return 0;
}

function scoreGpu(resolved: Component[]): AxisBasis {
  const gpu = resolved.find((c) => c.category === 'gpu');
  if (!gpu) return { score: 0, raw: 'No GPU selected' };

  const vram = finiteNumber(gpu.specs.vram_gb) ?? 0;
  const vramType = typeof gpu.specs.vram_type === 'string' ? gpu.specs.vram_type.trim() : '';
  const boardPower = finiteNumber(gpu.tdp_w) ?? finiteNumber(gpu.specs.tdp_w) ?? 0;

  const vramScore = clamp((vram / REF.gpuVramGb) * 100);
  const typeScore = vramTypeScore(vramType);
  const powerScore = clamp((boardPower / REF.gpuBoardPowerW) * 100);
  const score = clampScore(vramScore * 0.45 + typeScore * 0.25 + powerScore * 0.3);

  const facts: string[] = [];
  if (vram > 0) facts.push(`${compact(vram)} GB${vramType ? ` ${vramType}` : ''}`);
  if (boardPower > 0) facts.push(`${compact(boardPower)} W board power`);
  return { score, raw: facts.length > 0 ? facts.join(' · ') : 'GPU specs unavailable' };
}

interface ComponentScores {
  cpu: number;
  gpu: number;
  memory: number;
  storage: number;
}

function scoreMemory(resolved: Component[]): AxisBasis {
  const sticks = resolved.filter((c) => c.category === 'ram');
  if (sticks.length === 0) return { score: 0, raw: 'No RAM selected' };

  let capacityGb = 0;
  let bandwidthGbs = 0;
  let rated = false;
  let gen = '';
  let speed = 0;

  for (const stick of sticks) {
    const cap = finiteNumber(stick.specs.capacity_gb) ?? 0;
    capacityGb += cap;
    const mt = finiteNumber(stick.specs.speed_mt_s);
    const count = finiteNumber(stick.specs.sticks) ?? 1;
    if (mt != null && mt > 0) {
      rated = true;
      // DDR transfers twice per clock and is quoted in MT/s; width is 8 bytes per module.
      bandwidthGbs += (mt * 8 * count) / 1000;
      if (!speed) speed = mt;
      if (!gen && typeof stick.specs.generation === 'string') gen = stick.specs.generation;
    }
  }

  const capacityScore = clamp((capacityGb / REF.ramGb) * 100);
  const bandwidthScore = clamp((bandwidthGbs / REF.ramBandwidthGbs) * 100);
  const score = clampScore(capacityScore * 0.5 + bandwidthScore * 0.5);

  const label = [gen, speed > 0 ? String(compact(speed)) : ''].filter(Boolean).join('-');
  const facts = [`${compact(capacityGb)} GB`];
  if (label) facts.push(label);
  if (rated && bandwidthGbs > 0) facts.push(`${compact(bandwidthGbs)} GB/s`);
  return { score, raw: facts.join(' · ') };
}

function storageClass(type: string, profile: string): keyof typeof STORAGE_CLASS_SPEEDS {
  const t = type.toLowerCase();
  const p = profile.toLowerCase();
  if (t.includes('nvme') || p === 'nvme_ssd' || t === 'nvme') return 'nvme';
  if (t.includes('ide') || p === 'ide_hdd') return 'ide_hdd';
  if (t.includes('hdd') || p === 'hdd_7200') return 'hdd';
  if (t.includes('sata') && t.includes('ssd')) return 'sata_ssd';
  if (t.includes('ssd') || p === 'sata_ssd') return 'sata_ssd';
  return 'unknown';
}

function scoreStorage(resolved: Component[]): AxisBasis {
  const drives = resolved.filter((c) => c.category === 'storage');
  if (drives.length === 0) return { score: 0, raw: 'No storage selected' };

  let capacityGb = 0;
  let maxRead = 0;
  let maxWrite = 0;
  let usedClassTypical = false;
  const classes = new Set<string>();

  for (const drive of drives) {
    const cap = finiteNumber(drive.specs.capacity_gb) ?? 0;
    capacityGb += cap;

    const type = typeof drive.specs.type === 'string' ? drive.specs.type.trim() : '';
    const profile = typeof drive.specs.idle_profile === 'string' ? drive.specs.idle_profile.trim() : '';
    const cls = storageClass(type, profile);
    classes.add(STORAGE_CLASS_LABEL[cls]);
    const typical = STORAGE_CLASS_SPEEDS[cls];

    const read = finiteNumber(drive.specs.read_mbps);
    const write = finiteNumber(drive.specs.write_mbps);
    if (read == null || write == null) usedClassTypical = true;
    maxRead = Math.max(maxRead, read ?? typical.read);
    maxWrite = Math.max(maxWrite, write ?? typical.write);
  }

  const readScore = clamp((maxRead / REF.storageReadMbps) * 100);
  const writeScore = clamp((maxWrite / REF.storageWriteMbps) * 100);
  const capacityScore = clamp((capacityGb / REF.storageGb) * 100);
  const score = clampScore(readScore * 0.35 + writeScore * 0.25 + capacityScore * 0.4);

  const facts = [
    `${compact(maxRead)} / ${compact(maxWrite)} MB/s`,
    `${compact(capacityGb)} GB`,
    Array.from(classes).join(' + '),
  ].filter(Boolean);
  if (usedClassTypical) facts.push('class typical where unrated');
  return { score, raw: facts.join(' · ') };
}

function scorePower(build: BuildConfig): AxisBasis {
  const dailyKwh = computeEnergy(build, listWorkloads(), 'day').total.kwh;
  const avgW = (dailyKwh * 1000) / 24;
  const score = clampScore(100 - Math.sqrt(Math.max(0, avgW) / REF.powerReferenceW) * 100);
  return { score, raw: `${Math.round(avgW)} W average over 24 h` };
}

function scoreUtility(
  build: BuildConfig,
  parts: ComponentScores,
  workloads: Workload[],
): AxisBasis {
  const byId = new Map(workloads.map((w) => [w.id, w]));
  const hoursByCategory = new Map<Workload['category'], number>();
  let total = 0;

  for (const slot of build.schedule) {
    if (!(slot.hours_per_day > 0)) continue;
    const wl = byId.get(slot.workload_id);
    if (!wl) continue;
    const hours = slot.hours_per_day * ((slot.days_per_week ?? 7) / 7);
    hoursByCategory.set(wl.category, (hoursByCategory.get(wl.category) ?? 0) + hours);
    total += hours;
  }

  if (total <= 0) {
    const score = clampScore((parts.cpu + parts.gpu + parts.memory + parts.storage) / 4);
    return { score, raw: 'No scheduled hours — equal component weights' };
  }

  let weighted = 0;
  const purposeHours: string[] = [];
  const categories = Array.from(hoursByCategory.entries()).sort((a, b) => b[1] - a[1]);
  for (const [category, hours] of categories) {
    const w = CATEGORY_WEIGHTS[category];
    const share = hours / total;
    weighted += share * (parts.cpu * w.cpu + parts.gpu * w.gpu + parts.memory * w.memory + parts.storage * w.storage);
    purposeHours.push(`${w.label} ${compact(hours)} h/day`);
  }

  return {
    score: clampScore(weighted),
    raw: `Schedule-weighted: ${purposeHours.join(' · ')}`,
  };
}

/**
 * Score a build on six 0–100 axes from the published specs of its parts and
 * its schedule. Always returns the six axes in the same order so charts and
 * tables line up across builds. Higher is better on every axis (for Power,
 * that means lower draw).
 */
export function buildRadar(build: BuildConfig): RadarAxisScore[] {
  if (!hasSelectedParts(build)) {
    return AXES.map(({ key, label }) => ({ key, label, score: 0, raw: 'No parts selected' }));
  }

  const resolved = resolveBuildComponents(build);
  const cpu = scoreCpu(resolved);
  const gpu = scoreGpu(resolved);
  const memory = scoreMemory(resolved);
  const storage = scoreStorage(resolved);
  const parts: ComponentScores = {
    cpu: cpu.score,
    gpu: gpu.score,
    memory: memory.score,
    storage: storage.score,
  };

  const basis: Record<RadarAxisKey, AxisBasis> = {
    cpu,
    gpu,
    memory,
    storage,
    power: scorePower(build),
    utility: scoreUtility(build, parts, listWorkloads()),
  };

  return AXES.map(({ key, label }) => ({ key, label, ...basis[key] }));
}
