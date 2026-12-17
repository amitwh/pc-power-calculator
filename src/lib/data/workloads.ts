import data from '@/data/workloads.json';
import type { EnergyRowId, Workload } from '@/types/workload';

const list = (data as { workloads: Workload[] }).workloads;

export function listWorkloads(): Workload[] {
  return list;
}

export function findWorkload(id: string): Workload | undefined {
  return list.find((w) => w.id === id);
}

/** Display label for an energy-breakdown row id (workload or the idle baseline). */
export function workloadLabel(id: EnergyRowId): string {
  if (id === 'idle') return 'Idle / desktop';
  return findWorkload(id)?.name ?? String(id);
}

/** Display grouping for use cases on the calculator and help page. */
export const WORKLOAD_CATEGORIES: ReadonlyArray<{ id: Workload['category']; label: string }> = [
  { id: 'gaming', label: 'Gaming' },
  { id: 'content', label: 'Content creation' },
  { id: 'productivity', label: 'Productivity & development' },
  { id: 'ai', label: 'AI / machine learning' },
  { id: 'mining', label: 'Mining' },
  { id: 'server', label: 'Server & always-on' },
];

/** Human-readable utilisation assumption, e.g. "CPU 25% · GPU 10%". */
export function utilizationSummary(w: Workload): string {
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  return [
    `CPU ${pct(w.utilization.cpu_pct)}`,
    `GPU ${pct(w.utilization.gpu_pct)}`,
    `RAM ${pct(w.utilization.ram_pct)}`,
    `Storage ${pct(w.utilization.storage_pct)}`,
    w.utilization.monitor_w > 0 ? 'display on' : 'headless (no display)',
  ].join(' · ');
}
